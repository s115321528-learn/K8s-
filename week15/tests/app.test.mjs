import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createService } from "../app/server.mjs";
import { orderTotal, request } from "../app/common.mjs";
import { createOpsServer } from "../ops.mjs";
import { cpu, requestedCpu, capacityPlan } from "../scripts/kube.mjs";
async function listen(server) {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${server.address().port}`;
}
async function close(server) {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
}
test("order validation, server prices, no duplicate or invalid quantities", () => {
  assert.equal(
    orderTotal({ items: [{ id: "keyboard", quantity: 2, price: 1 }] }).total,
    4980,
  );
  for (const items of [
    [],
    [{ id: "unknown", quantity: 1 }],
    [{ id: "keyboard", quantity: 0 }],
    [{ id: "keyboard", quantity: 21 }],
    [{ id: "keyboard", quantity: 1.5 }],
    [{ id: "keyboard", quantity: "2" }],
    [
      { id: "keyboard", quantity: 1 },
      { id: "keyboard", quantity: 1 },
    ],
    [null],
  ])
    assert.throws(() => orderTotal({ items }));
});
test("real HTTP product -> gateway -> order, concurrent unique receipts and errors", async () => {
  const product = createService("product", { work: 1 }),
    order = createService("order", { work: 1 });
  const pu = await listen(product),
    ou = await listen(order),
    gateway = createService("gateway", { productUrl: pu, orderUrl: ou });
  const gu = await listen(gateway);
  try {
    const catalog = await request(gu + "/api/products");
    assert.equal(catalog.status, 200);
    assert.equal(catalog.body.products.length, 6);
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(gu + "/api/orders", {
          method: "POST",
          body: { items: [{ id: "headphones", quantity: 2 }] },
        }),
      ),
    );
    assert.ok(
      results.every(
        (r) =>
          r.status === 201 &&
          r.body.total === 2580 &&
          r.body.status === "simulated",
      ),
    );
    assert.equal(new Set(results.map((r) => r.body.id)).size, 6);
    assert.equal(
      (
        await request(ou + "/api/orders", {
          method: "POST",
          body: { items: [] },
        })
      ).status,
      400,
    );
    assert.equal((await request(pu + "/missing")).status, 404);
    assert.equal((await request(ou + "/healthz")).status, 200);
    assert.equal((await request(ou + "/metrics")).body.orders, 6);
    await close(product);
    assert.equal((await request(gu + "/api/products")).status, 502);
  } finally {
    if (product.listening) await close(product);
    await close(order);
    await close(gateway);
  }
});
test("ops auth, origin, host, action forwarding, snapshot cache and actual HTTP proxy", async () => {
  let reads = 0,
    calls = 0;
  const gateway = createService("product", { work: 1 }),
    gu = await listen(gateway);
  const ops = createOpsServer({
      token: "secret-token",
      gateway: gu,
      readSnapshot: async () => {
        reads++;
        return { source: "test", pods: null, errors: { pods: "offline" } };
      },
      trigger: async (action) => {
        calls++;
        assert.equal(action, "product-start");
        return { ok: true };
      },
    }),
    url = await listen(ops);
  try {
    assert.equal((await fetch(url + "/")).status, 200);
    assert.equal((await request(url + "/api/products")).status, 200);
    const one = await request(url + "/api/snapshot");
    assert.equal(one.body.pods, null);
    assert.equal(one.body.errors.pods, "offline");
    await request(url + "/api/snapshot");
    assert.equal(reads, 1);
    const post = (headers) =>
      fetch(url + "/api/incident", {
        method: "POST",
        headers,
        body: JSON.stringify({ action: "product-start" }),
      });
    assert.equal((await post({})).status, 403);
    assert.equal((await post({ "X-Lab-Token": "wrong" })).status, 403);
    assert.equal(calls, 0);
    assert.equal(
      (
        await post({
          "X-Lab-Token": "secret-token",
          Origin: "https://evil.example",
        })
      ).status,
      403,
    );
    assert.equal((await post({ "X-Lab-Token": "secret-token" })).status, 200);
    assert.equal(calls, 1);
    const badHost = await new Promise((resolve, reject) => {
      http
        .get(
          url + "/api/snapshot",
          { headers: { Host: "evil.example" } },
          (res) => {
            res.resume();
            resolve(res.statusCode);
          },
        )
        .on("error", reject);
    });
    assert.equal(badHost, 403);
    assert.equal(
      (await fetch(url + "/api/orders", { method: "POST", body: "bad-json" }))
        .status,
      400,
    );
    assert.equal((await fetch(url + "/../package.json")).status, 404);
  } finally {
    await close(ops);
    await close(gateway);
  }
});
test("scheduler CPU quantities include init sidecars and overhead", () => {
  assert.equal(cpu("100m"), 100);
  assert.equal(cpu("150000000n"), 150);
  assert.equal(cpu("250000u"), 250);
  assert.equal(cpu("1.5"), 1500);
  assert.equal(
    requestedCpu({
      spec: {
        containers: [{ resources: { requests: { cpu: "100m" } } }],
        initContainers: [
          { restartPolicy: "Always", resources: { requests: { cpu: "50m" } } },
          { resources: { requests: { cpu: "500m" } } },
        ],
        overhead: { cpu: "10m" },
      },
    }),
    560,
  );
});
test("capacity plan creates a real scheduling deficit that reserve can absorb", () => {
  const nodes = ["shop-lab-worker", "shop-lab-worker2"].map((name) => ({
    metadata: { name },
    status: { allocatable: { cpu: "4" } },
  }));
  const pods = [
    {
      spec: {
        nodeName: "shop-lab-worker",
        containers: [{ resources: { requests: { cpu: "1" } } }],
      },
      status: { phase: "Running" },
    },
  ];
  const p = capacityPlan(nodes, pods);
  assert.ok(p.request * p.replicas > p.workerFreeMillicores);
  assert.ok(p.request <= p.reserveFreeMillicores);
  assert.ok(
    p.request * p.replicas < p.workerFreeMillicores + p.reserveFreeMillicores,
  );
  assert.throws(() =>
    capacityPlan(
      nodes.map((n) => ({ ...n, status: { allocatable: { cpu: "100m" } } })),
      [],
    ),
  );
  const small = capacityPlan(
    nodes.map((n) => ({ ...n, status: { allocatable: { cpu: "600m" } } })),
    [],
  );
  assert.ok(small.request * small.replicas > 600);
});

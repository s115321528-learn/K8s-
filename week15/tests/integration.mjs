// Mutates only the isolated shop-lab. Run after setup.cmd, with start.cmd stopped.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { root, kj, ka, run } from "../scripts/kube.mjs";
import { incident } from "../scripts/operations.mjs";
import { reset } from "../scripts/bootstrap.mjs";
const result = {
  startedAt: new Date().toISOString(),
  steps: [],
  environment: { node: process.version, platform: process.platform },
};
const output = resolve(root, "test-results");
mkdirSync(output, { recursive: true });
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(label, check, seconds = 240) {
  const end = Date.now() + seconds * 1000;
  let last;
  while (Date.now() < end) {
    try {
      last = await check();
      if (last) return last;
    } catch (e) {
      last = e.message;
    }
    await delay(5000);
  }
  throw new Error(`Timed out: ${label}; last=${JSON.stringify(last)}`);
}
async function step(name, fn) {
  const start = Date.now();
  console.log("START " + name);
  try {
    const evidence = await fn();
    result.steps.push({
      name,
      status: "PASS",
      seconds: (Date.now() - start) / 1000,
      evidence,
    });
    console.log("PASS " + name);
  } catch (e) {
    result.steps.push({
      name,
      status: "FAIL",
      seconds: (Date.now() - start) / 1000,
      error: e.stack,
    });
    throw e;
  } finally {
    writeFileSync(
      resolve(output, "integration.json"),
      JSON.stringify(result, null, 2),
    );
  }
}
const get = (resource) => kj(["-n", "shop-lab", "get", ...resource.split(" ")]);
const currentContext = run("kubectl", ["config", "current-context"]).trim();
const server = spawn(process.execPath, ["ops.mjs", "serve"], {
  cwd: root,
  env: { ...process.env, SHOP_PORT: "18765" },
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe", "ipc"],
});
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d));
server.stderr.on("data", (d) => (serverLog += d));
const api = async (path, options) => {
  const r = await fetch("http://127.0.0.1:18765" + path, {
    ...options,
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json();
  assert.ok(r.ok, JSON.stringify(data));
  return data;
};
try {
  await step("baseline real customer HTTP checkout", async () => {
    const catalog = await waitFor(
      "gateway",
      async () => {
        const r = await api("/api/products");
        return r.products?.length === 6 ? r : false;
      },
      120,
    );
    const order = await api("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ id: "keyboard", quantity: 2, price: 1 }],
      }),
    });
    assert.equal(order.total, 4980);
    assert.equal(order.status, "simulated");
    const snap = await api("/api/snapshot");
    assert.equal(snap.source, "Kubernetes API · kind-shop-lab");
    assert.ok(snap.pods.length >= 5);
    return { productPod: catalog.pod, order, errors: snap.errors };
  });
  await step("teacher HTTP authorization and real product load", async () => {
    const rejected = await fetch("http://127.0.0.1:18765/api/incident", {
      method: "POST",
      body: '{"action":"product-start"}',
    });
    assert.equal(rejected.status, 403);
    const token = readFileSync(
      resolve(root, ".runtime/teacher-token.txt"),
      "utf8",
    );
    return api("/api/incident", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Lab-Token": token },
      body: JSON.stringify({ action: "product-start" }),
    });
  });
  await step(
    "HPA detects limit then automatically scales above 2",
    async () => {
      const limited = await waitFor(
        "HPA ScalingLimited",
        async () => {
          const h = await get("hpa product");
          return h.status.conditions?.some(
            (c) => c.type === "ScalingLimited" && c.status === "True",
          ) &&
            h.status.currentMetrics?.[0]?.resource?.current
              ?.averageUtilization > 50
            ? h
            : false;
        },
        240,
      );
      await ka([
        "-n",
        "shop-lab",
        "patch",
        "hpa",
        "product",
        "--type=merge",
        "--patch-file",
        "k8s/hpa-fix.json",
      ]);
      const scaled = await waitFor(
        "HPA scale up",
        async () => {
          const d = await get("deployment product");
          return d.status.readyReplicas > 2 ? d : false;
        },
        240,
      );
      const live = await api("/api/snapshot");
      assert.ok(live.loads.product?.sent > 0);
      assert.equal(live.loads.product.active, true);
      return {
        before: limited.status,
        after: scaled.status,
        load: live.loads.product,
      };
    },
  );
  await step(
    "real VPA recommendation and automatic Recreate admission",
    async () => {
      await incident("product-stop");
      await incident("order-start");
      const old = (await get("pods -l app=order")).items;
      const uids = old.map((p) => p.metadata.uid);
      const vpa = await waitFor(
        "VPA CPU target above baseline",
        async () => {
          const v = await get("vpa order");
          const target =
            v.status.recommendation?.containerRecommendations?.[0]?.target?.cpu;
          return target && target !== "100m" ? v : false;
        },
        360,
      );
      await ka([
        "-n",
        "shop-lab",
        "patch",
        "vpa",
        "order",
        "--type=merge",
        "--patch-file",
        "k8s/vpa-fix.json",
      ]);
      const changed = await waitFor(
        "VPA evicts and changes CPU request",
        async () => {
          const p = (await get("pods -l app=order")).items;
          return p.filter(
            (x) =>
              !x.metadata.deletionTimestamp &&
              x.status.containerStatuses?.every((c) => c.ready),
          ).length === 2 &&
            p.some(
              (x) =>
                !uids.includes(x.metadata.uid) &&
                x.spec.containers[0].resources.requests.cpu !== "100m",
            )
            ? p
            : false;
        },
        480,
      );
      assert.equal((await get("deployment order")).spec.replicas, 2);
      return {
        before: old.map((p) => ({
          uid: p.metadata.uid,
          resources: p.spec.containers[0].resources,
        })),
        recommendation: vpa.status.recommendation,
        after: changed.map((p) => ({
          uid: p.metadata.uid,
          resources: p.spec.containers[0].resources,
        })),
      };
    },
  );
  await step(
    "capacity Pending / Insufficient cpu -> uncordon -> running",
    async () => {
      await incident("order-stop");
      await waitFor(
        "HPA back to 2",
        async () => {
          const d = await get("deployment product");
          return d.spec.replicas === 2 && d.status.replicas === 2;
        },
        240,
      );
      const created = await incident("capacity");
      const pending = await waitFor(
        "scheduler CPU evidence",
        async () => {
          const pods = (await get("pods -l app=campaign")).items;
          return pods.some((p) =>
            p.status.conditions?.some(
              (c) =>
                c.reason === "Unschedulable" &&
                c.message.includes("Insufficient cpu"),
            ),
          )
            ? pods
            : false;
        },
        120,
      );
      await ka(["uncordon", "shop-lab-worker2"]);
      await ka(
        [
          "-n",
          "shop-lab",
          "rollout",
          "status",
          "deployment/campaign",
          "--timeout=120s",
        ],
        { timeout: 150000 },
      );
      const after = (await get("pods -l app=campaign")).items;
      assert.ok(after.some((p) => p.spec.nodeName === "shop-lab-worker2"));
      return {
        created,
        pending: pending.map((p) => ({
          name: p.metadata.name,
          phase: p.status.phase,
          conditions: p.status.conditions,
        })),
        after: after.map((p) => ({
          name: p.metadata.name,
          node: p.spec.nodeName,
          phase: p.status.phase,
        })),
      };
    },
  );
  await step("end campaign, drain reserve and verify checkout", async () => {
    await incident("end");
    await ka(
      [
        "drain",
        "shop-lab-worker2",
        "--ignore-daemonsets",
        "--delete-emptydir-data",
        "--timeout=180s",
      ],
      { timeout: 210000 },
    );
    await waitFor(
      "healthy services after drain",
      async () => {
        const list = (await get("deployments")).items;
        return ["product", "order", "gateway"].every((n) => {
          const d = list.find((d) => d.metadata.name === n);
          return d.status.readyReplicas === d.spec.replicas;
        });
      },
      180,
    );
    const order = await api("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"items":[{"id":"powerbank","quantity":1}]}',
    });
    assert.equal(order.total, 790);
    return order;
  });
  await step(
    "reset twice restores baseline and preserves original context",
    async () => {
      reset();
      reset();
      assert.equal((await get("hpa product")).spec.maxReplicas, 2);
      assert.equal(
        (await get("vpa order")).spec.updatePolicy.updateMode,
        "Off",
      );
      assert.equal((await get("deployment load-order")).spec.replicas, 0);
      assert.equal(
        run("kubectl", ["config", "current-context"]).trim(),
        currentContext,
      );
      return {
        originalContext: currentContext,
        contextAfter: run("kubectl", ["config", "current-context"]).trim(),
        nodes: (await kj(["get", "nodes"])).items.map((n) => ({
          name: n.metadata.name,
          unschedulable: !!n.spec.unschedulable,
        })),
      };
    },
  );
  result.status = "PASS";
} catch (error) {
  result.status = "FAIL";
  result.error = error.message;
  console.error(error);
  process.exitCode = 1;
} finally {
  // Always stop generators; don't fake a successful reset after a failed assertion.
  try {
    await incident("end");
  } catch {}
  if (server.connected) server.send("shutdown");
  else server.kill();
  result.finishedAt = new Date().toISOString();
  writeFileSync(
    resolve(output, "integration.json"),
    JSON.stringify(result, null, 2),
  );
  writeFileSync(
    resolve(output, "server.log"),
    serverLog.replace(/Teacher token: [a-f0-9]+/g, "Teacher token: [redacted]"),
  );
}

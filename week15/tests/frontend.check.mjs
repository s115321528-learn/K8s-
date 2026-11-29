// DOM behavior + real HTTP tests; these do not validate browser layout or pixels.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { createService } from "../app/server.mjs";
import { createOpsServer } from "../ops.mjs";
async function listen(s) {
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${s.address().port}`;
}
async function close(s) {
  s.closeAllConnections();
  await new Promise((r) => s.close(r));
}
async function until(check) {
  for (let n = 0; n < 100; n++) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error("DOM expectation timed out");
}
function page(name, url, fetcher) {
  const dom = new JSDOM(
    readFileSync(new URL(`../public/${name}.html`, import.meta.url), "utf8"),
    { url, runScripts: "outside-only" },
  );
  dom.window.fetch = fetcher || ((path, opts) => fetch(url + path, opts));
  dom.window.AbortSignal = AbortSignal;
  return dom;
}
function execute(dom, name) {
  dom.window.eval(
    readFileSync(new URL(`../public/${name}.js`, import.meta.url), "utf8"),
  );
}
test("portal search, quantities, remove, true HTTP checkout, failure retains cart, retry", async () => {
  const product = createService("product", { work: 1 }),
    order = createService("order", { work: 1 });
  const pu = await listen(product),
    ou = await listen(order);
  const gateway = createService("gateway", { productUrl: pu, orderUrl: ou }),
    gu = await listen(gateway),
    ops = createOpsServer({ token: "teacher", gateway: gu });
  const url = await listen(ops),
    dom = page("index", url),
    d = dom.window.document;
  try {
    execute(dom, "portal");
    await until(() => d.querySelectorAll(".product").length === 6);
    d.getElementById("search").value = "鍵盤";
    d.getElementById("search").dispatchEvent(new dom.window.Event("input"));
    assert.equal(d.querySelectorAll(".product").length, 1);
    d.querySelector(".add").click();
    const qty = d.querySelector(".cart-controls input");
    qty.value = 2;
    qty.dispatchEvent(new dom.window.Event("change"));
    assert.equal(d.getElementById("total").textContent, "NT$ 4,980");
    d.querySelector(".remove").click();
    assert.equal(d.getElementById("cart-count").textContent, "0 件");
    assert.equal(d.getElementById("checkout").disabled, true);
    d.querySelector(".add").click();
    d.getElementById("checkout").click();
    assert.equal(d.querySelector(".add").disabled, true);
    await until(() =>
      d.getElementById("order-result").textContent.includes("模擬訂單已成立"),
    );
    assert.match(d.getElementById("order-result").textContent, /2,490/);
    assert.equal(d.getElementById("cart-count").textContent, "0 件");
    await close(order);
    d.querySelector(".add").click();
    d.getElementById("checkout").click();
    await until(() =>
      d.getElementById("order-result").classList.contains("error"),
    );
    assert.equal(d.getElementById("cart-count").textContent, "1 件");
    assert.equal(d.getElementById("checkout").disabled, false);
    await close(product);
    d.getElementById("retry").click();
    await until(
      () => !d.getElementById("catalog-error").classList.contains("hidden"),
    );
    assert.equal(d.getElementById("retry").classList.contains("hidden"), false);
  } finally {
    dom.window.close();
    for (const s of [ops, gateway, order, product])
      if (s.listening) await close(s);
  }
});
test("dashboard shows unavailable values, real payload fields, and teacher DOM authorization", async () => {
  const snapshot = {
    observedAt: new Date().toISOString(),
    source: "integration fixture",
    errors: { metrics: "not ready" },
    deployments: [
      {
        metadata: { name: "product" },
        spec: { replicas: 3 },
        status: { readyReplicas: 2 },
      },
    ],
    pods: [],
    nodes: [],
    events: [],
    hpa: [],
    vpa: [],
    metrics: null,
    loads: {},
  };
  let calls = 0;
  const ops = createOpsServer({
      token: "teacher",
      readSnapshot: async () => snapshot,
      trigger: async (action) => {
        calls++;
        return { action };
      },
    }),
    url = await listen(ops),
    dashboard = page("ops", url),
    teacher = page("teacher", url);
  try {
    execute(dashboard, "ops");
    await until(
      () =>
        dashboard.window.document.getElementById("product-ready")
          .textContent === "2 / 3",
    );
    assert.match(
      dashboard.window.document.getElementById("error").textContent,
      /metrics: not ready/,
    );
    assert.equal(
      dashboard.window.document.getElementById("order-ready").textContent,
      "—",
    );
    execute(teacher, "teacher");
    const d = teacher.window.document,
      button = d.querySelector('[data-action="product-start"]');
    button.click();
    await until(() => d.getElementById("result").classList.contains("error"));
    assert.equal(calls, 0);
    d.getElementById("token").value = "teacher";
    button.click();
    await until(() => d.getElementById("result").classList.contains("success"));
    assert.equal(calls, 1);
    assert.match(d.getElementById("result").textContent, /product-start/);
  } finally {
    dashboard.window.close();
    teacher.window.close();
    await close(ops);
  }
});

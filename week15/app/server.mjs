import http from "node:http";
import { randomUUID, pbkdf2Sync } from "node:crypto";
import { fileURLToPath } from "node:url";
import { products, orderTotal, json, readBody, request } from "./common.mjs";

export function createService(role, options = {}) {
  const work =
    options.work ??
    Number(
      process.env.WORK_ITERATIONS || (role === "product" ? 40000 : 140000),
    );
  let requests = 0,
    errors = 0,
    orders = 0,
    totalMs = 0;
  const recent = [];
  return http.createServer(async (req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    if (path === "/healthz")
      return json(res, 200, {
        ok: true,
        role,
        pod: process.env.HOSTNAME || "local",
      });
    if (path === "/metrics")
      return json(res, 200, {
        requests,
        errors,
        orders,
        meanMs: requests ? totalMs / requests : 0,
        recentMs: recent,
      });
    const started = performance.now();
    let status = 200;
    try {
      if (role === "gateway") {
        let url;
        if (path === "/api/products" && req.method === "GET")
          url =
            (options.productUrl ||
              process.env.PRODUCT_URL ||
              "http://product:8080") + "/api/products";
        else if (path === "/api/orders" && req.method === "POST")
          url =
            (options.orderUrl || process.env.ORDER_URL || "http://order:8080") +
            "/api/orders";
        else {
          status = 404;
          return json(res, status, { error: "Not found" });
        }
        const body = req.method === "POST" ? await readBody(req) : undefined;
        const result = await request(url, { method: req.method, body });
        status = result.status;
        return json(res, status, result.body);
      }
      if (
        role === "product" &&
        path === "/api/products" &&
        req.method === "GET"
      ) {
        pbkdf2Sync("catalog", "shop-lab", work, 32, "sha256");
        return json(res, 200, {
          products,
          pod: process.env.HOSTNAME || "local",
        });
      }
      if (role === "order" && path === "/api/orders" && req.method === "POST") {
        const input = await readBody(req);
        const order = orderTotal(input);
        pbkdf2Sync("order", "shop-lab", work, 32, "sha256");
        orders++;
        status = 201;
        return json(res, status, {
          ...order,
          id: randomUUID(),
          status: "simulated",
          message: "模擬訂單成功，未付款、未扣庫存",
          pod: process.env.HOSTNAME || "local",
        });
      }
      status = 404;
      json(res, status, { error: "Not found" });
    } catch (error) {
      status = role === "gateway" ? 502 : 400;
      json(res, status, { error: error.message });
    } finally {
      const elapsed = performance.now() - started;
      requests++;
      if (status >= 400) errors++;
      totalMs += elapsed;
      recent.push(elapsed);
      if (recent.length > 200) recent.shift();
      console.log(
        JSON.stringify({
          time: new Date().toISOString(),
          role,
          method: req.method,
          path,
          status,
          ms: Math.round(elapsed),
        }),
      );
    }
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createService(process.env.SERVICE || "product");
  server.listen(Number(process.env.PORT || 8080), "0.0.0.0");
  process.on("SIGTERM", () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  });
}

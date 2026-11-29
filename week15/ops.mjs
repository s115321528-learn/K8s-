import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { json, readBody, request } from "./app/common.mjs";
import { root, config, context } from "./scripts/kube.mjs";
import { snapshot, incident } from "./scripts/operations.mjs";
const routes = {
  "/": "index.html",
  "/ops": "ops.html",
  "/teacher": "teacher.html",
  "/style.css": "style.css",
  "/portal.js": "portal.js",
  "/ops.js": "ops.js",
  "/teacher.js": "teacher.js",
};
export function createOpsServer({
  token,
  readSnapshot = snapshot,
  trigger = incident,
  gateway = "http://127.0.0.1:18080",
} = {}) {
  let cached = null,
    pending = null;
  return http.createServer(async (req, res) => {
    const expected = `127.0.0.1:${res.socket.localPort}`;
    if (
      req.headers.host !== expected &&
      req.headers.host !== `localhost:${res.socket.localPort}`
    )
      return json(res, 403, { error: "Local host only" });
    if (
      req.headers.origin &&
      ![
        `http://${expected}`,
        `http://localhost:${res.socket.localPort}`,
      ].includes(req.headers.origin)
    )
      return json(res, 403, { error: "Origin rejected" });
    const path = new URL(req.url, `http://${expected}`).pathname;
    try {
      if (req.method === "GET" && routes[path]) {
        const file = routes[path],
          type = file.endsWith(".css")
            ? "text/css"
            : file.endsWith(".js")
              ? "text/javascript"
              : "text/html";
        res.writeHead(200, {
          "Content-Type": type + "; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy":
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
        });
        return res.end(readFileSync(resolve(root, "public", file)));
      }
      if (path === "/api/snapshot" && req.method === "GET") {
        if (!cached || Date.now() - cached.time > 5000) {
          if (!pending)
            pending = readSnapshot()
              .then((data) => {
                cached = { time: Date.now(), data };
              })
              .finally(() => (pending = null));
          await pending;
        }
        return json(res, 200, cached.data);
      }
      if (path === "/api/incident" && req.method === "POST") {
        const supplied = Buffer.from(String(req.headers["x-lab-token"] || ""));
        const expectedToken = Buffer.from(token || "");
        if (
          !token ||
          supplied.length !== expectedToken.length ||
          !timingSafeEqual(supplied, expectedToken)
        )
          return json(res, 403, { error: "需要教師金鑰" });
        const body = await readBody(req);
        return json(res, 200, await trigger(body.action));
      }
      if (
        (path === "/api/products" && req.method === "GET") ||
        (path === "/api/orders" && req.method === "POST")
      ) {
        let body;
        try {
          body = req.method === "POST" ? await readBody(req) : undefined;
        } catch {
          return json(res, 400, { error: "Invalid request body" });
        }
        const result = await request(gateway + path, {
          method: req.method,
          body,
        });
        return json(res, result.status, result.body);
      }
      return json(res, 404, { error: "Not found" });
    } catch (error) {
      return json(res, 503, { error: error.message });
    }
  });
}
async function serve() {
  if (!existsSync(config)) throw new Error("Run setup.cmd first");
  mkdirSync(resolve(root, ".runtime"), { recursive: true });
  const token = randomBytes(24).toString("hex");
  writeFileSync(resolve(root, ".runtime/teacher-token.txt"), token, {
    mode: 0o600,
  });
  const port = Number(process.env.SHOP_PORT || 8765);
  const server = createOpsServer({ token });
  await new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(port, "127.0.0.1", ok);
  });
  let child,
    stopping = false,
    retry;
  const forward = () => {
    child = spawn(
      "kubectl",
      [
        "--kubeconfig",
        config,
        "--context",
        context,
        "-n",
        "shop-lab",
        "port-forward",
        "--address",
        "127.0.0.1",
        "service/gateway",
        "18080:8080",
      ],
      { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    child.stdout.on("data", (d) => process.stdout.write(d));
    child.stderr.on("data", (d) => process.stderr.write(d));
    child.on("error", (e) => console.error(e.message));
    child.on("exit", () => {
      if (!stopping) retry = setTimeout(forward, 2000);
    });
  };
  forward();
  console.log(
    `Customer: http://127.0.0.1:${port}/\nOperations: http://127.0.0.1:${port}/ops\nTeacher: http://127.0.0.1:${port}/teacher\nTeacher token: ${token}\nCtrl+C stops the local server and its port-forward; cluster remains.`,
  );
  const stop = () => {
    stopping = true;
    clearTimeout(retry);
    child?.kill();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  process.on("message", (message) => {
    if (message === "shutdown") stop();
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const command = process.argv[2];
  try {
    if (command === "serve") await serve();
    else if (command === "setup")
      await (await import("./scripts/bootstrap.mjs")).setup();
    else if (command === "reset")
      (await import("./scripts/bootstrap.mjs")).reset();
    else if (command === "incident")
      console.log(JSON.stringify(await incident(process.argv[3]), null, 2));
    else if (command === "snapshot")
      console.log(JSON.stringify(await snapshot(), null, 2));
    else
      throw new Error(
        "Usage: node ops.mjs setup|serve|reset|snapshot|incident <action>",
      );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

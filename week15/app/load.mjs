import { request, json } from "./common.mjs";
import http from "node:http";
const target = process.env.TARGET || "http://product:8080/api/products";
const mode = process.env.MODE || "product";
const concurrency = Math.min(
  32,
  Math.max(1, Number(process.env.CONCURRENCY || 8)),
);
const duration =
  Math.min(3600, Math.max(30, Number(process.env.DURATION_SECONDS || 900))) *
  1000;
const start = Date.now();
let running = true,
  sent = 0,
  failed = 0,
  ms = 0;
const samples = [];
async function worker() {
  while (running && Date.now() - start < duration) {
    const t = performance.now();
    try {
      const r = await request(
        target,
        mode === "order"
          ? {
              method: "POST",
              body: { items: [{ id: "headphones", quantity: 1 }] },
            }
          : {},
      );
      if (r.status >= 400) failed++;
    } catch {
      failed++;
    }
    sent++;
    const elapsed = performance.now() - t;
    ms += elapsed;
    samples.push(elapsed);
    if (samples.length > 500) samples.shift();
    await new Promise((r) => setTimeout(r, 25));
  }
}
http
  .createServer((req, res) => {
    const sorted = [...samples].sort((a, b) => a - b);
    json(res, 200, {
      mode,
      active: running && Date.now() - start < duration,
      sent,
      failed,
      meanMs: sent ? ms / sent : 0,
      p95Ms: sorted.length
        ? sorted[Math.floor((sorted.length - 1) * 0.95)]
        : null,
      elapsedSeconds: (Date.now() - start) / 1000,
      concurrency,
      durationSeconds: duration / 1000,
    });
  })
  .listen(8080, "0.0.0.0");
for (let i = 0; i < concurrency; i++) worker();
setInterval(
  () =>
    console.log(
      JSON.stringify({ mode, sent, failed, meanMs: sent ? ms / sent : 0 }),
    ),
  10000,
).unref();
process.on("SIGTERM", () => {
  running = false;
  setTimeout(() => process.exit(0), 1000);
});

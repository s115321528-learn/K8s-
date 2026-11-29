import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const config = resolve(root, ".runtime/kubeconfig");
export const context = "kind-shop-lab";
const prefix = ["--kubeconfig", config, "--context", context];
export function run(file, args, options = {}) {
  const r = spawnSync(file, args, {
    cwd: root,
    encoding: "utf8",
    timeout: 600000,
    maxBuffer: 16 * 1024 * 1024,
    ...options,
  });
  if (r.error || r.status !== 0)
    throw new Error(
      `${file} ${args.join(" ")}\n${r.error?.message || r.stderr || r.stdout}`,
    );
  return r.stdout;
}
export function k(args, options) {
  return run("kubectl", [...prefix, ...args], options);
}
export async function ka(args, { timeout = 20000 } = {}) {
  const { stdout } = await promisify(execFile)(
    "kubectl",
    [...prefix, ...args],
    { cwd: root, timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
  );
  return stdout;
}
export const kj = async (args) => JSON.parse(await ka([...args, "-o", "json"]));
export const apply = (obj) =>
  k(["apply", "-f", "-"], { input: JSON.stringify(obj) });
export function cpu(value = "0") {
  const s = String(value);
  if (s.endsWith("n")) return Number(s.slice(0, -1)) / 1e6;
  if (s.endsWith("u")) return Number(s.slice(0, -1)) / 1e3;
  if (s.endsWith("m")) return Number(s.slice(0, -1));
  return Number(s) * 1000;
}
export function requestedCpu(pod) {
  const spec = pod.spec || {};
  let regular = (spec.containers || []).reduce(
      (s, c) => s + cpu(c.resources?.requests?.cpu),
      0,
    ),
    sidecars = 0,
    initPeak = 0;
  for (const c of spec.initContainers || []) {
    const value = cpu(c.resources?.requests?.cpu);
    if (c.restartPolicy === "Always") {
      sidecars += value;
      regular += value;
      initPeak = Math.max(initPeak, sidecars);
    } else initPeak = Math.max(initPeak, sidecars + value);
  }
  return Math.max(regular, initPeak) + cpu(spec.overhead?.cpu);
}
export function capacityPlan(nodes, pods) {
  const free = (name) => {
    const node = nodes.find((n) => n.metadata.name === name);
    if (!node) throw new Error(`Missing ${name}`);
    const used = pods
      .filter(
        (p) =>
          p.spec.nodeName === name &&
          !["Succeeded", "Failed"].includes(p.status.phase),
      )
      .reduce((s, p) => s + requestedCpu(p), 0);
    return Math.floor(cpu(node.status.allocatable.cpu) - used - 200);
  };
  const a = free("shop-lab-worker"),
    b = free("shop-lab-worker2");
  if (Math.min(a, b) < 400)
    throw new Error(
      "Insufficient headroom. Stop loads, wait for HPA scale-down, then retry.",
    );
  const request = Math.floor(Math.min(a, b) / 2);
  // Exceed the actual free CPU (including the reserved 200m margin), even on tiny nodes.
  const replicas = Math.floor((a + 200) / request) + 1;
  if (replicas > 12)
    throw new Error("Capacity differs too much between workers; reset first.");
  return {
    request,
    replicas,
    workerFreeMillicores: a,
    reserveFreeMillicores: b,
  };
}

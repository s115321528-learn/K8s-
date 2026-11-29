import { appendFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { root, ka, kj, cpu, requestedCpu, capacityPlan } from "./kube.mjs";
import { deployment } from "./manifests.mjs";
export async function snapshot() {
  const queries = {
    deployments: ["-n", "shop-lab", "get", "deployments"],
    pods: ["-n", "shop-lab", "get", "pods"],
    hpa: ["-n", "shop-lab", "get", "hpa"],
    vpa: ["-n", "shop-lab", "get", "vpa"],
    nodes: ["get", "nodes"],
    events: ["-n", "shop-lab", "get", "events"],
    metrics: [
      "get",
      "--raw",
      "/apis/metrics.k8s.io/v1beta1/namespaces/shop-lab/pods",
    ],
  };
  const result = {
    observedAt: new Date().toISOString(),
    source: "Kubernetes API · kind-shop-lab",
    errors: {},
  };
  await Promise.all(
    Object.entries(queries).map(async ([name, args]) => {
      try {
        result[name] =
          name === "metrics"
            ? JSON.parse(await ka(args))
            : (await kj(args)).items;
      } catch (error) {
        result[name] = null;
        result.errors[name] = error.message;
      }
    }),
  );
  if (result.nodes) {
    let all = null;
    try {
      all = (await kj(["get", "pods", "-A"])).items;
    } catch (e) {
      result.errors.capacity = e.message;
    }
    result.nodes = result.nodes.map((n) => ({
      name: n.metadata.name,
      unschedulable: !!n.spec.unschedulable,
      ready: n.status.conditions?.find((c) => c.type === "Ready")?.status,
      allocatableCpu: cpu(n.status.allocatable.cpu),
      requestedCpu: all
        ? all
            .filter(
              (p) =>
                p.spec.nodeName === n.metadata.name &&
                !["Succeeded", "Failed"].includes(p.status.phase),
            )
            .reduce((s, p) => s + requestedCpu(p), 0)
        : null,
    }));
  }
  result.loads = {};
  await Promise.all(
    ["product", "order"].map(async (mode) => {
      try {
        result.loads[mode] = JSON.parse(
          await ka([
            "get",
            "--raw",
            `/api/v1/namespaces/shop-lab/services/load-${mode}:8080/proxy/metrics`,
          ]),
        );
      } catch {
        result.loads[mode] = null;
      }
    }),
  );
  return result;
}
let busy = false;
export async function incident(action) {
  if (!existsSync(resolve(root, ".runtime/owned-cluster")))
    throw new Error("Unowned cluster");
  if (busy) throw new Error("Another incident operation is running");
  busy = true;
  try {
    let result;
    if (["product-start", "order-start"].includes(action)) {
      const mode = action.split("-")[0];
      await ka([
        "-n",
        "shop-lab",
        "rollout",
        "restart",
        `deployment/load-${mode}`,
      ]);
      result = await ka([
        "-n",
        "shop-lab",
        "scale",
        `deployment/load-${mode}`,
        "--replicas=1",
      ]);
    } else if (["product-stop", "order-stop"].includes(action)) {
      result = await ka([
        "-n",
        "shop-lab",
        "scale",
        `deployment/load-${action.split("-")[0]}`,
        "--replicas=0",
      ]);
    } else if (action === "capacity") {
      const [nodes, pods, existing] = await Promise.all([
        kj(["get", "nodes"]),
        kj(["get", "pods", "-A"]),
        ka([
          "-n",
          "shop-lab",
          "get",
          "deployment",
          "campaign",
          "--ignore-not-found",
          "-o",
          "name",
        ]),
      ]);
      if (existing.trim())
        throw new Error(
          "Campaign already exists; end the campaign before triggering again.",
        );
      if (
        !nodes.items.find((n) => n.metadata.name === "shop-lab-worker2")?.spec
          .unschedulable
      )
        throw new Error(
          "Reserve worker is already open. Reset before a new capacity incident.",
        );
      const plan = capacityPlan(nodes.items, pods.items);
      const manifest = deployment("campaign", {
        replicas: plan.replicas,
        cpu: plan.request + "m",
        memory: "32Mi",
        limit: plan.request + "m",
        command: ["node", "-e", "setInterval(()=>{},10000)"],
      });
      const c = manifest.spec.template.spec.containers[0];
      delete c.readinessProbe;
      delete c.livenessProbe;
      const file = resolve(root, ".runtime/campaign.json");
      const { writeFileSync } = await import("node:fs");
      writeFileSync(file, JSON.stringify(manifest, null, 2));
      result = { plan, output: await ka(["apply", "-f", file]) };
    } else if (action === "end") {
      await ka([
        "-n",
        "shop-lab",
        "scale",
        "deployment/load-product",
        "deployment/load-order",
        "--replicas=0",
      ]);
      result = await ka([
        "-n",
        "shop-lab",
        "delete",
        "deployment",
        "campaign",
        "--ignore-not-found",
      ]);
    } else throw new Error("Unknown incident");
    appendFileSync(
      resolve(root, ".runtime/incidents.jsonl"),
      JSON.stringify({ at: new Date().toISOString(), action, result }) + "\n",
    );
    return { action, result };
  } finally {
    busy = false;
  }
}

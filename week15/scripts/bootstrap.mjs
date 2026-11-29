import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { root, config, run, k, apply } from "./kube.mjs";
import { base } from "./manifests.mjs";
const runtime = resolve(root, ".runtime");
const vpaBase =
  "https://raw.githubusercontent.com/kubernetes/autoscaler/vertical-pod-autoscaler-1.5.1/vertical-pod-autoscaler/deploy/";
async function download(url, name) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`Download ${response.status}: ${url}`);
  const text = await response.text();
  const path = resolve(runtime, name);
  writeFileSync(path, text);
  return path;
}
export async function setup() {
  mkdirSync(runtime, { recursive: true });
  for (const [command, args] of [
    ["docker", ["info"]],
    ["kind", ["version"]],
    ["kubectl", ["version", "--client"]],
  ])
    run(command, args);
  const clusters = run("kind", ["get", "clusters"]).trim().split(/\r?\n/);
  const marker = resolve(runtime, "owned-cluster");
  if (clusters.includes("shop-lab") && !existsSync(marker))
    throw new Error(
      "shop-lab already exists but is not owned by this checkout. Refusing to overwrite.",
    );
  if (!clusters.includes("shop-lab")) {
    console.log(
      "Creating isolated kind-shop-lab (existing contexts unchanged)...",
    );
    run(
      "kind",
      [
        "create",
        "cluster",
        "--name",
        "shop-lab",
        "--kubeconfig",
        config,
        "--image",
        process.env.KIND_NODE_IMAGE ||
          "kindest/node:v1.37.0@sha256:a1ed56cfb0e7b93589bdf97c8cd566405a265939e3620fc4f5de89adff580ae5",
        "--config",
        "k8s/kind.yaml",
        "--wait",
        "180s",
      ],
      { stdio: "inherit" },
    );
    writeFileSync(marker, "shop-lab\n");
  }
  run("kind", [
    "export",
    "kubeconfig",
    "--name",
    "shop-lab",
    "--kubeconfig",
    config,
  ]);
  console.log(
    k([
      "label",
      "node",
      "shop-lab-worker",
      "shop-lab-worker2",
      "shop-lab/worker=true",
      "--overwrite",
    ]),
  );
  console.log(k(["cordon", "shop-lab-worker2"]));
  console.log("Installing Metrics Server v0.8.1...");
  const metrics = await download(
    "https://github.com/kubernetes-sigs/metrics-server/releases/download/v0.8.1/components.yaml",
    "metrics.yaml",
  );
  k(["apply", "-f", metrics]);
  k([
    "-n",
    "kube-system",
    "patch",
    "deployment",
    "metrics-server",
    "--type=json",
    "-p",
    JSON.stringify([
      {
        op: "add",
        path: "/spec/template/spec/containers/0/args/-",
        value: "--kubelet-insecure-tls",
      },
    ]),
  ]);
  k(
    [
      "-n",
      "kube-system",
      "rollout",
      "status",
      "deployment/metrics-server",
      "--timeout=180s",
    ],
    { stdio: "inherit" },
  );
  console.log("Installing real VPA v1.5.1...");
  for (const name of ["vpa-v1-crd-gen", "vpa-rbac"])
    k([
      "apply",
      "--server-side",
      "-f",
      await download(vpaBase + name + ".yaml", name + ".yaml"),
    ]);
  k([
    "wait",
    "--for=condition=Established",
    "crd/verticalpodautoscalers.autoscaling.k8s.io",
    "--timeout=60s",
  ]);
  const secret = k([
    "-n",
    "kube-system",
    "get",
    "secret",
    "vpa-tls-certs",
    "--ignore-not-found",
    "-o",
    "name",
  ]);
  if (!secret.trim()) {
    const certs = resolve(runtime, "certs");
    mkdirSync(certs, { recursive: true });
    writeFileSync(
      resolve(certs, "server.conf"),
      "[req]\nreq_extensions=v3_req\ndistinguished_name=req_distinguished_name\n[req_distinguished_name]\n[v3_req]\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:vpa-webhook.kube-system.svc\n",
    );
    const openssl = (args) =>
      run("docker", [
        "run",
        "--rm",
        "-v",
        `${certs}:/certs`,
        "-w",
        "/certs",
        "python:3",
        "openssl",
        ...args,
      ]);
    openssl([
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      "caKey.pem",
      "-out",
      "caCert.pem",
      "-days",
      "365",
      "-subj",
      "/CN=shop-lab-vpa-ca",
    ]);
    openssl([
      "req",
      "-new",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      "serverKey.pem",
      "-out",
      "server.csr",
      "-subj",
      "/CN=vpa-webhook.kube-system.svc",
      "-config",
      "server.conf",
    ]);
    openssl([
      "x509",
      "-req",
      "-in",
      "server.csr",
      "-CA",
      "caCert.pem",
      "-CAkey",
      "caKey.pem",
      "-CAcreateserial",
      "-out",
      "serverCert.pem",
      "-days",
      "365",
      "-extensions",
      "v3_req",
      "-extfile",
      "server.conf",
    ]);
    const data = Object.fromEntries(
      ["caKey.pem", "caCert.pem", "serverKey.pem", "serverCert.pem"].map(
        (n) => [n, readFileSync(resolve(certs, n)).toString("base64")],
      ),
    );
    apply({
      apiVersion: "v1",
      kind: "Secret",
      metadata: { name: "vpa-tls-certs", namespace: "kube-system" },
      type: "Opaque",
      data,
    });
  }
  for (const name of [
    "admission-controller-service",
    "recommender-deployment",
    "updater-deployment",
    "admission-controller-deployment",
  ])
    k([
      "apply",
      "-f",
      await download(vpaBase + name + ".yaml", name + ".yaml"),
    ]);
  // Shorter sampling is for classroom observation; recommendations remain controller-generated.
  k([
    "-n",
    "kube-system",
    "patch",
    "deployment",
    "vpa-recommender",
    "--type=json",
    "-p",
    JSON.stringify([
      {
        op: "add",
        path: "/spec/template/spec/containers/0/args",
        value: ["--v=2", "--recommender-interval=10s"],
      },
    ]),
  ]);
  k([
    "-n",
    "kube-system",
    "patch",
    "deployment",
    "vpa-updater",
    "--type=json",
    "-p",
    JSON.stringify([
      {
        op: "add",
        path: "/spec/template/spec/containers/0/args",
        value: ["--v=2", "--updater-interval=10s", "--min-replicas=2"],
      },
    ]),
  ]);
  for (const name of [
    "vpa-recommender",
    "vpa-updater",
    "vpa-admission-controller",
  ])
    k(
      [
        "-n",
        "kube-system",
        "rollout",
        "status",
        `deployment/${name}`,
        "--timeout=240s",
      ],
      { stdio: "inherit" },
    );
  console.log("Building and loading application image...");
  run("docker", ["build", "-t", "shop-lab:1.0.0", "."], { stdio: "inherit" });
  run(
    "kind",
    ["load", "docker-image", "shop-lab:1.0.0", "--name", "shop-lab"],
    { stdio: "inherit" },
  );
  apply(base());
  k(["apply", "-f", "k8s/hpa.yaml", "-f", "k8s/vpa.yaml"]);
  for (const name of ["product", "order", "gateway"])
    k(
      [
        "-n",
        "shop-lab",
        "rollout",
        "status",
        `deployment/${name}`,
        "--timeout=180s",
      ],
      { stdio: "inherit" },
    );
  console.log(
    "Setup complete. Run start.cmd. kubectl uses .runtime/kubeconfig via k.cmd.",
  );
}
export function reset() {
  if (!existsSync(resolve(runtime, "owned-cluster")))
    throw new Error("No owned shop-lab cluster; run setup first.");
  console.log(
    "Resetting only namespace shop-lab; simulated orders are not persisted.",
  );
  k(["uncordon", "shop-lab-worker"]);
  k(
    [
      "delete",
      "namespace",
      "shop-lab",
      "--ignore-not-found",
      "--wait=true",
      "--timeout=180s",
    ],
    { stdio: "inherit" },
  );
  k(["cordon", "shop-lab-worker2"]);
  apply(base());
  k(["apply", "-f", "k8s/hpa.yaml", "-f", "k8s/vpa.yaml"]);
  for (const name of ["product", "order", "gateway"])
    k(
      [
        "-n",
        "shop-lab",
        "rollout",
        "status",
        `deployment/${name}`,
        "--timeout=180s",
      ],
      { stdio: "inherit" },
    );
  console.log(
    "Baseline restored: HPA 2/2, VPA Off, loads stopped, reserve worker cordoned.",
  );
}

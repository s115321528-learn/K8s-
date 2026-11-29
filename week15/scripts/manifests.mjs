export const namespace = "shop-lab";
export const image = "shop-lab:1.0.0";
export function deployment(
  name,
  {
    replicas = 2,
    service = name,
    cpu = "100m",
    memory = "64Mi",
    limit = "500m",
    command,
    env = [],
  } = {},
) {
  return {
    apiVersion: "apps/v1",
    kind: "Deployment",
    metadata: {
      name,
      namespace,
      labels: { "app.kubernetes.io/part-of": "shop-lab" },
    },
    spec: {
      replicas,
      selector: { matchLabels: { app: name } },
      strategy: {
        type: "RollingUpdate",
        rollingUpdate: { maxUnavailable: 0, maxSurge: 1 },
      },
      template: {
        metadata: { labels: { app: name } },
        spec: {
          nodeSelector: { "shop-lab/worker": "true" },
          automountServiceAccountToken: false,
          terminationGracePeriodSeconds: 10,
          securityContext: {
            runAsNonRoot: true,
            runAsUser: 1000,
            fsGroup: 1000,
          },
          containers: [
            {
              name: "app",
              image,
              imagePullPolicy: "IfNotPresent",
              ...(command ? { command } : {}),
              env: [{ name: "SERVICE", value: service }, ...env],
              ports: [{ containerPort: 8080 }],
              resources: {
                requests: { cpu, memory },
                limits: { cpu: limit, memory: "256Mi" },
              },
              securityContext: {
                allowPrivilegeEscalation: false,
                readOnlyRootFilesystem: true,
                capabilities: { drop: ["ALL"] },
              },
              readinessProbe: {
                httpGet: { path: "/healthz", port: 8080 },
                periodSeconds: 5,
                timeoutSeconds: 3,
                failureThreshold: 6,
              },
              livenessProbe: {
                httpGet: { path: "/healthz", port: 8080 },
                periodSeconds: 10,
                timeoutSeconds: 5,
                failureThreshold: 12,
              },
            },
          ],
        },
      },
    },
  };
}
export function service(name) {
  return {
    apiVersion: "v1",
    kind: "Service",
    metadata: { name, namespace },
    spec: {
      selector: { app: name },
      ports: [{ port: 8080, targetPort: 8080 }],
    },
  };
}
export function base() {
  return {
    apiVersion: "v1",
    kind: "List",
    items: [
      {
        apiVersion: "v1",
        kind: "Namespace",
        metadata: {
          name: namespace,
          labels: { "app.kubernetes.io/part-of": "shop-lab" },
        },
      },
      deployment("product"),
      deployment("order", { limit: "1000m" }),
      deployment("gateway", { replicas: 1, cpu: "50m" }),
      ...["product", "order", "gateway", "load-product", "load-order"].map(
        service,
      ),
      ...["product", "order"].map((mode) =>
        deployment("load-" + mode, {
          replicas: 0,
          cpu: "50m",
          limit: "200m",
          command: ["node", "app/load.mjs"],
          env: [
            {
              name: "TARGET",
              value: `http://${mode}:8080/api/${mode === "product" ? "products" : "orders"}`,
            },
            { name: "MODE", value: mode },
            { name: "CONCURRENCY", value: "12" },
            { name: "DURATION_SECONDS", value: "900" },
          ],
        }),
      ),
      {
        apiVersion: "policy/v1",
        kind: "PodDisruptionBudget",
        metadata: { name: "order", namespace },
        spec: { minAvailable: 1, selector: { matchLabels: { app: "order" } } },
      },
    ],
  };
}

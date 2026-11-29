const $ = (id) => document.getElementById(id),
  history = { product: [], order: [] };
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function facts(id, values) {
  $(id).replaceChildren(
    ...values.map(([name, value]) => {
      const div = el("div");
      div.append(el("label", name), el("strong", value ?? "—"));
      return div;
    }),
  );
}
function cpu(q) {
  if (q == null) return null;
  const s = String(q);
  return s.endsWith("n")
    ? parseFloat(s) / 1e6
    : s.endsWith("u")
      ? parseFloat(s) / 1000
      : s.endsWith("m")
        ? parseFloat(s)
        : Number(s) * 1000;
}
function update(data) {
  const errors = Object.entries(data.errors || {});
  $("connection").textContent = errors.length
    ? "部分資料不可用"
    : "● 叢集已連線";
  $("connection").className = "pill" + (errors.length ? " warn" : "");
  $("updated").textContent =
    `${data.source} · 擷取時間 ${new Date(data.observedAt).toLocaleTimeString()} · 約每 5 秒更新`;
  $("error").classList.toggle("hidden", !errors.length);
  $("error").textContent = errors
    .map(([key, value]) => key + ": " + value)
    .join("\n");
  const dep = (name) => data.deployments?.find((d) => d.metadata.name === name);
  for (const name of ["product", "order"]) {
    const d = dep(name);
    $(name + "-ready").textContent = d
      ? `${d.status.readyReplicas || 0} / ${d.spec.replicas}`
      : "—";
  }
  const h = data.hpa?.find((h) => h.metadata.name === "product"),
    v = data.vpa?.find((v) => v.metadata.name === "order");
  facts("hpa-facts", [
    [
      "CPU 使用率 / 目標",
      `${h?.status.currentMetrics?.[0]?.resource?.current?.averageUtilization ?? "—"}% / ${h?.spec.metrics?.[0]?.resource?.target?.averageUtilization ?? "—"}%`,
    ],
    ["Min / Max", h ? `${h.spec.minReplicas} / ${h.spec.maxReplicas}` : "—"],
    [
      "ScalingLimited",
      h?.status.conditions?.find((c) => c.type === "ScalingLimited")?.status,
    ],
    ["期望副本", h?.status.desiredReplicas],
  ]);
  const rec = v?.status.recommendation?.containerRecommendations?.[0];
  facts("vpa-facts", [
    ["更新模式", v?.spec.updatePolicy?.updateMode],
    ["推薦 CPU", rec?.target?.cpu ?? "等待推薦"],
    ["推薦 Memory", rec?.target?.memory ?? "等待推薦"],
    [
      "受控資源",
      v?.spec.resourcePolicy?.containerPolicies?.[0]?.controlledValues,
    ],
  ]);
  $("pending").textContent = data.pods
    ? data.pods.filter((p) => p.status.phase === "Pending").length
    : "—";
  const workers = data.nodes?.filter(
    (n) => n.name !== "shop-lab-control-plane",
  );
  facts("capacity-facts", [
    [
      "可排程 Worker",
      workers?.filter((n) => !n.unschedulable && n.ready === "True").length,
    ],
    ["預備 Worker", workers?.filter((n) => n.unschedulable).length],
  ]);
  $("nodes").replaceChildren();
  for (const n of data.nodes || []) {
    const div = el("div", undefined, "node");
    div.append(
      el("h3", n.name),
      el(
        "span",
        n.unschedulable
          ? "SchedulingDisabled"
          : n.ready === "True"
            ? "Ready"
            : "NotReady",
        "pill" + (n.unschedulable ? " warn" : ""),
      ),
      el(
        "p",
        `${n.requestedCpu ?? "—"}m / ${n.allocatableCpu ?? "—"}m`,
        "muted",
      ),
    );
    const bar = el("div", undefined, "bar"),
      fill = el("span");
    fill.style.width =
      Math.min(100, (100 * n.requestedCpu) / n.allocatableCpu) + "%";
    bar.append(fill);
    div.append(bar);
    $("nodes").append(div);
  }
  $("pods").replaceChildren();
  for (const p of data.pods || []) {
    const usage = data.metrics?.items?.find(
      (m) => m.metadata.name === p.metadata.name,
    );
    const used = usage?.containers?.reduce((s, c) => s + cpu(c.usage.cpu), 0);
    const containers = p.spec.containers || [],
      statuses = p.status.containerStatuses || [];
    const row = el("tr");
    const values = [
      p.metadata.name,
      `${p.status.phase} · ${statuses.filter((s) => s.ready).length}/${containers.length}`,
      used == null ? "—" : Math.round(used) + "m",
      containers.map((c) => c.resources?.requests?.cpu || "0").join(" + "),
      containers.map((c) => c.resources?.requests?.memory || "0").join(" + "),
      statuses.reduce((s, c) => s + c.restartCount, 0),
      p.spec.nodeName || "尚未排程",
    ];
    row.append(...values.map((v) => el("td", v)));
    $("pods").append(row);
  }
  $("events").replaceChildren();
  const events = [...(data.events || [])]
    .sort(
      (a, b) =>
        new Date(b.lastTimestamp || b.metadata.creationTimestamp) -
        new Date(a.lastTimestamp || a.metadata.creationTimestamp),
    )
    .slice(0, 30);
  for (const e of events)
    $("events").append(
      el(
        "div",
        `${e.lastTimestamp || e.metadata.creationTimestamp} [${e.reason}] ${e.involvedObject.name}: ${e.message}`,
        "event" + (e.type === "Warning" ? " warn" : ""),
      ),
    );
  if (!events.length)
    $("events").append(el("p", "暫無事件／資料尚未取得", "muted"));
  for (const mode of ["product", "order"]) {
    const l = data.loads?.[mode];
    $(mode + "-load").textContent = l
      ? `${l.active ? "HTTP 負載執行中" : "負載已到期"} · ${l.sent} 次 / ${l.failed} 錯誤\n平均 ${Math.round(l.meanMs)} ms · 最近 500 次 P95 ${l.p95Ms == null ? "—" : Math.round(l.p95Ms)} ms`
      : "負載未啟動或資料不可用";
    const svg = $(mode + "-trend");
    if (l?.sent) {
      history[mode].push(l.meanMs);
      if (history[mode].length > 30) history[mode].shift();
    }
    svg.replaceChildren();
    if (history[mode].length > 1) {
      const line = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "polyline",
        ),
        max = Math.max(1, ...history[mode]);
      line.setAttribute(
        "points",
        history[mode]
          .map(
            (v, i) =>
              `${(i * 300) / (history[mode].length - 1)},${34 - (v / max) * 30}`,
          )
          .join(" "),
      );
      svg.append(line);
    }
  }
}
async function poll() {
  try {
    const r = await fetch("/api/snapshot", {
      signal: AbortSignal.timeout(60000),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error);
    update(data);
  } catch (e) {
    $("connection").textContent = "連線中斷 · 畫面資料可能過期";
    $("connection").className = "pill bad";
    $("error").classList.remove("hidden");
    $("error").textContent = e.message;
  } finally {
    setTimeout(poll, 5000);
  }
}
poll();

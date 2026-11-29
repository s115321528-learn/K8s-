const $ = (id) => document.getElementById(id),
  money = (n) => "NT$ " + n.toLocaleString("zh-TW");
let catalog = [],
  cart = {},
  busy = false;
try {
  const saved = JSON.parse(localStorage.getItem("shop-cart") || "{}");
  if (saved && typeof saved === "object" && !Array.isArray(saved)) cart = saved;
} catch {}
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function renderProducts() {
  const filtered = catalog.filter((p) =>
    (p.name + p.category).includes($("search").value.trim()),
  );
  $("count").textContent = filtered.length + " 件";
  $("products").replaceChildren();
  for (const p of filtered) {
    const c = el("article", undefined, "product"),
      art = el("div", p.icon, "product-image");
    art.style.background = p.color;
    const body = el("div", undefined, "product-body");
    body.append(el("span", p.category, "muted"), el("h3", p.name));
    const row = el("div", undefined, "price-row"),
      btn = el("button", "+", "add");
    btn.setAttribute("aria-label", "加入購物車 " + p.name);
    btn.onclick = () => {
      if (busy) return;
      cart[p.id] = Math.min(20, (cart[p.id] || 0) + 1);
      renderCart();
    };
    row.append(el("span", money(p.price), "price"), btn);
    body.append(row);
    c.append(art, body);
    $("products").append(c);
  }
  if (!filtered.length)
    $("products").append(el("p", "沒有符合的商品", "empty"));
}
function renderCart() {
  document
    .querySelectorAll(".add")
    .forEach((button) => (button.disabled = busy));
  $("cart").replaceChildren();
  let total = 0,
    count = 0;
  for (const [id, quantity] of Object.entries(cart)) {
    const p = catalog.find((p) => p.id === id);
    if (!p || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      delete cart[id];
      continue;
    }
    total += p.price * quantity;
    count += quantity;
    const row = el("div", undefined, "cart-row"),
      controls = el("div", undefined, "cart-controls"),
      qty = el("input");
    qty.type = "number";
    qty.min = 1;
    qty.max = 20;
    qty.value = quantity;
    qty.setAttribute("aria-label", p.name + " 數量");
    qty.disabled = busy;
    qty.onchange = () => {
      cart[id] = Math.max(1, Math.min(20, Math.floor(Number(qty.value)) || 1));
      renderCart();
    };
    const remove = el("button", "移除", "remove");
    remove.disabled = busy;
    remove.onclick = () => {
      delete cart[id];
      renderCart();
    };
    controls.append(qty, el("span", money(p.price * quantity)), remove);
    row.append(el("strong", p.name), controls);
    $("cart").append(row);
  }
  if (!count) $("cart").append(el("p", "把喜歡的商品放進來吧。", "empty"));
  $("cart-count").textContent = count + " 件";
  $("total").textContent = money(total);
  $("checkout").disabled = !count || busy;
  $("checkout").textContent = busy ? "訂單處理中…" : "模擬送出訂單 →";
  try {
    localStorage.setItem("shop-cart", JSON.stringify(cart));
  } catch {}
}
async function load() {
  $("api-state").textContent = "正在連線商品服務…";
  $("catalog-error").classList.add("hidden");
  $("retry").classList.add("hidden");
  const start = performance.now();
  try {
    const r = await fetch("/api/products", {
        signal: AbortSignal.timeout(12000),
      }),
      data = await r.json();
    if (!r.ok) throw new Error(data.error || "商品服務暫時無法使用");
    catalog = data.products;
    renderProducts();
    renderCart();
    $("api-state").textContent =
      `● 商品服務已連線 · ${Math.round(performance.now() - start)} ms · ${data.pod}`;
  } catch (e) {
    $("api-state").textContent = "商品服務異常";
    $("catalog-error").textContent =
      e.message + "。請前往維運中心檢查服務狀態。";
    $("catalog-error").classList.remove("hidden");
    $("retry").classList.remove("hidden");
  }
}
$("search").addEventListener("input", renderProducts);
$("retry").onclick = load;
$("checkout").onclick = async () => {
  if (busy) return;
  const items = Object.entries(cart).map(([id, quantity]) => ({
    id,
    quantity,
  }));
  busy = true;
  renderCart();
  const started = performance.now();
  $("order-result").className = "notice";
  $("order-result").textContent = "正在呼叫訂單服務…";
  try {
    const r = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
        signal: AbortSignal.timeout(12000),
      }),
      data = await r.json();
    if (!r.ok) throw new Error(data.error || "送單失敗");
    $("order-result").className = "notice success receipt";
    $("order-result").textContent =
      `模擬訂單已成立 ✓\n${data.id}\n合計 ${money(data.total)} · ${Math.round(performance.now() - started)} ms\n${data.message}`;
    cart = {};
  } catch (e) {
    $("order-result").className = "notice error";
    $("order-result").textContent =
      `無法確認送單結果：${e.message}\n購物車已保留。本實驗不儲存訂單，也不會付款。`;
  } finally {
    busy = false;
    renderCart();
  }
};
load();

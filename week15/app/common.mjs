import http from "node:http";
export const products = Object.freeze([
  {
    id: "headphones",
    name: "無線降噪耳機",
    category: "音樂生活",
    price: 1290,
    icon: "🎧",
    color: "#e4eef3",
  },
  {
    id: "keyboard",
    name: "機械鍵盤",
    category: "桌面選物",
    price: 2490,
    icon: "⌨️",
    color: "#eee9df",
  },
  {
    id: "powerbank",
    name: "行動電源",
    category: "行動配件",
    price: 790,
    icon: "🔋",
    color: "#e5eddc",
  },
  {
    id: "speaker",
    name: "迷你藍牙喇叭",
    category: "音樂生活",
    price: 990,
    icon: "🔊",
    color: "#eee1df",
  },
  {
    id: "mouse",
    name: "無線滑鼠",
    category: "桌面選物",
    price: 690,
    icon: "🖱️",
    color: "#e7e3ef",
  },
  {
    id: "camera",
    name: "隨身相機",
    category: "週末旅行",
    price: 3990,
    icon: "📷",
    color: "#dfece6",
  },
]);
export function orderTotal(body) {
  if (
    !body ||
    !Array.isArray(body.items) ||
    !body.items.length ||
    body.items.length > 20
  )
    throw new Error("購物車需有 1–20 個品項");
  const seen = new Set();
  const items = body.items.map((item) => {
    const product = products.find((p) => p.id === item?.id);
    if (
      !product ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 20 ||
      seen.has(item.id)
    )
      throw new Error("商品或數量不正確（每項 1–20 件）");
    seen.add(item.id);
    return {
      id: product.id,
      name: product.name,
      quantity: item.quantity,
      price: product.price,
    };
  });
  return {
    items,
    total: items.reduce((sum, i) => sum + i.quantity * i.price, 0),
    currency: "TWD",
  };
}
export function json(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}
export async function readBody(req) {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 16384) throw new Error("Request body too large");
  }
  return JSON.parse(text);
}
// New connections let the Kubernetes Service distribute requests across replicas.
export function request(url, { method = "GET", body, timeout = 10000 } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      url,
      {
        method,
        agent: false,
        headers: data
          ? {
              "Content-Type": "application/json",
              "Content-Length": Buffer.byteLength(data),
            }
          : {},
      },
      (res) => {
        let text = "";
        res.on("data", (c) => {
          text += c;
          if (text.length > 2_000_000)
            req.destroy(new Error("Upstream response too large"));
        });
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(text) });
          } catch {
            reject(new Error("Invalid upstream JSON"));
          }
        });
        res.on("error", reject);
      },
    );
    req.setTimeout(timeout, () => req.destroy(new Error("Upstream timeout")));
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

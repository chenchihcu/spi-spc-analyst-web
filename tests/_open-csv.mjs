// 開真正的首頁、上傳一份 CSV、填完必填後按「開始分析」。等待一律輪詢條件。
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
export const btn = (root, t) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t));

export async function openWith(csv) {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(w) { Object.assign(w, { TextDecoder }); } });
  const w = dom.window, d = w.document;
  await until(() => btn(d, "載入") || d.querySelector("input[type=file]"), "首頁");
  if (btn(d, "載入")) btn(d, "載入").click();
  const inp = await until(() => d.querySelector("input[type=file]"), "檔案欄");
  Object.defineProperty(inp, "files", { configurable: true, value: [{ name: "m_TOP.csv", text: async () => csv, arrayBuffer: async () => new TextEncoder().encode(csv).buffer }] });
  inp.dispatchEvent(new w.Event("change", { bubbles: true }));
  await until(() => d.querySelector(".readout"), "讀取結果");
  const vals = { 產品料號: "DEMO", 版次: "A1", 面別: "TOP", 鋼板厚度: "120", 自訂工單號碼: "W-1", 批號: "L-1" };
  for (const l of d.querySelectorAll(".form label")) {
    const k = Object.keys(vals).find((x) => l.textContent.trim().startsWith(x)), i = l.querySelector("input");
    if (!k || !i) continue;
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(i, vals[k]);
    i.dispatchEvent(new w.Event("input", { bubbles: true }));
  }
  await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
  btn(d, "③ 開始分析").click();
  await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
  return dom;
}

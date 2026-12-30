// 補審 #405、#407、#408、#412 找到的 11 點：畫面部分。同一頁走完，避免重複開頁。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM, VirtualConsole } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";

const enc = new TextEncoder();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 30000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
/** 12 片板 × 12 個焊墊；只有橋接間距欄位，每板焊墊 1 的間距 30 µm（低於門檻 40） */
const csv = () => {
  let s = "Board,Component,Pin,Volume(%),Height(um),Area(%),X(mm),Y(mm),BridgeGap\n";
  for (let b = 1; b <= 12; b++) for (let c = 1; c <= 6; c++) for (const i of [1, 2]) s += `B${String(b).padStart(2, "0")},U${c},${i},${95 + ((b * 7 + c * 3 + i) % 11)},${115 + ((b + c) % 9)},${97 + ((b * 3 + c) % 7)},${c * 6 + i},${c * 4},${c === 1 && i === 1 ? 30 : 100}\n`;
  return s;
};
let dom, w, d, btn, q;
const setFile = (inp, name, text) => {
  const bytes = enc.encode(text);
  Object.defineProperty(inp, "files", { configurable: true, value: [{ name, size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(0), text: async () => text }] });
  inp.dispatchEvent(new w.Event("change", { bubbles: true }));
};
test.before(async () => {
  dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, virtualConsole: new VirtualConsole(), beforeParse(x) { Object.assign(x, { TextDecoder, Response, DecompressionStream }); } });
  w = dom.window; d = w.document;
  btn = (t) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t));
  q = (id) => d.querySelector(`[data-testid=${id}]`);
  setFile(await until(() => d.querySelector("input[type=file]"), "檔案欄"), "m.csv", csv());
  await until(() => d.querySelector(".readout"), "讀取結果");
  const vals = { 產品料號: "PN", 版次: "A1", 面別: "TOP", 鋼板厚度: "120", 自訂工單號碼: "W-1", 批號: "L-1", 量測日期: "2026-12-01", 量測時間: "08:30" };
  for (const l of d.querySelectorAll(".form label")) {
    const k = Object.keys(vals).find((x) => l.textContent.trim().startsWith(x)), i = l.querySelector("input");
    if (!k || !i) continue;
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(i, vals[k]);
    i.dispatchEvent(new w.Event("input", { bubbles: true }));
  }
  await until(() => !btn("③ 開始分析").disabled, "必填填完");
  btn("③ 開始分析").click();
  await until(() => q("headline"), "1 總覽");
});
test.after(() => dom && dom.window.close());

const ptr = (el, type, x) => el.dispatchEvent(new w.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 100 }));

test("9 上一頁回到不在這批資料的群組與板序：退回有效範圍，不是空白頁", async () => {
  w.history.pushState(null, "", "#/l1?g=%E5%88%A5%E6%89%B9%E7%BE%A4%E7%B5%84&from=50&to=60");
  w.dispatchEvent(new w.PopStateEvent("popstate"));
  await until(() => w.location.hash === "#/l1?from=12&to=12", "網址改成有效範圍：" + w.location.hash);
  await until(() => q("headline") && !/沒有規格界限|沒有量測資料/.test(d.querySelector(".app").textContent), "總覽有數字");
  w.history.pushState(null, "", "#/l1");
  w.dispatchEvent(new w.PopStateEvent("popstate"));
  await until(() => w.location.hash === "#/l1", "還原");
});

test("10 框選放大後，第一次點管制圖的點就會開到那片板", async () => {
  btn("2 單項分析").click();
  const ctl = await until(() => q("ctl-main")?.querySelector("circle.hit") && q("ctl-main"), "管制圖"), n0 = Number(ctl.dataset.points);
  ptr(ctl, "pointerdown", 250); ptr(ctl, "pointermove", 420);
  await until(() => q("ctl-brush"), "選取框");
  ptr(ctl, "pointerup", 420);
  ptr(ctl, "click", 420); // 瀏覽器：指標被圖擷取，click 落在圖上
  await until(() => Number(q("ctl-main").dataset.points) < n0, "放大");
  assert.ok(q("ctl-main"), "放開框選不會跳頁");
  const c = q("ctl-main").querySelector("circle.hit"), lab = c.dataset.lab;
  ptr(c, "pointerdown", 300); ptr(c, "pointerup", 300); ptr(c, "click", 300);
  await until(() => q("bmap"), "第一次點就到細節頁");
  assert.match(d.querySelector(".app").textContent, new RegExp(`板面位置圖：[^（]*（${lab}）`));
});

test("10 框選放開後的 click 落在點上時不跳頁", async () => {
  btn("2 單項分析").click();
  const ctl = await until(() => q("ctl-main")?.querySelector("circle.hit") && q("ctl-main"), "管制圖");
  ptr(ctl, "pointerdown", 250); ptr(ctl, "pointermove", 420);
  await until(() => q("ctl-brush"), "選取框");
  ptr(ctl, "pointerup", 420);
  ptr(ctl.querySelector("circle.hit"), "click", 420);
  await sleep(100);
  assert.ok(q("ctl-main") && !q("bmap"), "仍在單項分析");
});

test("6 形貌卡：只有間距的檔案列得出風險，沒有的欄位不亮綠燈", async () => {
  btn("4 關聯分析").click();
  const card = await until(() => q("morph-tbl"), "形貌風險表");
  assert.equal(card.querySelectorAll("tbody tr").length, 12, "每片板 1 個");
  assert.match(card.querySelector("tbody tr").textContent, /30\.0.*間距$/);
  const pills = [...q("morph-kpi").querySelectorAll(".pill")];
  for (const p of pills) if (/—/.test(p.textContent)) assert.equal(p.className.trim(), "pill", p.textContent + " 沒有資料，不標合格");
  assert.ok(pills.some((p) => /最小橋接間距 30\.0/.test(p.textContent) && /ng|bad|warn/.test(p.className)));
});

test("4 位置圖：沒有設定目標時不寫成目標", () => {
  const s = readFileSync(new URL("../src/next/detail-page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(s, /目標 \{fmt\(d\.map\.tgt|比目標\$\{/);
  assert.match(s, /d\.map\.basis === "mean" \? "範圍內平均" : "目標"/);
});

test("1 GR&R：重複量測完全相同的小數資料不說量測可信", async () => {
  btn("比較與報告").click();
  (await until(() => [...d.querySelectorAll("[role=tab]")].find((b) => b.textContent.trim() === "實驗驗證"), "實驗驗證分頁")).click();
  const inp = await until(() => d.querySelector('input[aria-label="上傳重複量測 CSV"]'), "重複量測檔");
  let s = "Pad,Operator,Trial,Volume\n";
  [96.3, 101.7, 88.9, 104.2, 99.6].forEach((v, i) => { for (const o of ["A", "B", "C"]) for (const t of [1, 2, 3]) s += `P${i},${o},${t},${v}\n`; });
  setFile(inp, "grr.csv", s);
  await until(() => q("grr-infer"), "GR&R 結果");
  assert.ok(q("grr-degenerate"));
  assert.match(q("grr-infer").textContent, /無法判定量測系統/);
  assert.doesNotMatch(q("grr-kpi").textContent, /可接受|足以區分/);
  assert.match(q("grr-ndc").textContent, /ndc5退化資料/);
});

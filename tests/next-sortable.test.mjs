// 所有一覽表點欄名排序（使用者 2026-12-22 要求）：數字依數值、文字依中文排序，空白與「—」排最後；
// 再點一次反向；合計列固定在最上面；React 重畫表格後保持同一個排序；相關矩陣不排序。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import { cellKey, compareKeys, installSortableTables } from "../src/next/sortable.ts";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}

test("排序值：千分位、百分比、負號、約略符號都讀成數字；空白與「—」排最後", () => {
  const k = (t) => cellKey({ querySelector: () => null, textContent: t });
  assert.equal(k("1,234.5").n, 1234.5);
  assert.equal(k("12.3%").n, 12.3);
  assert.equal(k("−0.8 µm").n, -0.8);
  assert.equal(k("< 0.001").n, 0.001);
  const vals = ["10", "—", "2", "", "-3", "1.5"].map(k);
  const asc = [...vals].sort((a, b) => compareKeys(a, b, "asc")).map((x) => x.s);
  assert.deepEqual(asc.slice(0, 4), ["-3", "1.5", "2", "10"]);
  assert.ok(["—", ""].includes(asc[4]) && ["—", ""].includes(asc[5]), "空白排最後");
  const desc = [...vals].sort((a, b) => compareKeys(a, b, "desc")).map((x) => x.s);
  assert.deepEqual(desc.slice(0, 4), ["10", "2", "1.5", "-3"]);
  assert.ok(["—", ""].includes(desc[4]), "反向時空白仍排最後");
});

test("日期欄依先後排序：同一年的紀錄也分得出順序", () => {
  const k = (t) => cellKey({ querySelector: () => null, textContent: t });
  const vals = ["2026/12/23 04:26:40", "2026/9/21 14:13:20", "2026/12/11 14:40:00", "2026/12/11 9:05:00", "2025/12/31 23:59:59"].map(k);
  const asc = [...vals].sort((a, b) => compareKeys(a, b, "asc")).map((x) => x.s);
  assert.deepEqual(asc, ["2025/12/31 23:59:59", "2026/9/21 14:13:20", "2026/12/11 9:05:00", "2026/12/11 14:40:00", "2026/12/23 04:26:40"]);
  assert.equal(k("2026.5").n, 2026.5, "一般數字不誤判成日期");
});

test("點表頭排序、再點反向；合計列固定；表格內容被重畫後保持排序；data-nosort 不排", async () => {
  const dom = new JSDOM(`<table id="t"><thead><tr><th>群組</th><th>Cpk</th></tr></thead><tbody>
    <tr class="all"><td>全部</td><td>1.10</td></tr><tr><td>U2 BGA</td><td>0.80</td></tr><tr><td>C0402</td><td>1.67</td></tr><tr><td>QFN16</td><td>—</td></tr><tr><td>R0201</td><td>1.33</td></tr>
  </tbody></table><table id="n" data-nosort><thead><tr><th>a</th></tr></thead><tbody><tr><td>2</td></tr><tr><td>1</td></tr></tbody></table>`);
  const w = dom.window, d = w.document;
  Object.assign(globalThis, { Element: w.Element, MutationObserver: w.MutationObserver });
  installSortableTables(d);
  const col = (id, c) => [...d.querySelectorAll(`#${id} tbody tr`)].map((r) => r.cells[c].textContent);
  const th = d.querySelectorAll("#t th")[1];
  th.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  assert.deepEqual(col("t", 1), ["1.10", "0.80", "1.33", "1.67", "—"], "由小到大，合計列在最上，— 在最後");
  assert.equal(th.getAttribute("aria-sort"), "ascending");
  th.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  assert.deepEqual(col("t", 1), ["1.10", "1.67", "1.33", "0.80", "—"], "由大到小");
  assert.equal(th.getAttribute("aria-sort"), "descending");
  // 模擬 React 改寫一格內容：排序要重新套用
  d.querySelectorAll("#t tbody tr")[3].cells[1].textContent = "2.00";
  await sleep(20);
  assert.deepEqual(col("t", 1), ["1.10", "2.00", "1.67", "1.33", "—"], "改值後重新排序");
  d.querySelector("#n th").dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  assert.deepEqual(col("n", 0), ["2", "1"], "data-nosort 不排序");
});

test("新版面：逐板統計點「不良焊墊」由小到大，再點由大到小", async () => {
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true });
  const w = dom.window, d = w.document;
  const btn = (txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
  try {
    (await until(() => btn("載入範例資料"), "載入頁")).click();
    (await until(() => btn("填入範例值"), "範例值")).click();
    (await until(() => { const b = btn("③ 開始分析"); return b && !b.disabled && b; }, "開始分析")).click();
    (await until(() => { const b = btn("3 板與焊墊細節"); return b && !b.disabled && b; }, "第 3 層")).click();
    const table = await until(() => d.querySelector("[data-testid=boards]"), "逐板統計");
    const th = [...table.querySelectorAll("thead th")].find((x) => x.textContent.startsWith("不良焊墊"));
    assert.ok(th.classList.contains("sortable"), "表頭標示可排序");
    th.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
    const idx = [...th.parentElement.children].indexOf(th);
    const vals = () => [...d.querySelectorAll("[data-testid=boards] tbody tr")].map((r) => Number(r.cells[idx].textContent.replace(/,/g, "")));
    const v1 = vals();
    assert.deepEqual(v1, [...v1].sort((a, b) => a - b), "由小到大");
    th.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
    const v2 = vals();
    assert.deepEqual(v2, [...v2].sort((a, b) => b - a), "由大到小");
  } finally {
    dom.window.close();
  }
});

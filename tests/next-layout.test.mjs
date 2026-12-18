// 新版面預覽（src/next，React＋TypeScript）：建置後在 jsdom 操作一遍，確認
// 分析順序、必填欄位擋住開始分析、第 1 層 6 項總表，以及主數字與分析結果層、統計核心一致。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import * as core from "../src/core/core.mjs";
import { buildOverview } from "../src/app/overview.mts";
import { checkTrace, EMPTY_TRACE } from "../src/app/trace.mts";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 8000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}

test("trace：必填沒填完不能開始，數量與板數不一致會提醒", () => {
  const c0 = checkTrace(EMPTY_TRACE, 25);
  assert.equal(c0.ready, false);
  assert.equal(c0.required, 8);
  assert.ok(c0.missing.includes("量測時間") && c0.missing.includes("數量（片）"));
  const t = { part: "P", rev: "A", side: "TOP", stencil: "120", workOrder: "W1", lot: "", date: "2026-12-18", time: "09:00", qty: "24" };
  const c1 = checkTrace(t, 25);
  assert.equal(c1.ready, true, "批號是選填");
  assert.match(c1.qtyNote, /請確認/);
  assert.equal(checkTrace({ ...t, qty: "25" }, 25).qtyNote, "數量 25 片，檔案讀到 25 片板");
  assert.equal(checkTrace(t, 0).ready, false, "沒有資料不能開始");
});

test("overview：6 項總表與群組 Cpk 直接取 analyze()", () => {
  const rows = core.sampleData();
  const st = { ...core.S, rows, metrics: ["volume", "height", "area", "offx", "offy"], metric: "volume", group: "ALL", comp: null, specs: JSON.parse(JSON.stringify(core.DEF_SPECS)), stencil: 120, heightUnit: "um", step: { on: false, zones: [] }, aperture: { groups: {} }, wipe: 5 };
  const ov = buildOverview(st);
  assert.deepEqual(ov.metrics.map((m) => m.key), ["volume", "area", "height", "hpct", "offx", "offy"]);
  for (const m of ov.metrics) {
    const A = core.analyze({ ...st, metric: m.key });
    assert.equal(m.cpk, A.cap.cpk, m.key + " Cpk");
    assert.equal(m.mean, A.gMean, m.key + " 平均");
    assert.equal(m.trend.length, A.byBoard.length);
    const i = ov.metrics.indexOf(m);
    for (const g of A.cap.groups) assert.equal(ov.heat[i][ov.groups.indexOf(g.g)].cpk, g.cpk, `${m.key} × ${g.g}`);
  }
  assert.equal(ov.worstGroup, core.analyze(st).cap.worst);
  assert.equal(ov.pareto[0].code, "INS");
});

test("預覽頁：載入 → 填製程資料 → 1 大方向，範圍切換後主數字跟著變", async () => {
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true });
  const { document, window } = dom.window;
  try {
    const btn = (txt) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
    await until(() => btn("載入範例資料"), "載入頁");
    const steps = [...document.querySelectorAll(".order .step")].map((b) => b.textContent.trim());
    assert.deepEqual(steps, ["載入", "1 大方向", "2 項目", "3 細節", "4 相互關係", "比較與報告"]);
    assert.ok(btn("1 大方向").disabled, "還沒載入時不能進第 1 層");

    btn("載入範例資料").click();
    await until(() => document.querySelector(".readout"), "讀取結果");
    assert.match(document.querySelector(".readout").textContent, /25 片板/);
    assert.ok(btn("③ 開始分析").disabled, "必填沒填完");
    assert.match(document.body.textContent, /必填 1／8 已填/);

    btn("填入範例值").click();
    await until(() => !btn("③ 開始分析").disabled, "開始分析可以按");
    assert.match(document.body.textContent, /數量 25 片，檔案讀到 25 片板/);
    btn("③ 開始分析").click();

    const head = await until(() => document.querySelector("[data-testid=headline]"), "第 1 層");
    assert.match(document.querySelector(".trace").textContent, /範例料號.*A1.*TOP.*工單 W-0001.*2026-12-18 14:30.*25 片/);
    const rows = [...document.querySelectorAll("table.mt tbody tr")].map((tr) => tr.dataset.metric);
    assert.deepEqual(rows, ["volume", "area", "height", "hpct", "offx", "offy"]);
    // 主數字與分析結果層一致（同一個 currentAnalysisResult）
    assert.match(head.textContent, /^\d+ 個焦點問題：嚴重 \d+、警示 \d+、資訊 \d+，依據 \d+ 項統計證據（其中嚴重 \d+）$/);
    const nProb = Number(head.textContent.match(/^(\d+)/)[1]);
    assert.equal(document.querySelectorAll(".problems li").length, nProb);
    assert.equal(document.querySelectorAll(".heat tbody tr").length, 6);
    assert.ok(document.querySelectorAll(".pareto li").length > 0);
    const full = head.textContent;

    // 熱圖點一格：範圍換成該群組並開到第 2 層
    const cell = document.querySelector(".heat tbody tr td.cell button");
    cell.click();
    await until(() => document.querySelector("#h-later"), "第 2 層");
    assert.equal(document.querySelector("#h-later").textContent, "2 項目");
    assert.notEqual(document.querySelector(".scope select").value, "ALL", "熱圖點的群組成為範圍");
    btn("1 大方向").click();
    const narrowed = await until(() => { const h = document.querySelector("[data-testid=headline]"); return h && h.textContent !== full ? h.textContent : null; }, "範圍縮小後主數字改變");
    assert.match(document.querySelector(".scope .now").textContent, /目前範圍：(?!全部元件群組)/);
    assert.notEqual(narrowed, full);
  } finally {
    window.close();
  }
});

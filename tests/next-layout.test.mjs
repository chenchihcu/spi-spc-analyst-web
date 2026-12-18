// 新版面預覽（src/next，React＋TypeScript）：建置後在 jsdom 操作一遍，確認
// 分析順序、必填欄位擋住開始分析、第 1 層 6 項總表、第 2 層單一項目，以及主數字與分析結果層、統計核心一致。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import * as core from "../src/core/core.mjs";
import { buildOverview } from "../src/app/overview.mts";
import { checkTrace, EMPTY_TRACE } from "../src/app/trace.mts";
import { buildItem, CHART_KINDS } from "../src/app/item.mts";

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

const sampleState = () => ({ ...core.S, rows: core.sampleData(), metrics: ["volume", "height", "area", "offx", "offy"], metric: "volume", chart: "xbars", pad: null, group: "ALL", comp: null, board: null, specs: JSON.parse(JSON.stringify(core.DEF_SPECS)), specsG: null, stencil: 120, heightUnit: "um", step: { on: false, zones: [] }, aperture: { groups: {} }, wipe: 5 });
// 與畫面相同的數字格式（zh-Hant，小數 2 位）
const fmt2 = (v) => v.toLocaleString("zh-Hant", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

test("overview：6 項總表與群組 Cpk 直接取 analyze()", () => {
  const st = sampleState();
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

test("item：第 2 層的管制圖、判異點、能力、分佈與群組直接取 analyze()", () => {
  const base = sampleState();
  for (const scope of [{ group: "ALL" }, { group: "U2 BGA" }]) {
    for (const metric of ["volume", "hpct", "offx"]) {
      for (const { key: chart } of CHART_KINDS) {
        const st = { ...base, ...scope, metric, chart };
        const A = core.analyze(st);
        const it = buildItem(A, st, chart);
        const tag = `${scope.group} ${metric} ${chart}`;
        assert.equal(it.metric, metric);
        assert.equal(it.main.pts.length, A.series.length, tag + " 點數＝所選管制圖的點數");
        assert.deepEqual(it.main.pts.flatMap((p, i) => (p.flagged ? [i] : [])), [...A.nel.flag].sort((a, b) => a - b), tag + " 判異點＝nel.flag");
        const hit = A.nel.rules.filter((r) => !r.na && r.idx.length);
        assert.deepEqual(it.rules.map((r) => r.id), hit.map((r) => r.id), tag + " 觸發的規則");
        for (const r of it.rules) assert.deepEqual(r.boards, [...new Set(hit.find((h) => h.id === r.id).idx.map((i) => A.series[i].lab))]);
        assert.equal(it.rejected, A.chartRejected);
        assert.equal(it.reason, A.chartReason);
        assert.equal(it.stable, A.stable);
        assert.equal(it.cap.cpk, A.cap.cpk, tag + " Cpk");
        assert.equal(it.cap.ppk, A.cap.ppk, tag + " Ppk");
        assert.equal(it.cap.ppmObs, A.cap.ppmObs, tag + " 實際 PPM");
        assert.equal(it.dist.adP, A.ad.p, tag + " AD p");
        assert.equal(it.dist.n, A.N);
        assert.equal(it.dist.bins.reduce((s, b) => s + b.count, 0), A.N, tag + " 直方圖每筆都算到");
        assert.deepEqual(it.groups.map((g) => g.mean), A.groups.map((g) => g.mean));
        assert.ok(Object.is(it.eta2, A.eta2) || it.eta2 === A.eta2);
      }
    }
  }
  const st = { ...base, metric: "volume", chart: "imr", pad: "U1-3" };
  const A = core.analyze(st);
  const it = buildItem(A, st, "imr");
  assert.equal(it.pad, "U1-3", "I-MR 用指定的焊墊");
  assert.deepEqual(it.main.pts.map((p) => p.v), A.imr.pts.map((p) => p.v));
  assert.deepEqual(it.second.pts.map((p) => p.v), A.imr.mr.map((p) => p.v));
});

test("預覽頁：載入 → 填製程資料 → 1 大方向 → 2 項目，範圍、項目、管制圖切換後數字跟著變", async () => {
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

    // 熱圖點一格（第一列＝體積）：範圍換成該群組、項目換成體積，開到第 2 層
    const cell = document.querySelector(".heat tbody tr td.cell button");
    cell.click();
    await until(() => document.querySelector("#h-l2"), "第 2 層");
    const g = document.querySelector(".scope select").value;
    assert.notEqual(g, "ALL", "熱圖點的群組成為範圍");
    assert.equal(document.querySelector(".tab.on").textContent, "體積");
    const st = { ...sampleState(), group: g };
    const A = core.analyze(st);
    assert.ok(document.querySelector("[data-testid=cap-cpk]").textContent.startsWith(fmt2(A.cap.cpk)), "第 2 層 Cpk＝analyze()");
    const main = document.querySelector("[data-testid=ctl-main]");
    assert.equal(Number(main.dataset.points), A.series.length);
    assert.equal(Number(main.dataset.flagged), A.nel.flag.size, "判異點數＝analyze()");
    assert.ok(document.querySelector("[data-testid=ctl-second]"), "X̄-S 有 S 圖");

    // 換管制圖：EWMA 只用規則 1
    const sel = document.querySelector(".charts select");
    sel.value = "ewma";
    sel.dispatchEvent(new window.Event("change", { bubbles: true }));
    await until(() => /EWMA/.test(document.querySelector(".l2 .card h2").textContent), "換成 EWMA");
    const Ae = core.analyze({ ...st, chart: "ewma" });
    assert.equal(Number(document.querySelector("[data-testid=ctl-main]").dataset.flagged), Ae.nel.flag.size);
    assert.match(document.body.textContent, /本圖適用 1 條/);
    assert.equal(document.querySelector("[data-testid=ctl-second]"), null, "EWMA 沒有第二張圖");

    // 換項目分頁
    [...document.querySelectorAll(".tab")].find((b) => b.textContent === "X 偏移").click();
    await until(() => /X 偏移/.test(document.querySelector(".l2 .card h2").textContent), "換成 X 偏移");
    const Ax = core.analyze({ ...st, metric: "offx" });
    assert.ok(document.querySelector("[data-testid=cap-cpk]").textContent.startsWith(fmt2(Ax.cap.cpk)));
    btn("1 大方向").click();
    const narrowed = await until(() => { const h = document.querySelector("[data-testid=headline]"); return h && h.textContent !== full ? h.textContent : null; }, "範圍縮小後主數字改變");
    assert.match(document.querySelector(".scope .now").textContent, /目前範圍：(?!全部元件群組)/);
    assert.notEqual(narrowed, full);
  } finally {
    window.close();
  }
});

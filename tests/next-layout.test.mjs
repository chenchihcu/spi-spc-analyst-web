// 新版面預覽（src/next，React＋TypeScript）：建置後在 jsdom 操作一遍，確認
// 分析順序、必填欄位擋住開始分析、第 1 層 6 項總表、第 2 層單一項目、第 3 層細節、第 4 層相互關係，以及主數字與分析結果層、統計核心一致。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import * as core from "../src/core/core.mjs";
import { buildOverview } from "../src/app/overview.mts";
import { checkTrace, EMPTY_TRACE, TRACE_FIELDS, traceLine, withQty } from "../src/app/trace.mts";
import { buildItem, CHART_KINDS } from "../src/app/item.mts";
import { buildDetail, RAW_LIMIT } from "../src/app/detail.mts";
import { buildRelations } from "../src/app/relations.mts";
import * as ext from "../lib/spi-stats-ext.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 8000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}

test("trace：必填沒填完不能開始；量測日期、時間選填；數量取量測資料的板數，不由人工填寫", () => {
  const c0 = checkTrace(EMPTY_TRACE, 25);
  assert.equal(c0.ready, false);
  assert.equal(c0.required, 5, "必填只剩料號、版次、面別、鋼板厚度、工單");
  assert.ok(!c0.missing.includes("量測日期") && !c0.missing.includes("量測時間"), "日期與時間選填");
  assert.ok(!c0.missing.some((m) => m.startsWith("數量")), "數量不是人工必填");
  const t = { part: "P", rev: "A", side: "TOP", stencil: "120", workOrder: "W1", lot: "", date: "", time: "", qty: "" };
  const c1 = checkTrace(t, 25);
  assert.equal(c1.ready, true, "批號、日期、時間都選填");
  assert.equal(c1.qtyNote, "數量 25 片，依量測資料的板數自動算出");
  assert.equal(checkTrace(t, 0).ready, false, "沒有資料不能開始");
  assert.equal(checkTrace(t, 0).qtyNote, null);
  assert.equal(withQty({ ...t, qty: "99" }, 25).qty, "25", "人工或舊紀錄的數量一律被板數取代");
  assert.equal(withQty(t, 0).qty, "", "沒有資料時留空");
  assert.ok(TRACE_FIELDS.find((f) => f.key === "qty").auto, "數量欄標為自動");
  assert.deepEqual(traceLine({ ...t, qty: "25" }), ["P", "A", "TOP", "工單 W1", "25 片"], "沒填日期時不列量測時間");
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

test("detail：第 3 層的逐板統計、位置圖、單一焊墊與原始資料直接取 analyze() 與量測列", () => {
  const base = sampleState();
  for (const scope of [{ group: "ALL" }, { group: "U2 BGA" }]) {
    for (const metric of ["volume", "offy"]) {
      const st = { ...base, ...scope, metric };
      const A = core.analyze(st);
      const tag = `${scope.group} ${metric}`;
      const d = buildDetail(A, st, null, null);
      assert.deepEqual(d.boards.map((b) => [b.board, b.n, b.mean, b.defects]), A.byBoard.map((b) => [b.board, b.n, b.mean, b.defects]), tag + " 逐板統計＝byBoard");
      assert.equal(d.map.level, "pad");
      assert.equal(d.map.points.length, new Set(A.rows.map((r) => r.pad)).size, tag + " 每個焊墊一個點");
      assert.deepEqual(new Set(d.map.points.filter((p) => p.bad).map((p) => p.key)), new Set(A.defRows.map((r) => r.pad)), tag + " 不良外框＝defRows");
      for (const p of d.map.points) assert.equal(p.badBoards, new Set(A.defRows.filter((r) => r.pad === p.key).map((r) => r.board)).size, tag + " 不良片數＝defRows 的板數");
      assert.equal(d.map.nBoards, A.boards.length, tag + " 各板平均時的總板數");
      const p0 = d.map.points[0];
      const vals = A.rows.filter((r) => r.pad === p0.key).map((r) => r[metric]);
      assert.ok(Math.abs(p0.v - vals.reduce((s, v) => s + v, 0) / vals.length) < 1e-9, tag + " 全部板＝各板平均");
      assert.equal(d.rawTotal, A.rows.length);
      assert.equal(d.raw.length, Math.min(RAW_LIMIT, A.rows.length));

      const b = A.boards[2];
      const key = A.rows.find((r) => r.board === b).pad;
      const d2 = buildDetail(A, st, b, key);
      const row = A.rows.find((r) => r.board === b && r.pad === key);
      assert.equal(d2.board, b);
      assert.equal(d2.pad.key, key);
      for (const v of d2.pad.values) assert.ok(Object.is(v.v, row[v.key]) || Math.abs(v.v - row[v.key]) < 1e-9, `${tag} ${key}@${b} ${v.key}`);
      assert.deepEqual(d2.pad.defects, core.clsOf(st)(row).map((c) => core.DEFECTS[c]));
      assert.equal(d2.pad.trend.length, A.rows.filter((r) => r.pad === key).length, tag + " 跨板走勢每片板一點");
      assert.equal(d2.rawTotal, d2.pad.trend.length, tag + " 原始資料＝該焊墊各板");
      assert.deepEqual(new Set(d2.map.points.filter((p) => p.bad).map((p) => p.key)), new Set(A.defRows.filter((r) => r.board === b).map((r) => r.pad)), tag + " 選板時只看該板不良");
    }
  }
});

test("relations：第 4 層的相關矩陣、變異分解、分層比較、多變異圖與交叉驗證直接取統計核心", () => {
  const base = sampleState();
  for (const scope of [{ group: "ALL" }, { group: "U2 BGA" }]) {
    for (const metric of ["volume", "offx"]) {
      const st = { ...base, ...scope, metric };
      const A = core.analyze(st);
      const tag = `${scope.group} ${metric}`;
      const r = buildRelations(A, st);
      const adv = core.advAnalyze(st, A);
      assert.deepEqual(r.corr.keys, adv.corr.ms, tag);
      assert.deepEqual(r.corr.m, adv.corr.m, tag + " 相關矩陣＝advAnalyze");
      assert.equal(r.corr.n, adv.corr.n);
      assert.deepEqual(r.variance, ext.calcVarianceComponents(A.rows, metric), tag + " 變異分解");
      assert.deepEqual(r.multiVari, ext.calcMultiVari(A.rows, metric, A.boards, 30), tag + " 多變異圖");
      assert.deepEqual(r.checks.map((c) => c.ev), A.xv.rows.map((c) => c.ev), tag + " 交叉驗證＝analyze().xv");
      const stroke = r.factors.find((f) => f.key === "stroke");
      if (adv.stroke) assert.equal(stroke.p, adv.stroke.p, tag + " 刮刀方向 p");
      else assert.ok(stroke.reason);
      assert.equal(r.factors.find((f) => f.key === "wipe").p, adv.wipe.p);
      const prof = ext.calcBoardProfileXY(A.rows, metric, { bins: 10 });
      assert.equal(r.factors.find((f) => f.key === "posX").p, prof.xAxis.p, tag + " 板面 X 方向 p");
      assert.equal(r.factors.find((f) => f.key === "posY").p, prof.yAxis.p);
    }
  }
});

test("預覽頁：載入 → 填製程資料 → 1 總覽 → 2 單項分析 → 3 板與焊墊細節 → 4 關聯分析，範圍、項目、管制圖、板、焊墊切換後數字跟著變", async () => {
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true });
  const { document, window } = dom.window;
  try {
    const btn = (txt) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
    await until(() => btn("載入範例資料"), "載入頁");
    const steps = [...document.querySelectorAll(".order .step")].map((b) => b.textContent.trim());
    assert.deepEqual(steps, ["載入資料", "1 總覽", "2 單項分析", "3 板與焊墊細節", "4 關聯分析", "3D 錫膏模擬", "比較與報告"]);
    assert.ok(btn("1 總覽").disabled, "還沒載入時不能進第 1 層");
    assert.ok(btn("3D 錫膏模擬").disabled, "還沒載入時不能進 3D 錫膏模擬");
    assert.equal(btn("1 總覽").title, "載入資料並開始分析後可用", "停用分頁說明原因");

    const { APP_VERSION } = await import("../lib/version.mjs");
    assert.equal(document.querySelector("#appVer").textContent, APP_VERSION, "新版面顯示版本號");
    assert.equal(document.querySelector("[data-testid=classic-link]"), null, "舊版畫面已移除，正式站不再有入口");
    assert.ok(!document.querySelector("a[href='/classic']"), "沒有任何連到 /classic 的連結");

    btn("載入範例資料").click();
    await until(() => document.querySelector(".readout"), "讀取結果");
    assert.match(document.querySelector(".readout").textContent, /25 片板/);
    assert.ok(btn("③ 開始分析").disabled, "必填沒填完");
    assert.match(document.body.textContent, /必填 1／5 已填/, "範例預先帶入鋼板厚度");
    const qtyIn = [...document.querySelectorAll(".field")].find((l) => l.querySelector("span").textContent.startsWith("數量")).querySelector("input");
    assert.ok(qtyIn.readOnly, "數量欄不能手動填");
    assert.equal(qtyIn.value, "25", "數量＝範例的板數");

    btn("填入範例值").click();
    await until(() => !btn("③ 開始分析").disabled, "開始分析可以按");
    assert.match(document.body.textContent, /數量 25 片，依量測資料的板數自動算出/);
    btn("③ 開始分析").click();

    const head = await until(() => document.querySelector("[data-testid=headline]"), "第 1 層");
    assert.match(document.querySelector(".trace").textContent, /範例料號.*A1.*TOP.*工單 W-0001.*2026-12-18 14:30.*25 片/);
    const rows = [...document.querySelectorAll("table.mt tbody tr")].map((tr) => tr.dataset.metric);
    assert.deepEqual(rows, ["volume", "area", "height", "hpct", "offx", "offy"]);
    // 主數字與分析結果層一致（同一個 currentAnalysisResult）
    assert.match(head.textContent, /^\d+ 個焦點問題：嚴重 \d+、警示 \d+、資訊 \d+，依據 \d+ 項統計證據（其中嚴重 \d+）$/);
    const nProb = Number(head.textContent.match(/^(\d+)/)[1]);
    assert.equal(document.querySelectorAll(".problems li").length, nProb);
    assert.equal(document.querySelectorAll(".heat tbody tr").length, 5, "高度與高度 % 數字相同，併成一列");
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

    // 管制圖點一個點：開到第 3 層並選那片板
    const pt = document.querySelectorAll("[data-testid=ctl-main] circle")[3];
    const ptBoard = pt.getAttribute("data-lab");
    pt.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await until(() => document.querySelector("#h-l3"), "第 3 層");
    assert.equal(document.querySelector("select[aria-label=選擇板]").value, ptBoard, "點的板成為所選的板");
    assert.equal(document.querySelector(".l3 .tab.on").textContent, "X 偏移", "項目沿用第 2 層");
    assert.ok(document.querySelector("[data-testid=boards] tr.sel"), "逐板統計標出所選的板");
    const map = document.querySelector("[data-testid=bmap]");
    const Ab = core.analyze({ ...st, metric: "offx" });
    assert.equal(Number(map.dataset.points), new Set(Ab.rows.map((r) => r.pad)).size);
    assert.equal(Number(map.dataset.bad), new Set(Ab.defRows.filter((r) => r.board === ptBoard).map((r) => r.pad)).size, "位置圖不良數＝該板 defRows");
    // 點位置圖上一個焊墊：右側顯示它在這片板的 6 項數值
    const spot = map.querySelector(".spot");
    const key = spot.getAttribute("data-key");
    spot.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await until(() => document.querySelector("[data-testid=pad] h2").textContent.includes(key), "單一焊墊");
    const row = Ab.rows.find((r) => r.board === ptBoard && r.pad === key);
    const shown = document.querySelector("[data-testid=pad] tr[data-metric=offx] td").textContent;
    assert.ok(shown.startsWith(row.offx.toLocaleString("zh-Hant", { minimumFractionDigits: 1, maximumFractionDigits: 1 })), "焊墊數值＝量測列");
    assert.match(document.querySelector("[data-testid=raw-count]").textContent, /^25 筆$/, "原始資料改成該焊墊在各板");

    // 第 4 層：同一個範圍與量測項目
    btn("4 關聯分析").click();
    await until(() => document.querySelector("#h-l4"), "第 4 層");
    assert.equal(document.querySelector(".l4 .tab.on").textContent, "X 偏移");
    const Ar = core.analyze({ ...st, metric: "offx" });
    const adv = core.advAnalyze({ ...st, metric: "offx" }, Ar);
    assert.equal(document.querySelectorAll("[data-testid=corr] tbody tr").length, adv.corr.ms.length, "相關矩陣每個項目一列");
    assert.equal(document.querySelectorAll("[data-testid=factors] tbody tr").length, 4, "刮刀、擦拭、X、Y 四個因素");
    assert.equal(document.querySelectorAll("[data-testid=checks] li").length, Ar.xv.rows.length, "交叉驗證＝analyze().xv");
    const vc = ext.calcVarianceComponents(Ar.rows, "offx");
    if (!vc.insufficient) assert.equal(document.querySelectorAll("[data-testid=variance] li").length, vc.layers.length);
    btn("1 總覽").click();
    const narrowed = await until(() => { const h = document.querySelector("[data-testid=headline]"); return h && h.textContent !== full ? h.textContent : null; }, "範圍縮小後主數字改變");
    assert.match(document.querySelector(".scope .now").textContent, /目前範圍：(?!全部元件群組)/);
    assert.notEqual(narrowed, full);
  } finally {
    window.close();
  }
});

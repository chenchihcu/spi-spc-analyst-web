// 補審 #405、#407、#408、#412 找到的 11 點：計算與判定部分（畫面部分在 backreview-405-412-ui.test.mjs）。
import test from "node:test";
import assert from "node:assert/strict";
import * as core from "../src/core/core.mjs";
import * as ext from "../lib/spi-stats-ext.mjs";
import * as sf from "../lib/special-fns.mjs";
import * as route from "../src/next/route.mts";
import * as recordApi from "../src/infra/record-api.mjs";
import { calcMoranAndLISA } from "../src/core/process-signs.mjs";
import { buildSpatialPoints } from "../src/core/spatial.mjs";
import { anova1, runGroupStats } from "../src/core/runs-compare.mjs";
import { buildConclusion } from "../src/app/conclusion.mts";
import { loadEngine } from "./_engine-bundle.mjs";

const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
const enc = new TextEncoder();
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ""} ${a} ≠ ${b}`);
const row = (o) => ({ board: "B1", pad: "P1", comp: "U1", group: "G", volume: 100, height: 120, area: 100, offx: 0, offy: 0, x: 1, y: 1, ...o });

/* ---------- 1 GR&R ---------- */
const grrRows = (vals, ops, reps, noise = () => 0) => vals.flatMap((v, i) => ops.flatMap((op, j) => Array.from({ length: reps }, (_, k) => ({ part: "P" + i, op, trial: String(k), volume: v + noise(i, j, k) }))));
test("1 GR&R：重複量測完全相同的小數值，和整數一樣判為退化", () => {
  for (const vals of [[96, 101, 88, 104, 99], [96.3, 101.7, 88.9, 104.2, 99.6], [0.1, 0.2, 0.3, 0.7, 0.9]]) for (const ops of [["A"], ["A", "B", "C"]]) {
    const r = core.grrAnalyze(grrRows(vals, ops, 3), "volume", 60);
    assert.equal(r.degenerate, true, `${vals} ${ops}`);
    assert.equal(r.grr, 0);
    assert.equal(r.ndc, 5, "ndc 以焊墊數為上限");
    assert.match(r.note, /重複量測變異為零/);
  }
  const same = core.grrAnalyze(grrRows([99.3, 99.3, 99.3], ["A", "B"], 3), "volume", 60);
  assert.equal(same.degenerate, true);
  assert.equal(same.ndc, 0);
  assert.match(same.note, /全部量測值相同/);
});
test("1 GR&R：真實的微小量測誤差不當成零", () => {
  const r = core.grrAnalyze(grrRows([96.3, 101.7, 88.9], ["A", "B"], 3, (i, j, k) => (k - 1) * 0.001), "volume", 60);
  assert.equal(r.degenerate, false);
  assert.ok(r.ev > 0);
});

/* ---------- 2 空間群聚 ---------- */
function panelRows(delta) {
  const rows = [];
  for (const b of ["P1", "P2"]) for (const f of ["1", "2"]) for (let i = 0; i < 16; i++) rows.push(row({ board: `${b}-${f}`, figure: f, pad: "U" + i, comp: "U" + i, x: (i % 4) + (f === "2" ? 50 : 0), y: Math.floor(i / 4), volume: 100 + (f === "2" ? delta : -delta) }));
  return rows;
}
test("2 空間群聚：不同子板的同名焊墊是不同位置，不平均成一點", () => {
  const R = buildSpatialPoints(panelRows(10), "volume");
  assert.equal(R.pts.length, 32, "2 個子板 × 16 個焊墊");
  assert.equal(new Set(R.pts.map((p) => p.pad)).size, 32, "名稱分得出子板");
  assert.ok(R.pts.some((p) => p.pad === "U3 · 子板 2" && p.x === 53));
  const m = calcMoranAndLISA(R.pts, 6);
  assert.ok(m.valid && m.moranI > 0.9, "兩個子板一高一低是明顯群聚，合併會互相抵銷");
  // 沒有子板：名稱與點數不變
  const plain = buildSpatialPoints(panelRows(10).filter((r) => r.figure === "1").map(({ figure, ...r }) => r), "volume");
  assert.deepEqual(plain.pts.map((p) => p.pad), Array.from({ length: 16 }, (_, i) => "U" + i));
});
test("2 空間群聚：關聯分析頁每一點的選取鍵指向自己的子板", async () => {
  const E = await loadEngine(), run = { ...E.sampleRuns()[0], id: 9201, rows: panelRows(10), metrics: ["volume"] };
  const l = E.computeDeepExt(run, FULL, { metric: "volume" }).lisa;
  assert.equal(l.valid, true);
  assert.equal(l.pts.length, 32);
  for (const p of l.pts) assert.equal(p.key, JSON.stringify([p.x >= 50 ? "2" : "1", "pad", p.pad.split(" · ")[0]]));
});

/* ---------- 3 自相關缺板 ---------- */
test("3 自相關：缺少該項目的板保留板序位置並計入缺板", async () => {
  const E = await loadEngine(), rows = [];
  const v = [98, 101, 97, 103, 99, 104, 96, 102, 100, 105, 95, 101];
  v.forEach((x, i) => { for (const p of [0, 1]) rows.push(row({ board: "B" + i, pad: "P" + p, volume: i === 5 ? null : x + p, area: 100 + i })); });
  const run = { ...E.sampleRuns()[0], id: 9202, rows, metrics: ["volume", "area"] };
  const want = ext.calcAcfPacf(v.map((x, i) => (i === 5 ? NaN : x + 0.5)));
  const got = E.computeControlExt(run, FULL, { metric: "volume" }).acf;
  assert.equal(got.missingN, 1);
  assert.equal(got.n, 11);
  got.acf.forEach((a, i) => near(a, want.acf[i], 1e-12, "lag " + (i + 1)));
  assert.equal(E.computeControlExt(run, FULL, { metric: "area" }).acf.missingN, 0);
  // AI 摘要與畫面同一口徑
  assert.match(E.aiPromptOf(run, FULL, "volume"), /"缺板":\s*1/);
});

test("3 自相關：選某個子板的元件時，別的子板不算缺板", async () => {
  const E = await loadEngine(), rows = [];
  for (let p = 1; p <= 8; p++) for (const f of ["1", "2"]) rows.push(row({ board: `P${p}-${f}`, figure: f, volume: 100 + ((p * 5) % 7) }));
  const run = { ...E.sampleRuns()[0], id: 9208, rows, metrics: ["volume"] };
  const a = E.computeControlExt(run, { ...FULL, comp: '["2","comp","U1"]' }, { metric: "volume" }).acf;
  assert.deepEqual([a.n, a.missingN], [8, 0]);
});

/* ---------- 4 目標空白 ---------- */
test("4 位置圖：目標空白時標明基準是整批平均，有設定時是目標", async () => {
  const E = await loadEngine(), base = E.sampleRuns()[0];
  const withT = (tgt, id) => ({ ...base, id, cfg: { ...base.cfg, specsG: null, specs: { ...base.cfg.specs, volume: { lsl: 70, usl: 130, tgt } } } });
  const a = E.computeDetail(withT(100, 9203), FULL, { metric: "volume", board: null, pad: null }).map;
  const b = E.computeDetail(withT(null, 9204), FULL, { metric: "volume", board: null, pad: null }).map;
  assert.equal(a.basis, "target");
  assert.equal(a.tgt, 100);
  assert.equal(b.basis, "mean");
  assert.notEqual(b.tgt, 100);
});

/* ---------- 5 日期 ---------- */
const DATE_CSV = (d, t = "08:05:00") => enc.encode(`Board,Component,Pad,Volume(%),Height(um),Date,Time\nB1,U1,1,100,120,${d},${t}\n`);
test("5 日期：英文月份讀得到，固定以台北時區解讀", async () => {
  const E = await loadEngine();
  for (const d of ["1-Dec-2026", "01-Dec-2026", "1-Dec-26", "01/DEC/2026", "1 Dec 2026", "Dec 1 2026", "December 1 2026", "2026-Dec-01"]) {
    const r = await E.runFromFile("a.csv", DATE_CSV(d), {});
    assert.equal(r.rows[0].ts && new Date(r.rows[0].ts).toISOString(), "2026-12-01T00:05:00.000Z", d);
  }
  const both = await E.runFromFile("a.csv", enc.encode("Board,Component,Pad,Volume(%),Height(um),Date\nB1,U1,1,100,120,1-Dec-2026 1:05 PM\n"), {});
  assert.equal(new Date(both.rows[0].ts).toISOString(), "2026-12-01T05:05:00.000Z", "日期與時刻同一欄");
});
test("5 日期：無效日期照樣拒絕；讀不懂的寫法另外說明格式不支援", async () => {
  const E = await loadEngine();
  for (const d of ["2026-02-30", "30-Feb-2026", "31-Apr-2026"]) {
    const r = await E.runFromFile("a.csv", DATE_CSV(d), {});
    assert.equal(r.rows[0].ts, undefined, d);
    const n = r.readNotes.join("\n");
    assert.match(n, /1 筆日期／時刻無效/, d);
    assert.doesNotMatch(n, /格式不支援/, d);
  }
  assert.equal((await E.runFromFile("a.csv", DATE_CSV("2026-12-01", "25:00"), {})).rows[0].ts, undefined);
  for (const d of ["1-Déc-2026", "1-Foo-2026", "第3天"]) {
    const r = await E.runFromFile("a.csv", DATE_CSV(d), {});
    assert.equal(r.rows[0].ts, undefined, d);
    const n = r.readNotes.join("\n");
    assert.match(n, /1 筆日期／時刻的格式不支援/, d);
    assert.doesNotMatch(n, /日期／時刻無效/, d);
  }
});

/* ---------- 6 橋接 ---------- */
test("6 橋接：只有間距過近的焊墊也列入問題與風險清單，並寫出是間距", async () => {
  const E = await loadEngine(), rows = [];
  for (let b = 0; b < 4; b++) for (let p = 0; p < 6; p++) rows.push(row({ board: "B" + b, pad: "P" + p, x: p, y: b, bridgemargin: p === 5 ? null : 60, bridgegap: p === 0 || p === 5 ? 30 : 100 }));
  const st = { ...core.S, rows, specs: JSON.parse(JSON.stringify(core.DEF_SPECS)), group: "ALL", comp: null };
  const hit = core.detectIssues(st).find((x) => x.sig && x.sig.k === "bridgemargin");
  assert.ok(hit, "問題清單要有橋接");
  assert.match(hit.title, /8 處/);
  assert.match(hit.title, /間距 < 40/);
  assert.match(hit.pads, /30\.0 ?µm/);
  assert.doesNotMatch(JSON.stringify(hit.facts) + hit.pads + hit.observed, /NaN|Infinity|—%/);
  const m = E.computeDeepExt({ ...E.sampleRuns()[0], id: 9205, rows, metrics: ["volume"] }, FULL, { metric: "volume" }).morph;
  assert.equal(m.bad.length, 8);
  assert.ok(m.bad.every((r) => r.gap === 30));
  assert.equal(m.minGap, 30);
  assert.equal(m.thr.gap, 40);
  // 只有間距欄位的檔案也要有形貌卡
  const only = E.computeDeepExt({ ...E.sampleRuns()[0], id: 9206, rows: rows.map(({ bridgemargin, ...r }) => r), metrics: ["volume"] }, FULL, { metric: "volume" }).morph;
  assert.equal(only.has, true);
  assert.equal(only.bad.length, 8);
});

/* ---------- 7 零變異 ---------- */
const rep = (v, n) => Array.from({ length: n }, () => v);
test("7 零變異：小數常數和整數常數得到相同結論", () => {
  for (const [a, b] of [[100, 101], [100.1, 101.1], [0.1, 0.3]]) {
    const w = core.welch(rep(a, 7), rep(b, 9));
    assert.equal(w.p, 0, `${a} vs ${b}`);
    assert.equal(w.d, -Infinity);
    assert.equal(w.note, "組內零變異");
    const f = anova1([rep(a, 7), rep(b, 9), rep(a, 3)]);
    assert.equal(f.F, Infinity);
    assert.equal(f.p, 0);
  }
  for (const v of [100, 100.1, 0.1]) {
    const w = core.welch(rep(v, 7), rep(v, 10));
    assert.equal(w.p, 1, String(v));
    assert.equal(w.t, 0);
    assert.equal(w.d, 0);
    const f = anova1([rep(v, 7), rep(v, 10), rep(v, 3)]);
    assert.equal(f.F, 0, String(v));
    assert.equal(f.p, 1);
  }
});
test("7 零變異：整批都是同一個小數時，能力、管制圖與回合比較和整數常數一樣不下結論", async () => {
  const E = await loadEngine(), base = E.sampleRuns()[0];
  const flat = (v, id, nb) => ({ ...base, id, rows: base.rows.filter((r) => +r.board.slice(1) <= nb).map((r) => ({ ...r, volume: v, height: 120, area: v, offx: 0, offy: 0 })) });
  for (const v of [98, 98.7]) {
    const m = E.computeItem(flat(v, 9300 + v, 25), FULL, { metric: "volume", chart: "xbars", pad: null }).main;
    assert.equal(m.pts.filter((p) => p.flagged).length, 0, v + "：沒有判異點");
    assert.equal(m.cl, v);
    const o = E.computeView(flat(v, 9300 + v, 25), FULL).overview;
    assert.ok(!Number.isFinite(o.metrics.find((x) => x.key === "volume").cpk), v + "：Cpk 無法計算");
    const c = E.computeCompare(flat(v, 9400 + v, 25), flat(v, 9500 + v, 13), "volume");
    assert.ok(c.lines.every((l) => l.better.length === 0 && l.worse.length === 0), v + "：沒有變好或變差");
  }
});
test("7 零變異：板面剖面與開孔方向", () => {
  const prof = (v) => ext.calcBoardProfileXY(Array.from({ length: 60 }, (_, i) => row({ board: "B" + (i % 3), pad: "P" + i, x: i * 1.7, y: (i % 7) * 3.1, volume: v })), "volume", { bins: 5 }).xAxis;
  for (const v of [100, 100.1, 99.7]) { const x = prof(v); assert.equal(x.p, 1, "全部相同沒有斜率 " + v); assert.equal(x.r2, 0); }
  const ori = (a, b) => ext.calcApertureOrientation(Array.from({ length: 20 }, (_, i) => row({ pad: "P" + i, apL: i % 2 ? 1 : 0.3, apW: i % 2 ? 0.3 : 1, volume: i % 2 ? a : b })), "volume", "X", { stencilUm: 120 });
  for (const v of [100, 100.1, 99.7]) { const o = ori(v, v); assert.equal(o.p, 1, String(v)); assert.equal(o.cohenD, 0); }
  for (const [a, b] of [[101, 100], [101.1, 100.1]]) { const o = ori(a, b); assert.equal(o.p, 0); assert.equal(o.cohenD, Infinity, "完全分離不寫成效應量 0"); }
});

/* ---------- 8 信賴區間 ---------- */
// t 分布 97.5% 分位數（統計表）
const T975 = [[1, 12.7062], [2, 4.30265], [4, 2.77645], [11, 2.20099], [30, 2.04227], [100, 1.98397]];
test("8 信賴區間：t 臨界值與統計表相符", () => {
  for (const [df, t] of T975) near(sf.tCrit95(df), t, 5e-5, "df " + df);
  near(sf.tCrit95(1e6), 1.959966, 1e-5);
  assert.ok(Number.isNaN(sf.tCrit95(0)));
});
test("8 信賴區間：剖面、開孔方向與刮刀平均用 t 臨界值", async () => {
  // 每段 3 筆 99、100、101：平均 100、標準差 1，半寬 = 4.30265／√3 = 2.48414
  const rows = Array.from({ length: 12 }, (_, i) => row({ pad: "P" + i, x: i * 10, y: i * 5, volume: 99 + (i % 3) }));
  const bin = ext.calcBoardProfileXY(rows, "volume", { bins: 4 }).xAxis.bins[1];
  assert.equal(bin.n, 3);
  near(bin.ciHi - bin.mean, 2.48414, 1e-4);
  const o = ext.calcApertureOrientation(Array.from({ length: 6 }, (_, i) => row({ pad: "P" + i, apL: i < 3 ? 1 : 0.3, apW: i < 3 ? 0.3 : 1, volume: 99 + (i % 3) })), "volume", "X", { stencilUm: 120 });
  near(o.parallel.ciHalf, 2.48414, 1e-4);
  const E = await loadEngine(), means = [99, 90, 100, 91, 101, 92], R = [];
  means.forEach((v, i) => { for (const p of [0, 1]) R.push(row({ board: "B" + i, pad: "P" + p, x: p, volume: v })); });
  const s = E.computeDeepExt({ ...E.sampleRuns()[0], id: 9207, rows: R, metrics: ["volume"] }, FULL, { metric: "volume" }).stroke;
  near(s.ea, 2.48414, 1e-4);
  near(s.eb, 2.48414, 1e-4);
});

/* ---------- 9 上一頁／下一頁 ---------- */
test("9 路由：範圍、元件與項目不在這批資料時退回有效值", () => {
  const rows = [row({ comp: "U1" }), row({ comp: "U2", figure: "2" })];
  const facts = { groups: ["G"], boards: ["B1", "B2", "B3"], metrics: ["volume", "height", "hpct"] };
  const fit = (o) => route.fitRoute({ layer: "l2", metric: "volume", group: "ALL", comp: null, from: 1, to: 0, ...o }, facts, rows);
  assert.deepEqual(fit({ group: "別批的群組", comp: '["","comp","U1"]' }), { metric: "volume", scope: { group: "ALL", comp: null, from: 1, to: 0 } });
  assert.equal(fit({ comp: '["","comp","U9"]' }).scope.comp, null);
  assert.equal(fit({ comp: "壞掉" }).scope.comp, null);
  assert.equal(fit({ group: "G", comp: '["2","comp","U2"]' }).scope.comp, '["2","comp","U2"]');
  assert.deepEqual(fit({ from: 9, to: 12 }).scope, { group: "ALL", comp: null, from: 3, to: 3 });
  assert.deepEqual(fit({ from: 2, to: 3 }).scope, { group: "ALL", comp: null, from: 2, to: 3 });
  assert.equal(fit({ metric: "area" }).metric, "volume", "這批沒有面積");
  assert.equal(fit({ metric: "hpct" }).metric, "hpct");
});
test("9 結論：範圍內沒有量測資料時不說沒有規格界限", () => {
  assert.deepEqual(buildConclusion({ N: 0, defRows: [], pareto: {} }, [], []), ["這個範圍內沒有量測資料。"]);
  assert.deepEqual(buildConclusion({ N: 5, defRows: [], pareto: {} }, [], []), ["沒有規格界限，無法判定不良。"]);
});

/* ---------- 10 登入失效 ---------- */
test("10 AI 請求：登入過期（401）要通知畫面，其他狀態不通知", async () => {
  const old = globalThis.window, oldFetch = globalThis.fetch, win = new EventTarget();
  let heard = 0;
  win.addEventListener(recordApi.AUTH_EXPIRED_EVENT, () => heard++);
  globalThis.window = win;
  try {
    for (const [status, want] of [[401, 1], [200, 1], [403, 1], [502, 1], [401, 2]]) {
      globalThis.fetch = async (url, init) => { assert.equal(url, "/api/analyze"); assert.equal(init.method, "PUT"); return new Response("{}", { status }); };
      assert.equal((await recordApi.authFetch("/api/analyze", { method: "PUT" })).status, status);
      assert.equal(heard, want, String(status));
    }
  } finally { globalThis.fetch = oldFetch; if (old === undefined) delete globalThis.window; else globalThis.window = old; }
});

/* ---------- 11 補測試 ---------- */
test("11 Welch：小樣本自由度與手算相符", () => {
  // a=[1,2,3]：平均 2、變異 1；b=[2,4,6,8]：平均 5、變異 20/3。
  // va=1/3、vb=5/3 → t=−3/√2；df=(2)²÷((1/3)²/2+(5/3)²/3)=4÷(1/18+25/27)=216/53
  const w = core.welch([1, 2, 3], [2, 4, 6, 8]);
  near(w.t, -3 / Math.SQRT2, 1e-12);
  near(w.df, 216 / 53, 1e-12);
});
test("11 Laney σz：下限為 1，不收窄界限", () => {
  assert.equal(sf.laneySigmaZ([0, 0.01, 0, 0.01, 0.02]), 1);
  near(sf.laneySigmaZ([0, 3, 0, 3]), 3 / 1.128, 1e-12);
});
test("11 GR&R：每格只量一次時回報需要重複量測", () => {
  const r = core.grrAnalyze(grrRows([1, 2, 3], ["A", "B"], 1), "volume", 60);
  assert.match(r.err, /至少重複量測 2 次/);
});
test("11 回合比較：沒有可判定的焊墊時不良率是 NaN，不是 0", () => {
  const st = { ...core.S, rows: [{ board: "B1", pad: "P1", comp: "U1", group: "G", volume: null, coverage: 90 }], specs: JSON.parse(JSON.stringify(core.DEF_SPECS)) };
  assert.ok(Number.isNaN(runGroupStats(st, "volume").G.rate));
});

// 稽核批次8-B：N14 OOC 混淆規格/管制、N15 DOE 單水準、N16 GRR 文案脫節、N17 回合比較 n 不一致
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { statsRows } from "../src/core/stats-table.mjs";
import { doeAnalyze } from "../src/core/doe.mjs";
import { grrAnalyze } from "../src/core/grr.mjs";
import { runGroupStats } from "../src/core/runs-compare.mjs";
const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("N14 統計異常點分開標示超規與偏離群組中心，不稱 OOC（管制外）", () => {
  const rows = [];
  // G1 分散大：140 超規（>130）但 robust z≈2.7，未達 |z|>3
  for (let i = 0; i < 20; i++) rows.push({ board: "B1", comp: "R" + i, pad: "P" + i, group: "G1", volume: [80, 90, 100, 110, 120][i % 5] });
  rows.push({ board: "B1", comp: "RX", pad: "PX", group: "G1", volume: 140 });
  // G2 分散小：105 在規格內但 robust z≈3.4
  for (let i = 0; i < 20; i++) rows.push({ board: "B1", comp: "C" + i, pad: "Q" + i, group: "G2", volume: [99, 100, 101][i % 3] });
  rows.push({ board: "B1", comp: "CX", pad: "QX", group: "G2", volume: 105 });
  const st = { rows, heightUnit: "um", specs: { volume: { lsl: 70, usl: 130, tgt: 100 } } };
  const out = statsRows(st, rows).filter((r) => r.metric === "volume");
  assert.ok(out.length >= 2, JSON.stringify(out));
  assert.ok(out.every((r) => !/OOC/.test(r.rule)), "不得把超規/偏離中心稱管制外 OOC：" + JSON.stringify(out.map((r) => r.rule)));
  const specOnly = out.find((r) => r.pad === "PX");
  assert.ok(specOnly && /超出規格/.test(specOnly.rule) && !/\|z\|/.test(specOnly.rule), "僅超規應只標超規：" + (specOnly && specOnly.rule));
  const zOnly = out.find((r) => r.pad === "QX");
  assert.ok(zOnly && /\|z\|>3/.test(zOnly.rule) && !/超出規格/.test(zOnly.rule), "僅偏離中心應只標 |z|>3：" + (zOnly && zOnly.rule));
  // 畫面空狀態文案不得只提管制界限（清單含超規與偏離中心）
  const deep = src("src/next/deep.tsx");
  assert.doesNotMatch(deep, /沒有超出管制界限、偏移、漂移或 \|z\| ≥ 4 的點/);
  assert.doesNotMatch(deep, /OOC \(超出規格或/);
});

test("N15 DOE 單水準因子不估計主效應並揭露；全單水準不給建議窗口", () => {
  const mk = (board, pressure, speed, vol) => ({ board, pressure, speed, volume: vol, height: 120, area: 100, group: "G", pad: board + "P1" });
  const rows = [];
  [["B1", 5, 90], ["B2", 5, 92], ["B3", 8, 110], ["B4", 8, 112]].forEach(([b, p, v]) => {
    for (let i = 0; i < 5; i++) rows.push(mk(b, p, 50, v + i * 0.1));
  });
  const st = { rows, heightUnit: "um", stencil: 120, step: { on: false, zones: [] }, specs: { volume: { lsl: 70, usl: 130, tgt: 100 } } };
  const D = doeAnalyze(st, "vol");
  assert.ok(D, "有一個因子變化時仍應分析");
  assert.deepEqual(D.eff.map((e) => e.k), ["pressure"], "單水準 speed 不得進主效應（effect=0/p=NaN 冒充不顯著）");
  assert.ok(Array.isArray(D.singleLevel) && D.singleLevel.some((x) => x.k === "speed" && x.value === 50),
    "單水準因子須揭露：" + JSON.stringify(D.singleLevel));
  // 全部因子單一水準：無效應可估，不得回傳可呈現建議窗口的結果
  const rows2 = rows.map((r) => ({ ...r, pressure: 5 }));
  const D2 = doeAnalyze({ ...st, rows: rows2 }, "vol");
  assert.ok(!D2 || D2.noVariation, "全單水準須標 noVariation 或回 null：" + JSON.stringify(D2 && { eff: D2.eff, combos: D2.combos && D2.combos.length }));
  if (D2) assert.equal(D2.eff.length, 0);
  // 畫面須呈現單水準揭露與全單水準狀態，不得只說沒有參數欄位
  const imp = src("src/next/improve.tsx"), eng = src("src/next/engine-calc.mjs");
  assert.match(eng, /singleLevel/);
  assert.match(imp, /singleLevel|單一水準/);
  assert.match(imp, /noVariation|無法估計.*效應|只有單一水準/);
});

test("N16 GRR 退化/NaN 不給不可接受與誤差過大文案，ndc 上限示意不稱足以區分", () => {
  // 全部量測相同：pctTV=NaN、degenerate
  const gr = [];
  for (const part of ["P1", "P2", "P3"]) for (let t = 1; t <= 3; t++) gr.push({ part, op: "A", trial: t, volume: 100 });
  const G = grrAnalyze(gr, "volume", 60);
  assert.ok(G.degenerate && Number.isNaN(G.pctTV), JSON.stringify(G));
  // 重複完全相同但焊墊間不同：ndc 為上限示意（=焊墊數）
  const gr2 = [];
  for (const [part, v] of [["P1", 90], ["P2", 100], ["P3", 110], ["P4", 120], ["P5", 130], ["P6", 140]])
    for (let t = 1; t <= 3; t++) gr2.push({ part, op: "A", trial: t, volume: v });
  const G2 = grrAnalyze(gr2, "volume", 60);
  assert.ok(G2.degenerate && G2.ndc === 6, JSON.stringify(G2));
  const imp = src("src/next/improve.tsx");
  // verdict/cls 與推論須先擋非有限值/退化，不得落入「不可接受/量測誤差過大」
  assert.match(imp, /Number\.isFinite\(pctTV\)|isFinite\(v\)|degenerate/, "GRR 文案須處理 NaN/退化");
  assert.doesNotMatch(imp, /const verdict = \(v: number\) => \(v < 10 \? "可接受" : v < 30 \? "視用途條件接受" : "不可接受"\)/,
    "NaN 不得落入不可接受");
  assert.doesNotMatch(imp, /const worst = Math\.max\(pctTV/, "worst 含 NaN 會讓推論落入誤差過大");
  assert.match(imp, /上限示意|degenerate \?/, "ndc 退化上限示意文案須與 KPI 一致");
  // err 文案不得宣稱資料需平衡（實際以截斷平衡）
  const bad = grrAnalyze([{ part: "P1", op: "A", trial: 1, volume: 100 }], "volume", 60);
  assert.ok(bad.err && !/資料需平衡/.test(bad.err), bad.err);
});

test("N17 回合比較 n/nb 與實際納入統計的有限值一致，NaN 不毒化", () => {
  const rows = [];
  // B1、B2 有 volume；B3 只有 volume 缺值/NaN 列（不得計入 nb 與分母）
  for (const b of ["B1", "B2"]) for (let i = 0; i < 10; i++)
    rows.push({ board: b, pad: "P" + i, group: "G", volume: 100 + (i % 3), height: 120, area: 100 });
  for (let i = 0; i < 10; i++) rows.push({ board: "B3", pad: "P" + i, group: "G", volume: i % 2 ? NaN : null, height: null, area: null });
  const st = { rows, heightUnit: "um", stencil: 120, step: { on: false, zones: [] }, specs: { volume: { lsl: 70, usl: 130, tgt: 100 }, height: { lsl: 60, usl: 180 }, area: { lsl: 50, usl: 150 } }, specsG: null, specSrc: "custom" };
  const out = runGroupStats(st, "volume");
  const g = out.G;
  assert.ok(Number.isFinite(g.mu) && Number.isFinite(g.te) && Number.isFinite(g.ppk), "NaN 不得毒化 mu/te/ppk：" + JSON.stringify(g));
  assert.equal(g.nb, 2, "nb 應為有有限 volume 的板數，不是全部板數");
  assert.equal(g.n, 20, "n 應為納入 volume 統計的有限值筆數");
  assert.equal(g.bm.length, 2, "bm 板數與 nb 一致");
  assert.equal(g.br.length, 2, "br 只計有可判定列的板，不得含全缺值板稀釋不良率檢定");
  assert.equal(g.rate, g.d / 20, "不良率分母與可判定筆數一致");
});

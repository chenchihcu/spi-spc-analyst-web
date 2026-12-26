// 稽核批次3 10 項回歸（A3 A5 A8 A9 D4 D5 F09 F01 B2 B5）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildCaCpChartCfg } from "../src/render/capability.mjs";
import { classify, diagRowClass, DEFECTS } from "../src/core/core.mjs";
import { calcNonNormalCapability, fitIsoPercentile } from "../src/core/nonnormal.mjs";
const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
globalThis.document = { documentElement: {} };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => "" });
const colors = { ok: "#0a0", warn: "#fa0", acc: "#00f", ng: "#f00", s2: "#888", grid: "#ccc", muted: "#666" };

test("A3 Ca×Pp 門檻線有圖例標籤、夾限點有超限標記", () => {
  const cfg = buildCaCpChartCfg({ softYMax: 3.5, pts: [{ key: "G", n: 100, ca: 200, cp: 2, cpk: 0.5, zone: "both" }] }, colors);
  assert.notEqual(cfg.options.plugins.legend.display, false, "圖例須顯示門檻線標籤");
  const labels = cfg.data.datasets.map((d) => d.label).join(" ");
  for (const s of ["Ppk = 1.33", "Pp = 1.33", "Ca = −25%", "Ca = +25%"]) assert.ok(labels.includes(s), s);
  const pt = cfg.data.datasets[0].data[0];
  assert.equal(pt.clamped, true, "夾限點 meta 標記");
  assert.equal(cfg.data.datasets[0].pointStyle[0], "triangle");
  const tip = cfg.options.plugins.tooltip.callbacks.label({ raw: pt });
  assert.match(tip, /超限/);
});

test("A5 形狀冗餘、超色盤線型/直接標名、圖例不寫死顏色名", () => {
  const charts = src("src/next/charts.tsx"), improve = src("src/next/improve.tsx");
  assert.match(charts, /data-shape/, "Scatter 狀態形狀冗餘");
  assert.match(charts, /strokeDasharray/, "Lines/Radar 線型區分");
  assert.match(charts, /className="plab"[^>]*>\{s\.label\}/, "Radar 直接標名");
  assert.doesNotMatch(improve, /\["藍", "橘", "青"\]/, "DOE 圖例不得寫死顏色名");
  assert.doesNotMatch(improve, /\["s1", "s2", "s3"\]\[k % 3\]/, "DOE 超 3 組不得重色");
});

test("A8 Lines/LineLimit 共用 yRange、DOE 傳共用範圍與誤差棒", () => {
  const charts = src("src/next/charts.tsx"), improve = src("src/next/improve.tsx"), doe = src("src/core/doe.mjs");
  assert.match(charts, /yRange\?: \[number, number\]/);
  assert.match(charts, /err\?:/, "誤差棒 prop");
  assert.match(improve, /yRange=\{doeYRange\}/);
  assert.match(doe, /se:/, "DOE 主效應提供 SE");
});

test("A9 Vectors 軸名/單位/放大倍率、Radar 50%、Parallel 基準說明", () => {
  const charts = src("src/next/charts.tsx");
  assert.match(charts, /X \(mm\)/); assert.match(charts, /Y \(mm\)/);
  assert.match(charts, /偏移 ×/);
  assert.match(charts, />50%</);
  assert.match(charts, /100%＝基準|100% = 基準/);
});

test("D4/D5 缺值專屬色與圖例、連續/密度數值端點", () => {
  const v = src("src/render/sim3d-view.mjs");
  assert.doesNotMatch(v, /if \(!v\) return C\.paste/);
  assert.match(v, /無量測值/);
  assert.match(v, /飽和/);
  assert.match(v, /密度 0|0→1|0–1/);
});

test("F09 verdict null 中性 tone＋無法判定", () => {
  const o = src("src/next/overview-page.tsx");
  assert.match(o, /無法判定/);
  assert.match(o, /"na"/, "null 用中性 tone");
  assert.doesNotMatch(o, /: "ok"\}>\s*\{verdict \? verdict\.label : "—"\}/);
});

test("F01 共用 modal 焦點管理套用 7 處", () => {
  const hook = src("src/next/modal-focus.ts");
  assert.match(hook, /useModalFocus/);
  for (const f of ["column-map.tsx", "error-boundary.tsx", "records-manage.tsx", "records.tsx", "settings.tsx", "stencil.tsx"])
    assert.match(src("src/next/" + f), /useModalFocus/, f);
  assert.match(hook, /Escape/); assert.match(hook, /Tab/);
});

test("B2 面積 < LSL 分類報 LOWA，與能力雙邊一致（不放寬）", () => {
  const sp = { volume: { lsl: 70, usl: 130 }, area: { lsl: 70, usl: 130 }, height: { lsl: 90, usl: 150 } };
  const row = { volume: 100, area: 50, height: 120, group: "G" };
  assert.ok(classify(row, sp, null).includes("LOWA"), JSON.stringify(classify(row, sp, null)));
  assert.ok(DEFECTS.LOWA, "DEFECTS 有 LOWA 說明");
  assert.ok(classify({ ...row, area: 140 }, sp, null).includes("BRG"), "USL 仍 BRG");
  assert.deepEqual(classify({ ...row, area: 100 }, sp, null), []);
  const st = { specs: { ...sp, offx: { lsl: -75, usl: 75 }, offy: { lsl: -75, usl: 75 } }, specsG: null, heightUnit: "um", step: { on: false }, specSrc: "sample" };
  assert.ok(diagRowClass(row, st).codes.includes("LOWA"), "diag 一致");
});

test("B5 非常態退化/LSL≥USL invalid＋reason", () => {
  const flat = Array(50).fill(100);
  const r1 = fitIsoPercentile(flat, 70, 130);
  assert.equal(r1.valid, false); assert.ok(r1.reason);
  const r2 = calcNonNormalCapability(Array.from({ length: 50 }, (_, i) => 90 + i), 130, 70, "iso");
  assert.equal(r2.valid, false); assert.match(r2.reason, /LSL|規格/);
  const r3 = calcNonNormalCapability(flat, 70, 130, "auto");
  assert.equal(r3.valid, false); assert.ok(r3.reason);
  const ok = calcNonNormalCapability(Array.from({ length: 100 }, (_, i) => 80 + i * 0.4), 70, 130, "iso");
  assert.equal(ok.valid, true); assert.ok(Number.isFinite(ok.ppk));
});

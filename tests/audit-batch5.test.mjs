// 稽核批次5 10 項回歸（A7 A13 A14 B8 B14 B17 C8/C9 C17 D12 N20）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { histBins, buildRollingCpkChartCfg } from "../src/render/capability.mjs";
import { calcCaCpQuadrant, calcRollingCpk } from "../lib/spi-stats-ext.mjs";
import { orderRows } from "../src/domain/board-order.mjs";
const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
globalThis.document = { documentElement: {} };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => "" });

test("A7 Bars 下界納入 -band 不裁切", () => {
  const c = src("src/next/charts.tsx");
  assert.match(c, /Math\.min\(0, \.\.\.vals, \.\.\.refs, props\.band != null \? -props\.band : 0\)/);
});

test("A13 滑動 Ppk cfg 不平滑、不連缺口、軸名齊全", () => {
  const cfg = buildRollingCpkChartCfg({ pts: [{ lab: "B1", cpk: 1.2, cp: 1.4 }, { lab: "B2", cpk: null, cp: null }] }, { s2: "#111", acc: "#222", ok: "#333", ng: "#444", muted: "#555", grid: "#666" });
  for (const d of cfg.data.datasets) { assert.equal(d.tension ?? 0, 0); assert.notEqual(d.spanGaps, true); }
  assert.match(cfg.options.scales.y.title.text, /Ppk/);
  assert.match(cfg.options.scales.x.title.text, /板/);
});

test("A14 histBins 退化輸入與規格在資料外", () => {
  const empty = histBins({ rows: [], m: "volume", hasSpec: false, sp: null });
  assert.equal(empty.n, 0); assert.deepEqual(empty.bins, []);
  const same = histBins({ rows: Array.from({ length: 20 }, () => ({ volume: 100 })), m: "volume", hasSpec: true, sp: { lsl: 70, usl: 130 } });
  assert.ok(same.bins.length >= 1 && same.bins.every((b) => Number.isFinite(b.x0) && Number.isFinite(b.x1)));
  assert.equal(same.bins.reduce((s, b) => s + b.y, 0), 20);
  assert.ok(same.bins[0].x0 <= 70 && same.bins[same.bins.length - 1].x1 >= 130, "分箱涵蓋規格範圍");
  const one = histBins({ rows: [{ volume: 5 }], m: "volume", hasSpec: false, sp: null });
  assert.equal(one.bins.reduce((s, b) => s + b.y, 0), 1);
  assert.ok(one.bins.every((b) => Number.isFinite(b.x)));
});

test("B8 SW 超限/不足有 reason、AD 抽樣揭露", () => {
  const a = src("src/core/analyze.mjs");
  assert.doesNotMatch(a, /all\.length<=5000\)\?shapiroWilk\(all\):\{W:NaN,p:NaN\}/);
  const dv = src("src/core/detect-verdict.mjs");
  assert.match(dv, /adSampled/);
  assert.match(dv, /抽樣/);
});

test("B14 sum2 大均值小變異不消去（CaCp/滑動）", () => {
  const base = 1e9, vals = [0, 1, 2, 3, 4].map((d) => base + d);
  const rows = vals.map((v) => ({ volume: v, group: "G1" }));
  const q = calcCaCpQuadrant(rows, "volume", { lsl: base - 10, usl: base + 14 }, (r) => r.group);
  assert.ok(Math.abs(q.pts[0].sd - Math.sqrt(2.5)) < 1e-9, `sd=${q.pts[0].sd}`);
  const roll = calcRollingCpk([1, 2, 3].map((i) => ({ lab: "B" + i, vals })), { lsl: base - 10, usl: base + 14 }, 3);
  const expectCp = 24 / (6 * Math.sqrt(30 / 14));
  assert.ok(Math.abs(roll.pts[0].cp - expectCp) < 1e-9, `cp=${roll.pts[0].cp} expect=${expectCp}`);
  const ext = src("lib/spi-stats-ext.mjs");
  assert.match(ext, /shift: v/);
  assert.match(ext, /const shift = \(spec\.lsl \+ spec\.usl\) \/ 2/);
});

test("B17 盒鬚空組不畫假 0、焊墊截斷揭露總數", () => {
  const e = src("src/next/engine-calc.mjs"), ip = src("src/next/item-page.tsx");
  assert.doesNotMatch(e, /vals\[0\] \|\| 0/);
  assert.match(e, /boxTotal/);
  assert.match(ip, /boxTotal/);
});

test("C8/C9 逐板/不良 CSV 帶 metric、單位、版本、產生時間", () => {
  const d = src("src/render/export-data.mjs");
  assert.match(d, /"metric", "unit", "app_version", "generated_at"/);
  assert.match(d, /volume_pct|height_um|area_pct/);
});

test("C17 CDN fallback 帶 SRI（cdnjs 官方 sha512，2026-12-27 連外核對下載檔一致；vendor chart 與 CDN 不同檔）", () => {
  const eng = src("src/next/engine.mjs"), pm = src("src/render/problem-map.mjs"), v3 = src("src/render/view3d.mjs");
  assert.ok(eng.includes("sha512-CQBWl4fJHWbryGE+Pc7UAxWMUMNMWzWxF4SQo9CgkJIN1kx6djDQZjh3Y8SZ1d+6I+1zze6Z7kHXO7q3UyZAWw=="), "chart SRI");
  assert.ok(pm.includes("sha512-plOdviVmws4Y3JAvbnpfKb2hVxKM1lCwsi3vmElYRj+tiDLffZ4FVUj5a8vyKJ9pIgl8JCAHEJ4D1iUKBecswg=="), "jspdf SRI");
  assert.match(v3, /integrity/);
  assert.match(v3, /crossOrigin/);
});

test("D12 Gerber 警告套用前呈現", () => {
  const eng = src("src/next/engine.mjs"), card = src("src/next/gerber-card.tsx");
  assert.match(eng, /warnings: p\.warnings/);
  assert.match(card, /warnings/);
  assert.match(card, /gerber-warnings/);
});

test("N20 板序忽略 NaN 時間戳", () => {
  const rows = [
    { board: "B2", pad: "P1", volume: 1, ts: NaN },
    { board: "B1", pad: "P1", volume: 1, ts: 100 },
    { board: "B3", pad: "P1", volume: 1, ts: 50 },
  ];
  const out = orderRows(rows.map((r) => ({ ...r })), ["volume"]);
  assert.deepEqual(out.map((r) => r.board), ["B2", "B3", "B1"]);
  assert.match(src("src/domain/board-order.mjs"), /Number\.isFinite\(r\.ts\)/);
});

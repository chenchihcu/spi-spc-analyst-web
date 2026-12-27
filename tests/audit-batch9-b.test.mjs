// 稽核批次9-B（N23/N24/N25/B21）：
// N23 日期 NaN：無效日期格式化不得輸出 NaN 字串；匯入無效日曆日不得滾動成別天或靜默丟棄。
// N24 Welch 檢定要附效應量 Cohen's d（p 顯著不等於差異大），顯示面同步揭露。
// N25 DFM 代表焊墊/開孔尺寸要標明「代表」並揭露群組尺寸種類數，不被誤認全群組同一尺寸。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { formatUtc8Date, fmtNowUtc8 } from "../src/core/analyze.mjs";
import { welch } from "../src/core/advanced.mjs";
import { dfmTable0 } from "../src/core/dfm.mjs";
import * as c from "../src/core/core.mjs";
import { fmtP } from "../src/core/num-fmt.mjs";
import { fmtPpm } from "../src/core/analyze.mjs";

const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("N23 無效日期格式化 fail-visible，不輸出 NaN", () => {
  for (const bad of [NaN, Infinity, -Infinity, new Date("garbage"), null, undefined]) {
    assert.equal(formatUtc8Date(bad), "—", String(bad));
    assert.equal(formatUtc8Date(bad, "YYYY-MM-DD"), "—", String(bad));
  }
  assert.equal(fmtNowUtc8(new Date(NaN)), "—");
  // 有效值不變（Asia/Taipei = UTC+8）
  assert.equal(formatUtc8Date(new Date("2026-03-01T00:00:00Z"), "YYYY-MM-DD HH:mm:ss"), "2026-03-01 08:00:00");
  assert.equal(fmtNowUtc8(new Date("2026-03-01T00:00:00Z")), "2026-03-01 08:00:00 UTC+8");
});

test("N23 匯入無效日曆日不滾動、不靜默丟棄（計入 read.badDates 並揭露）", () => {
  const csv = [
    "Board,RefDes,Pin,Volume,Height,Area,Date,Time",
    "B1,U1,1,100,120,100,2026-02-30,08:00:00", // 2 月沒有 30 日：不得滾成 3/2
    "B1,U1,2,101,120,100,2026-13-01,08:00:00", // 13 月：NaN 不得靜默消失
    "B1,U1,3,102,120,100,2026-02-28,08:00:00", // 有效
    "B1,U1,4,103,120,100,2024-02-29,08:00:00", // 閏日有效
    "B1,U1,5,104,120,100,2026-03-01,25:00:00", // 無效時刻
  ].join("\n");
  const out = c.parseCSV(csv);
  const byPin = Object.fromEntries(out.rows.map((r) => [r.pad, r.ts]));
  assert.equal(byPin["U1-1"], undefined, "2026-02-30 不得有 ts（不滾動）");
  assert.equal(byPin["U1-2"], undefined, "2026-13-01 不得有 ts");
  assert.equal(byPin["U1-5"], undefined, "25:00 不得有 ts");
  assert.equal(byPin["U1-3"], Date.parse("2026-02-28T08:00:00+08:00"));
  assert.equal(byPin["U1-4"], Date.parse("2024-02-29T08:00:00+08:00"));
  assert.equal(out.read.badDates, 3, "無效日期筆數要計入讀檔紀錄");
  assert.match(src("src/next/engine-read.mjs"), /badDates/, "讀檔說明揭露無效日期");
});

test("N24 Welch 附 Cohen's d 效應量（手算 oracle），零變異不冒充 0", () => {
  // a=[10,11,12] ma=11 sd=1；b=[20,21,19] mb=20 sd=1；pooled sd=1 → d=(11-20)/1=-9
  const g = welch([10, 11, 12], [20, 21, 19]);
  assert.ok(Math.abs(g.d - -9) < 1e-9, `d=${g.d}`);
  // a=[0,2] sd=√2；b=[1,3] sd=√2；pooled=√2；d=(1-2)/√2
  const h = welch([0, 2], [1, 3]);
  assert.ok(Math.abs(h.d - -1 / Math.SQRT2) < 1e-9, `d=${h.d}`);
  // 零變異均值不同：效應量無限大（方向保留），不是 0；相同 d=0
  assert.equal(welch([10, 10, 10], [20, 20, 20]).d, -Infinity);
  assert.equal(welch([20, 20], [10, 10, 10]).d, Infinity);
  assert.equal(welch([10, 10], [10, 10, 10]).d, 0);
  // 顯示面：刮刀卡、問題卡、AOI 都要帶 d，不只 p
  assert.match(src("src/next/deep.tsx"), /Cohen's d|效應量 d/, "刮刀卡揭露效應量");
  assert.match(src("src/core/detect-process.mjs"), /Cohen's d/, "刮刀問題卡揭露效應量");
  assert.match(src("src/next/engine-calc.mjs"), /welch: ac\.welch \? \{ p: ac\.welch\.p, d: ac\.welch\.d \}/, "AOI 傳遞 d");
  assert.match(src("src/next/improve.tsx"), /效應量|Cohen/, "AOI 揭露效應量");
});

test("N25 DFM 代表焊墊揭露尺寸種類與範圍，顯示面標明代表", () => {
  const mk = (pad, w, d, shape = "rect") => ({ board: "B1", pad, group: "G多", w, d, shape, volume: 100 });
  const rows = [mk("P1", 0.3, 0.5), mk("P2", 0.3, 0.5), mk("P3", 0.6, 0.8), mk("P4", 0.4, 0.4, "round"),
    { board: "B1", pad: "P5", group: "G單", w: 0.25, d: 0.25, shape: "rect", volume: 100 }];
  const st = { rows, stencil: 120, aperture: { groups: {} }, step: { on: false, zones: [] }, specs: { volume: { lsl: 50, tgt: 100, usl: 150 } } };
  const out = Object.fromEntries(dfmTable0(st, rows, () => []).map((x) => [x.g, x]));
  assert.equal(out["G多"].sizeKinds, 3, "0.3×0.5、0.6×0.8、Ø0.4 共 3 種");
  assert.deepEqual(out["G多"].wRange, [0.3, 0.6]);
  assert.deepEqual(out["G多"].dRange, [0.4, 0.8]);
  assert.equal(out["G單"].sizeKinds, 1);
  // 顯示/匯出面標明是代表尺寸並揭露種類數
  assert.match(src("src/next/report-export.mjs"), /代表焊墊尺寸/, "報告表頭標代表");
  assert.match(src("src/next/report-export.mjs"), /sizeKinds/, "報告揭露種類數");
  assert.match(src("src/render/problem-map.mjs"), /代表焊墊|代表開孔/, "PDF 表頭標代表");
  assert.match(src("src/next/improve.tsx"), /代表開孔/, "DFM 表標代表");
  assert.match(src("src/render/export-data.mjs"), /sizeKinds|代表開孔/, "DFM 匯出揭露代表/種類");
});

// B21 數字格式掩蓋量級：p 不得顯示 0.0000/0.000（看似 p=0），locale 固定 zh-Hant 不隨環境變。

test("B21 fmtP 小 p 顯示 <0.0001 不顯示 0.0000，無效值 —", () => {
  assert.equal(fmtP(0), "< 0.0001");
  assert.equal(fmtP(1e-9), "< 0.0001");
  assert.equal(fmtP(0.000049), "< 0.0001");
  assert.equal(fmtP(0.0001), "= 0.0001");
  assert.equal(fmtP(0.01234), "= 0.0123");
  assert.equal(fmtP(1), "= 1.0000");
  for (const bad of [NaN, Infinity, null, undefined]) assert.equal(fmtP(bad), "—", String(bad));
});

test("B21 未守衛的 p 格式點改用 fmtP，locale 固定 zh-Hant", () => {
  const dp = src("src/core/detect-process.mjs");
  assert.doesNotMatch(dp, /f\(t\.p,4\)|f\(pCal,4\)|f\(pWipe,4\)/, "刮刀/擦拭 p 不得 f(,4) 顯示 0.0000");
  assert.match(dp, /fmtP\(t\.p\)/);
  assert.doesNotMatch(src("src/core/failure-modes.mjs"), /f\(x\.p,4\)/, "失效模式 p 不得 0.0000");
  const ex = src("src/render/export-data.mjs");
  assert.doesNotMatch(ex, /f\(x\.tTE\.p,3\)|f\(x\.pD,3\)/, "回合比較匯出 p 不得 0.000");
  // locale 固定：無參數 toLocaleString() 隨執行環境變（千分位/小數點不確定）
  assert.doesNotMatch(src("src/core/analyze.mjs"), /toLocaleString\(\)/);
  assert.doesNotMatch(src("src/ui/records-db.mjs"), /toLocaleString\(\)/);
  assert.equal(fmtPpm(1234567), "1,234,567");
});

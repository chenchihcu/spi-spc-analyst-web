// 圖表審查 A1/A2、B4/B6 回歸測試：
// A1 AOI 空箱不得畫成 0% 紅色不良；A2 開孔方向 CI 圖 tooltip 不得說中位/Q1/Q3；
// B4 檢定不可用不得回「無顯著差異」，p 旁要有帶單位的效果量；
// B6 安全靜置不得外推、未比對規格不得宣稱規格內。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { compareRuns } from "../src/core/runs-compare.mjs";
import { buildCompare } from "../src/app/compare.mts";
import * as core from "../src/core/core.mjs";

const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("A1：AOI 空箱灰斜紋無樣本、紅只給超門檻、tooltip 有 n/NG、圖例解釋紅與斜紋", () => {
  const improve = src("src/next/improve.tsx");
  const line = improve.split("\n").find((l) => l.includes('testid="aoi-chart"'));
  assert.ok(line, "aoi-chart 長條圖");
  assert.match(line, /empty=/, "空箱要標 empty（灰斜紋），不是 0 值長條");
  assert.match(line, /tips=/, "每箱自訂 tooltip（補 n/NG）");
  assert.doesNotMatch(line, /values=\{bins\.map\(\(b\) => \(b\.n && b\.rate != null \? b\.rate \* 100 : 0\)\)\}/, "空箱/缺值不得畫成 0%");
  assert.match(improve, /無樣本/, "空箱 tooltip/圖例寫無樣本");
  assert.match(improve, /NG \$\{b\.k\} \/ n=\$\{b\.n\}|NG.*\/.*n=/, "tooltip 補 NG 與 n");
  assert.match(improve, /b\.rate > thr|rate > ac\.thr/, "紅色只給不良率超過門檻的箱");
  assert.match(improve, /紅色為不良率超過門檻/, "圖例解釋紅色");
  assert.match(improve, /斜紋為無樣本/, "圖例解釋斜紋");
  const charts = src("src/next/charts.tsx");
  assert.match(charts, /empty\?: boolean\[\]/, "Bars 支援 empty 箱");
  assert.match(charts, /tips\?: string\[\]/, "Bars 支援自訂 tooltip");
  assert.match(charts, /pattern/, "空箱斜紋 pattern");
});

test("A2：開孔方向 Boxes 給 mean±95%CI tooltip，與刮刀卡一致，不落入中位/Q1/Q3 預設", () => {
  const deep = src("src/next/deep.tsx");
  const orient = deep.split("\n").find((l) => l.includes('testid="orient-chart"'));
  assert.ok(orient, "orient-chart");
  assert.match(orient, /tip=\{/, "開孔方向卡要給自訂 tip");
  assert.match(deep, /平均 \$\{fmt\(items\[i\]\.st\.mean/, "tip 寫平均");
  assert.match(deep, /95% 信賴區間/, "tip 寫 95% 信賴區間");
  const stroke = deep.split("\n").find((l) => l.includes('testid="stroke-chart"'));
  assert.match(stroke, /tip=\{/, "刮刀卡維持自訂 tip");
  assert.match(stroke, /平均 .*95% 信賴區間/, "兩卡 tip 格式一致");
});

const specs = {
  volume: { lsl: 90, usl: 110, tgt: 100 }, area: { lsl: 70, usl: 130, tgt: 100 },
  height: { lsl: 90, usl: 150, tgt: 120 }, hpct: { lsl: 75, usl: 125, tgt: 100 },
};
const run = (boards, vol) => ({
  specs, metrics: ["volume", "height", "hpct"], specSrc: "part", specsG: null,
  heightUnit: "um", stencil: 120, htol: { lo: 75, hi: 125 }, step: { on: false, zones: [] }, aperture: { groups: {} },
  rows: Array.from({ length: boards }, (_, b) => Array.from({ length: 40 }, (_, i) =>
    ({ board: b + 1, pad: i, group: "G1", volume: vol + (i % 5) + (b % 3) - (i % 7 === 0 ? 18 : 0), height: 120 }))).flat(),
});

test("B4：單板無法檢定回「無法檢定」而非「無顯著差異」，pD 為 null 不冒充 p=1", () => {
  for (const [a, b] of [[run(1, 100), run(1, 100)], [run(1, 100), run(1, 80)]]) {
    for (const x of compareRuns(a, b, "volume")) {
      assert.equal(x.verdict, "無法檢定", `${x.g} 判定`);
      assert.equal(x.tTE, null);
      assert.equal(x.pD, null, "不良率檢定不可用 pD=null");
      assert.deepEqual(x.better, []);
      assert.deepEqual(x.worse, []);
    }
  }
});

test("B4：板數足夠且無差異仍回「無顯著差異」，p 為有限值", () => {
  for (const x of compareRuns(run(12, 100), run(12, 100), "volume")) {
    assert.equal(x.verdict, "無顯著差異", x.g);
    assert.ok(Number.isFinite(x.tTE.p));
    assert.ok(Number.isFinite(x.pD));
  }
});

test("B4：兩邊不良皆 0 且板數足夠，p=1 為精確結果，判定無顯著差異", () => {
  const clean = (boards, vol) => ({ ...run(boards, vol), rows: run(boards, vol).rows.map((r) => ({ ...r, volume: vol + (r.pad % 5) + (r.board % 3) })) });
  for (const x of compareRuns(clean(12, 100), clean(12, 100), "volume")) {
    assert.equal(x.a.d + x.b.d, 0);
    assert.equal(x.pD, 1, x.g);
    assert.equal(x.verdict, "無顯著差異", x.g);
  }
});

test("B4：buildCompare 標出無法檢定項目與帶單位效果量（百分點/PPM/Ppk 差）", () => {
  const rows = compareRuns(run(1, 100), run(1, 80), "volume");
  const v = buildCompare(rows, [], [], { nameA: "A", nameB: "B", metric: "volume", tgt: 100 });
  assert.equal(v.verdict, "無法檢定");
  const line = v.lines[0];
  assert.deepEqual(line.untestable, ["轉移效率", "不良率", "Ppk"]);
  assert.equal(line.teDiff, -20, "轉移效率差（百分點）");
  assert.ok(line.ppmDiff > 0, "不良率差（PPM）為正");
  assert.ok(Number.isFinite(line.ppkDiff), "Ppk 差");
  const app = src("src/next/report-page.tsx");
  assert.match(app, /個百分點/, "p 旁顯示轉移效率效果量單位");
  assert.match(app, /PPM/, "p 旁顯示不良率效果量單位");
  assert.match(app, /無法檢定/, "畫面顯示無法檢定而非空白 p");
});

test("B6：安全靜置不外推（safeDwellLimitMin=null），未比對規格不宣稱規格內", () => {
  const baseT = Date.parse("2026-10-18T08:00:00Z");
  const mk = (postVol, gapMin) => {
    const rows = [];
    for (let b = 1; b <= 3; b++) for (let p = 1; p <= 10; p++) rows.push({ board: `B0${b}`, pad: `P${p}`, ts: baseT + (b - 1) * 60000, volume: 100 });
    for (let p = 1; p <= 10; p++) rows.push({ board: "B04", pad: `P${p}`, ts: baseT + 2 * 60000 + gapMin * 60000, volume: postVol });
    return rows;
  };
  for (const [vol, gap] of [[99, 35], [96, 35], [100, 35], [85, 120]]) {
    const pd = core.analyzePauseDecay(mk(vol, gap), 15);
    assert.equal(pd.hasPause, true);
    assert.equal(pd.safeDwellLimitMin, null, `首片 ${vol} 停線 ${gap} 分不得外推安全靜置上限`);
    assert.doesNotMatch(pd.recommendedAction, /在容許規格內|在規格內/, "未與規格比對不得宣稱規格內");
  }
  const mild = core.analyzePauseDecay(mk(99, 35), 15);
  assert.match(mild.recommendedAction, /未與規格比對|無法判定/, "輕微下降要標不確定");
  const severe = core.analyzePauseDecay(mk(85, 35), 15);
  assert.match(severe.recommendedAction, /擦拭/, "下降逾 8% 仍建議擦拭與試印");
  const deep = src("src/next/deep.tsx");
  assert.doesNotMatch(deep, /建議靜置上限|建議鋼板靜置上限/, "畫面不再顯示外推的靜置上限");
  assert.doesNotMatch(deep, /常態印刷/, "未比對規格不得判常態印刷");
});

// X 軸刻度標籤不重疊：新版面所有長條、折線、盒鬚圖共用 tickPlan，依最寬的標籤決定每隔幾個顯示一個。
// 使用者 2026-12-22 回報「鋼板開孔修改建議」的 X 軸文字重疊。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { textWidth, tickPlan } from "../src/app/ticks.mts";

const W = 560, L = 50, R = 10;
function noOverlap(labels, slot, maxChars) {
  const { step, txt } = tickPlan(labels, slot, maxChars);
  const shown = txt.map((t, i) => [i, t]).filter(([i]) => i % step === 0);
  for (let k = 1; k < shown.length; k++) {
    const [i, a] = shown[k - 1], [j, b] = shown[k];
    const gap = (j - i) * slot - (textWidth(a) + textWidth(b)) / 2;
    assert.ok(gap >= 6, `「${a}」與「${b}」重疊（間距 ${gap.toFixed(1)}）`);
  }
  return { step, shown: shown.length };
}

test("長條圖：中文元件群組名稱（鋼板開孔修改建議）不重疊", () => {
  const groups = ["U2 BGA 0.4mm", "QFN16 散熱墊", "C0402 電容", "R0201 電阻", "連接器 J1", "U5 LGA", "SOT23", "電感 L3", "C0603", "U7 QFP", "晶振 Y1", "BGA 減薄區"];
  const r = noOverlap(groups, (W - L - R) / groups.length, 8);
  assert.ok(r.step > 1, "標籤太寬時改為隔幾個顯示一個");
  // 舊寫法：最多 12 個標籤、每個 8 字，12 個群組全部顯示，一定重疊
  const oldSlot = (W - L - R) / groups.length;
  assert.ok(Math.max(...groups.map((g) => textWidth(g.length > 8 ? g.slice(0, 7) + "…" : g))) > oldSlot, "舊寫法在這組資料會重疊");
});

test("折線與盒鬚圖：板號、時間標籤數量多時也不重疊", () => {
  const boards = Array.from({ length: 60 }, (_, i) => `B${String(i + 1).padStart(3, "0")}`);
  noOverlap(boards, (W - L - R) / (boards.length - 1), 6);
  const times = Array.from({ length: 30 }, (_, i) => `12/${String((i % 28) + 1).padStart(2, "0")} 14:${String(i).padStart(2, "0")}`);
  noOverlap(times, (W - L - R) / (times.length - 1), 7);
  const few = ["A", "B", "C"];
  assert.equal(tickPlan(few, 160).step, 1, "標籤短時全部顯示");
});

test("所有圖表元件都用 tickPlan（經 xLabels／XTicks）排 X 軸標籤", () => {
  const charts = fs.readFileSync(new URL("../src/next/charts.tsx", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../src/next/App.tsx", import.meta.url), "utf8");
  for (const name of ["Bars", "LineLimit", "Boxes", "Lines"]) {
    const body = charts.slice(charts.indexOf(`export function ${name}(`), charts.indexOf("\nexport function", charts.indexOf(`export function ${name}(`) + 10));
    assert.match(body, /tickPlan\(|<XTicks /, `${name} 用 tickPlan 或 XTicks`);
  }
  const pair = app.slice(app.indexOf("function PairBars("), app.indexOf("\n}\n", app.indexOf("function PairBars(")));
  assert.match(pair, /tickPlan\(|xLabels\(/, "回合比較長條圖用 tickPlan 或 xLabels");
});

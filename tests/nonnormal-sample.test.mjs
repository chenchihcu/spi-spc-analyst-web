// 健檢 M6：非常態製程能力在超過 4000 筆時抽樣，不能用固定跨步。
// 量測列依「板 × 焊墊」排列、焊墊數 13、4000 片板時，以前跨步 13 只抽到同一個焊墊位置（P0），
// 能力指標只反映這一個焊墊。現在與 Anderson-Darling 同一個 adSample（依資料決定的隨機 4000 點）。
import test from "node:test";
import assert from "node:assert/strict";
import { calcNonNormalCapability } from "../src/core/core.mjs";

test("板 × 13 焊墊排列：抽樣涵蓋各焊墊；同一批數值換個排列，Box-Cox／Johnson 結果相同", () => {
  const boards = 4000, pads = 13, byBoard = [];
  // 每個焊墊位置的平均不同（P0 偏低），同一焊墊內有小變異；確定性產生
  let s = 12345;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  for (let b = 0; b < boards; b++) for (let p = 0; p < pads; p++) byBoard.push(100 + (p === 0 ? -12 : p) + (rnd() - 0.5) * 4);
  // 同一批數值改成「焊墊 × 板」排列
  const byPad = [];
  for (let p = 0; p < pads; p++) for (let b = 0; b < boards; b++) byPad.push(byBoard[b * pads + p]);
  for (const mode of ["boxcox", "johnson"]) {
    const a = calcNonNormalCapability(byBoard, 70, 130, mode), b = calcNonNormalCapability(byPad, 70, 130, mode);
    assert.ok(a.valid && b.valid, mode);
    // 固定跨步時 byBoard 只抽到 P0、byPad 抽到各焊墊，模型參數不同；依資料內容抽樣則與排列無關
    // 模型（抽樣後擬合的參數）完全相同；能力指標只差加總順序造成的末位誤差
    for (const k of ["method", "family", "lambda", "adP"]) assert.deepEqual(a[k], b[k], `${mode}：排列不同時 ${k} 應相同`);
    assert.ok(Math.abs(a.cpk - b.cpk) < 1e-9 * Math.abs(a.cpk), `${mode}：cpk ${a.cpk} vs ${b.cpk}`);
  }
  // 同一份資料重算結果相同（抽樣依資料內容決定，不是每次不同）
  assert.deepEqual(calcNonNormalCapability(byBoard, 70, 130, "boxcox"), calcNonNormalCapability(byBoard, 70, 130, "boxcox"));
});

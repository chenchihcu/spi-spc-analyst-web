// 稽核批次7 第8–10項（D16、D17、D20）：
// D16 步距座標要有可見 X0/Y0/X1/Y1 標籤、保留原始精度、說明原點與 X/Y 方向（表格＋板圖）。
// D17 剖面 x/y 獨立縮放要標「非等比例」；階梯鋼板時規格線不畫要說明原因。
// D20 開孔/零件外框不涵蓋整顆方塊零件時，圖例要揭露（揭露優先，不補畫假外框）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as sim from "../src/app/sim3d.mts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p) => fs.readFileSync(join(root, p), "utf8");

test("D16：座標欄有可見標籤、保留原始精度，原點與方向有說明", () => {
  const st = src("src/next/stencil.tsx");
  // 可見標籤：每個座標欄前有看得見的 X0/Y0/X1/Y1 文字，不只 aria-label
  assert.match(st, /<span[^>]*>\{k\.toUpperCase\(\)\}<\/span>/, "座標欄前有可見 X0/Y0/X1/Y1 標籤");
  // 原始精度：不得以 toFixed(1) 把 36.04 顯示成 36.0，值直接用 z[k]
  assert.doesNotMatch(st, /Number\(z\[k\]\)\.toFixed\(1\)/, "座標不得截斷到小數 1 位顯示");
  assert.match(st, /value=\{z\[k\]\}/, "座標欄顯示原始值");
  // 原點與方向說明（表格下方）
  assert.match(st, /原點[^<]*量測資料/, "說明原點與量測資料相同");
  assert.match(st, /X 向右增加/, "說明 X 方向");
  assert.match(st, /Y 向上增加/, "說明 Y 方向");

  const zd = src("src/next/zone-draw.tsx");
  // 板圖本身也要有軸向標示與原點/方向說明，不只靠表格文字
  assert.match(zd, /X →/, "板圖標 X 向右");
  assert.match(zd, /Y ↑/, "板圖標 Y 向上");
  assert.match(zd, /原點/, "板圖說明原點");
  assert.match(zd, /X 向右增加[^<]*Y 向上增加/, "板圖說明 X/Y 方向");
});

test("D17：剖面標非等比例，階梯時說明未畫規格線", () => {
  const p = src("src/next/sim3d-part.tsx");
  assert.match(p, /非等比例/, "剖面加註非等比例（x/y 獨立縮放）");
  assert.match(p, /階梯區域依區域厚度判定，未畫規格線/, "階梯時說明規格線消失原因");
  // 階梯說明只在 step 時出現（條件渲染），非階梯仍畫規格線
  assert.match(p, /\{step && <span>階梯區域依區域厚度判定，未畫規格線<\/span>\}/, "階梯說明為 step 條件顯示");
});

test("D20：blocks>0 且開孔/外框開啟時圖例揭露未涵蓋方塊", () => {
  assert.equal(typeof sim.blockCoverageNote, "function", "sim3d.mts 提供 blockCoverageNote");
  const note = sim.blockCoverageNote;
  assert.equal(note(0, true, true), "", "無方塊不揭露");
  assert.equal(note(3, false, false), "", "開孔與外框都關閉不揭露");
  assert.match(note(3, true, false), /鋼板開孔未涵蓋整顆方塊零件（3 顆）/, "只開開孔");
  assert.match(note(3, false, true), /零件外框未涵蓋整顆方塊零件（3 顆）/, "只開外框");
  assert.match(note(3, true, true), /鋼板開孔與零件外框未涵蓋整顆方塊零件（3 顆）/, "兩者都開");

  const s = src("src/next/sim3d.tsx");
  assert.match(s, /blockCoverageNote\(c\.blocks, props\.look\.aperture, props\.look\.outline\)/, "圖例依 blocks 與開孔/外框開關揭露");
});

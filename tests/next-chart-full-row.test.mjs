// 並列盤點（2026-12-22）：類別數或點數隨資料增加的圖、板面空間圖，不與其他卡片併排成兩欄；
// 板面位置圖在寬螢幕占三分之二、較窄時上下排。盤點表：chart-review/圖表並列盤點.md
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync(new URL("../src/next/App.tsx", import.meta.url), "utf8");
const deep = fs.readFileSync(new URL("../src/next/deep.tsx", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../src/next/index.html", import.meta.url), "utf8");

// 往前找最近的排版容器：兩欄 .two 或單欄 .vstack
function inOneColumn(src, at) {
  const two = src.lastIndexOf('className="two"', at), one = src.lastIndexOf('className="vstack"', at);
  return one > two;
}

test("回合比較：轉移效率、不良 PPM 各群組長條圖各占一列", () => {
  assert.match(app, /\{gs\.length > 0 && \(\s*<div className="vstack">\s*<PairBars title="轉移效率 %（各群組）"[^\n]*\/>\s*<PairBars title="不良 PPM（各群組）"/);
});

test("第 3 層：分層量測分布盒鬚圖（最多 25 層）與製程因素散佈圖各占一列", () => {
  for (const id of ["diag-box", "diag-factor"]) {
    const at = app.indexOf(`data-testid="${id}"`);
    assert.ok(at > 0, id);
    assert.ok(inOneColumn(app, at), `${id} 所在容器為單欄`);
  }
});

test("第 4 層：空間群聚圖、板面 X／Y 剖面、對位向量圖不併排", () => {
  for (const id of ["lisa", "rel"]) {
    const at = deep.indexOf(`<div className="card" data-testid="${id}">`);
    assert.ok(at > 0, id);
  }
  assert.match(deep, /<div className="vstack">\s*<LisaCard[^>]*\/>\s*<RelCard/, "LISA 與關係圖上下排");
  const prof = deep.indexOf('<b className="small">X 座標 (mm)</b>');
  assert.ok(prof > 0 && inOneColumn(deep, prof), "X 剖面、Y 剖面上下排");
  const vec = deep.indexOf('testid="align-vec"'), tbl = deep.indexOf('data-testid="align-tbl"');
  assert.ok(vec > 0 && tbl > 0 && inOneColumn(deep, vec) && inOneColumn(deep, tbl), "對位向量圖與各板表上下排");
  assert.ok(vec < tbl, "向量圖在表格上方");
});

test("板面位置圖：寬螢幕占三分之二，1180px 以下上下排", () => {
  assert.match(app, /<div className="two wide-first">\s*<BoardMap[^>]*\/>\s*<PadCard/);
  assert.match(css, /\.wide-first\{grid-template-columns:minmax\(0,2fr\) minmax\(0,1fr\)\}/);
  assert.match(css, /@media\(max-width:1180px\)\{\.wide-first\{grid-template-columns:minmax\(0,1fr\)\}\}/);
});

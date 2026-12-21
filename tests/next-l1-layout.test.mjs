// 第 1 層：「項目 × 元件群組 Cpk」與「失效模式（柏拉圖）」上下排列，不併排（使用者 2026-12-22 要求）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("第 1 層熱圖與柏拉圖放在單欄容器，不併排", () => {
  const app = fs.readFileSync(new URL("../src/next/App.tsx", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../src/next/index.html", import.meta.url), "utf8");
  const block = app.match(/<div className="(\w+)" data-testid="l1-heat-pareto">\s*<Heatmap[^>]*\/>\s*<Pareto[^>]*\/>\s*<\/div>/);
  assert.ok(block, "熱圖與柏拉圖在同一個容器內，熱圖在上");
  const rule = css.match(new RegExp(`\\.${block[1]}\\{([^}]*)\\}`));
  assert.ok(rule, "容器有樣式");
  assert.match(rule[1], /grid-template-columns:minmax\(0,1fr\)/, "單欄");
});

test("第 2 層：常態機率圖、盒鬚圖、焊墊 Cpk 排行、滑動視窗 Cpk、Hotelling T² 不與其他圖併排", () => {
  const app = fs.readFileSync(new URL("../src/next/App.tsx", import.meta.url), "utf8");
  // 這些卡片所在的容器都不是兩欄的 .two
  for (const id of ["qq", "box", "padcpk", "roll"]) {
    const at = app.indexOf(`data-testid="${id}"`);
    assert.ok(at > 0, id);
    // 往前找最近的排版容器（兩欄 .two 或單欄 .vstack）
    const two = app.lastIndexOf('className="two"', at), one = app.lastIndexOf('className="vstack"', at);
    assert.ok(one > two, `${id} 所在容器為單欄`);
  }
  assert.match(app, /<div className="vstack">\s*<AcfCard[^>]*\/>\s*<T2Card/, "Hotelling T² 所在容器為單欄");
});

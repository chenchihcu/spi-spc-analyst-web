// 手機寬度的版面（2026-12-25 以 WebKit 和真實大小的資料巡檢找到）：頁籤列、產品導覽、報告表格、記錄庫搜尋欄。
// 實際尺寸由 tests/flows/next-app.flow.spec.mjs 在真的瀏覽器量；這裡擋住規則被移除或順序放錯。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync(new URL("../src/next/index.html", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("../src/next/App.tsx", import.meta.url), "utf8");

test("窄螢幕：頁籤列獨立一列，規則放在基礎樣式之後", () => {
  const at = css.indexOf(".order{order:1;flex:1 0 100%}");
  assert.ok(at > css.indexOf(".order{display:flex"), "同權重後者勝，要放在後面");
  assert.match(css.slice(css.lastIndexOf("@media", at), at), /^@media\(max-width:1023px\)/);
  assert.match(app, /ref=\{orderRef\}/);
});

test("直向手機：產品導覽收起群組清單，群組仍可由分析範圍列選", () => {
  assert.match(css, /@media\(max-width:760px\)\{[^@]*\.tree \.leaves\{display:none\}/);
  assert.match(app, /<ul className="leaves">/);
  assert.match(app, /元件群組\s*<select/);
});

test("分析報告的資料表在卡片內捲動，列印時完整顯示", () => {
  const rep = app.slice(app.indexOf('data-testid="report">'));
  for (const h of ["三、量測項目總表", "五、交叉驗證"]) assert.match(rep.slice(rep.indexOf(h)), /^[^\n]*\n\s*<div className="scroll">\s*<table[^>]*>/, h);
  assert.match(css, /@media print\{\.scroll\{overflow:visible\}/);
});

test("手機上的記錄庫搜尋欄獨立一列", () => {
  assert.match(css, /\.modal \.cloud-bar input\{flex:1 0 100%\}/);
});

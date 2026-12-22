// 可收合區塊（<details>）：標題在上、內容在下佔滿整列；表單欄位橫向並排，不擠成一欄（使用者 2026-12-22 要求，全專案掃描）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const dir = new URL("../src/next/", import.meta.url);
const css = fs.readFileSync(new URL("index.html", dir), "utf8");
const tsx = fs.readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => [f, fs.readFileSync(new URL(f, dir), "utf8")]);

test("每個 <details> 用到的樣式若是橫向排版（flex），都有 details 專用規則改回上下排列", () => {
  const classes = new Set();
  for (const [, src] of tsx) for (const m of src.matchAll(/<details\s+[^>]*className="([^"]+)"/g)) for (const c of m[1].split(/\s+/)) classes.add(c);
  assert.ok(classes.has("drop"), "登錄座標檔、登錄板面圖檔、舊資料都用 details.drop");
  for (const c of classes) {
    const flex = new RegExp(`(^|[}\\s,])\\.${c}\\{[^}]*display:flex`).test(css);
    if (!flex) continue;
    assert.match(css, new RegExp(`details\\.${c}\\{display:block\\}`), `details.${c} 改為上下排列`);
  }
});

test("登錄座標檔與登錄板面圖檔的表單直接放在 details 內、用多欄的 .form 排版", () => {
  const rec = tsx.find(([f]) => f === "records.tsx")[1];
  for (const label of ["登錄座標檔", "登錄板面圖檔"]) {
    assert.match(rec, new RegExp(`<details className="drop dim">\\s*<summary>[\\s\\S]*?</summary>\\s*<form className="form"[^>]*aria-label="${label}"`), label);
  }
  assert.match(css, /\.form\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,180px\),1fr\)\)/, ".form 依寬度自動並排多欄");
  assert.match(css, /\.form>\.btn\{align-self:end;justify-self:start\}/, "表單內按鈕與欄位底部對齊，不被拉寬");
  assert.match(css, /\.form>\.err,\.form>\.row\{grid-column:1\/-1\}/, "錯誤訊息與檔案列佔整列");
});

test("觸控裝置上可收合區塊的標題列至少 44px 高", () => {
  assert.match(css, /details\.fm summary,details\.drop>summary\{min-height:44px/);
});

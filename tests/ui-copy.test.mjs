import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
// 首頁與打包進去的畫面、繪圖與文案原始碼
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const html = walk(path.join(ROOT, "src")).map((f) => fs.readFileSync(f, "utf8")).join("\n");

const forbidden = [
  "Executive Summary",
  "Closed-Loop Correction",
  "Pass/Fail)",
  "(OOC)",
  "(Shift)",
  "(Drift)",
  "Bridge Margin",
  "<summary>怎麼看</summary>",
  "<summary>偵測邏輯</summary>",
  "<summary>怎麼用</summary>",
  "<summary>判定方式</summary>",
  "<summary>風險分數怎麼算</summary>",
  "<summary>怎麼設定</summary>",
  'label:"體積 Volume"',
  "Reasoning Effort",
  "高 (high)",
  "Executive & ",
  "Process & ",
  "Stencil & ",
  "批號 (Lot)",
  "面別 (Side)",
  "版本 (Rev)",
  "收件人 (To)",
  "副本 (Cc)",
  "本版尚未提供（規劃中）",
  "解讀：X̄ 圖看",
  "主題：明亮（切換深色）",
  "主題：深色（切換明亮）",
  "下載 3D 圖",
  "下載已勾選項目",
  "列印／存成 PDF",
  "常態機率圖 Q-Q",
  "高度 × 面積 散佈",
  "一鍵下載標準交付包",
  "問題偵測自動掃描全部量測項目與元件群組，不需要選擇。",
];

// 本檔只擋已知禁用字串。通過之後仍依 AGENTS.md 文案條刪掉不改變判讀的靜態標籤。
test("畫面原始碼不含禁用教學段與英文譯名", () => {
  for (const needle of forbidden) {
    assert.equal(
      html.includes(needle),
      false,
      `不應出現：${needle}`
    );
  }
});

test("新版面不再說分享連結會在舊版畫面開啟", () => {
  const dir = path.join(ROOT, "src", "next");
  for (const f of fs.readdirSync(dir).filter((x) => /\.tsx?$/.test(x))) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    assert.equal(src.includes("會在舊版畫面顯示"), false, `${f} 仍寫分享連結在舊版畫面開啟`);
  }
});

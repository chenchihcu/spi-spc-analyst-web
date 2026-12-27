// 稽核批次8-C（C7、C12、D9）：
// C7 PDF 長文要換行、表格儲存格不得截斷、跨頁重複表頭。
// C12 列印版揭露無圖表、產生時間標時區、@page 分頁與表頭重複。
// D9 3D 鍵盤操作（旋轉/縮放/逐顆選零件）、aria-live 播報、reduced-motion 不自動逐板播放。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p) => fs.readFileSync(join(root, p), "utf8");

test("C7：wrapPdfText 依寬度換行、不丟字（CJK 無空白與長英文詞都斷）", async () => {
  const { wrapPdfText } = await import("../src/render/pdf-text.mjs");
  const measure = (s) => [...s].length * 3; // 每字 3mm 的假量測
  const zh = "製程能力不足且偏移明顯需要立即調整鋼板開孔與印刷參數再重新驗證";
  const lines = wrapPdfText(zh, 30, measure);
  assert.ok(lines.length > 1, "長中文要換行");
  assert.equal(lines.join(""), zh, "換行不丟字、不加省略號");
  for (const l of lines) assert.ok(measure(l) <= 30, `每行不超寬：${l}`);
  const en = wrapPdfText("SUPERCALIFRAGILISTICEXPIALIDOCIOUS", 30, measure);
  assert.equal(en.join(""), "SUPERCALIFRAGILISTICEXPIALIDOCIOUS", "長英文詞逐字斷、不丟字");
  assert.deepEqual(wrapPdfText("短文", 30, measure), ["短文"]);
  assert.deepEqual(wrapPdfText("", 30, measure), [""]);
  assert.deepEqual(wrapPdfText("甲\n乙", 30, measure), ["甲", "乙"], "明示換行保留");
});

test("C7：PDF 表格不截斷儲存格、跨頁重複表頭、長段落走換行", () => {
  const pm = src("src/render/problem-map.mjs");
  assert.match(pm, /wrapPdfText/, "problem-map 使用換行函式");
  assert.doesNotMatch(pm, /t\.slice\(0,-1\)\+"…"/, "儲存格不得截斷加省略號");
  assert.doesNotMatch(pm, /String\(x\.cause\|\|"—"\)\.slice\(0,30\)/, "推論摘要不得先截 30 字");
  // 跨頁：drawTable 換頁後要重畫表頭（renderRow(headers,true) 出現於換頁分支）
  assert.match(pm, /addPage\(\);curY=22;renderRow\(headers,true\)/, "表格跨頁重複表頭");
  // 長段落（方法附錄、執行摘要理由、讀檔紀錄）走 printPara 換行並自行推進 curY
  assert.match(pm, /function printPara\(/, "有換行段落函式");
  assert.ok((pm.match(/printPara\(/g) || []).length >= 6, "長文呼叫點改用 printPara");
});

test("C12：列印版揭露無圖表、標時區，@page 與表頭重複 CSS", () => {
  const rp = src("src/next/report-page.tsx");
  assert.match(rp, /不含圖表/, "列印版揭露不含圖表");
  assert.match(rp, /timeZone: "Asia\/Taipei"/, "產生時間以 Asia/Taipei 計算");
  assert.match(rp, /Asia\/Taipei，UTC\+8/, "產生時間標示時區");
  const html = src("src/next/index.html");
  assert.match(html, /@page\{size:A4;margin:14mm\}/, "@page A4 邊界");
  assert.match(html, /thead\{display:table-header-group\}/, "列印跨頁重複表頭");
  assert.match(html, /tr\{break-inside:avoid\}/, "列印不切斷資料列");
  assert.match(html, /h2\{break-after:avoid\}/, "標題不孤留在頁尾");
});

test("D9：3D 可鍵盤操作、有 aria-live、reduced-motion 不自動播放", () => {
  const s = src("src/next/sim3d.tsx");
  assert.match(s, /tabIndex=\{0\}/, "3D 檢視可聚焦");
  assert.match(s, /onKeyDown=/, "3D 檢視有鍵盤處理");
  assert.match(s, /ArrowLeft/, "左右鍵旋轉");
  assert.match(s, /ArrowUp/, "上下鍵縮放");
  assert.match(s, /"Enter"/, "Enter 逐顆選零件（鍵盤替代點選）");
  assert.match(s, /aria-live="polite"/, "選取變化有 live region 播報");
  assert.match(s, /data-testid="sim3d-live"/, "live region 有 testid");
  assert.match(s, /prefers-reduced-motion/, "尊重 reduced-motion");
  assert.match(s, /disabled=\{reducedMotion\}/, "reduced-motion 時逐板播放停用");
});

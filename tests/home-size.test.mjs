// P1-3：首頁傳輸大小。部署用的 index.html（minify 後）gzip 必須小於改前基準，
// 且 three.js、jsPDF 不得內嵌在首頁（依需要才載入）。
import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { renderHtml } from "../tools/build-spa.mjs";

const BASELINE_GZIP = 471198; // 改前（v10.41.2，3092870）首頁 gzip 位元組數

test("部署用首頁 gzip 小於改前基準，且不內嵌 three.js／jsPDF", async () => {
  const html = await renderHtml(undefined, { minify: true });
  const gz = gzipSync(html).length;
  assert.ok(gz < BASELINE_GZIP, `首頁 gzip ${gz} 需小於 ${BASELINE_GZIP}`);
  assert.match(html, /loadScript\("vendor\/three-r188\.min\.js"\)/, "three.js 需依需要載入");
  assert.match(html, /loadScript\("vendor\/jspdf-4\.2\.1\.umd\.min\.js"\)/, "jsPDF 需依需要載入");
  assert.doesNotMatch(html, /<script[^>]*src="vendor\/(three|jspdf)/, "首頁不得以 script 標籤載入 three.js／jsPDF");
  assert.ok(!html.includes("THREE.REVISION=") && !html.includes("jsPDF 4.2.1"), "函式庫本體不得內嵌");
});

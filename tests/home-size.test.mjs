// P1-3：首頁傳輸大小。部署用的 index.html（minify 後）gzip 必須小於上限，
// 且 three.js、jsPDF 不得內嵌在首頁（依需要才載入）。
import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { renderNextHtml } from "../tools/build-next.mjs";

const LIMIT_GZIP = 500_000; // 首頁 gzip 上限：舊版退役前（v10.150.0）為 479,972，保留約 4% 的功能成長空間

test("部署用首頁 gzip 小於上限，且不內嵌 three.js／jsPDF", async () => {
  const html = await renderNextHtml();
  const gz = gzipSync(html).length;
  assert.ok(gz < LIMIT_GZIP, `首頁 gzip ${gz} 需小於 ${LIMIT_GZIP}`);
  assert.match(html, /loadScript\("vendor\/three-r128\.min\.js"\)/, "three.js 需依需要載入");
  assert.match(html, /loadScript\("vendor\/jspdf-4\.2\.1\.umd\.min\.js"\)/, "jsPDF 需依需要載入");
  assert.doesNotMatch(html, /<script[^>]*src="vendor\/(three|jspdf)/, "首頁不得以 script 標籤載入 three.js／jsPDF");
  assert.ok(!html.includes("THREE.REVISION=") && !html.includes("jsPDF 4.2.1"), "函式庫本體不得內嵌");
});

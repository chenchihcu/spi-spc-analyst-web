// 測試開始前先產生共用的打包結果（內容沒變就沿用），同時執行的測試檔才不會各自重做
import { createRequire } from "node:module";
import { renderNextHtml } from "./_next-html.mjs";
import { loadEngine } from "./_engine-bundle.mjs";
createRequire(import.meta.url)("./_load.js");
await Promise.all([renderNextHtml({ minify: false }), renderNextHtml(), loadEngine()]);
process.exit(0); // loadEngine 的 JSDOM 視窗會讓行程不結束

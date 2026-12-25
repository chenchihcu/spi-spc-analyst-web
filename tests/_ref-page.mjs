// 對照頁：不掛畫面，只把共用模組放進 jsdom，並載入內建範例，讓新版面測試用同一批函式算出參考值。
// 舊版畫面退役前（v10.150.0）顯示的文字與數字，凍結在 fixtures/classic-reference.json（CLASSIC）。
import fs from "node:fs";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
const require = createRequire(import.meta.url);
const { HTML, withIdb } = require("./_load.js");

export const CLASSIC = JSON.parse(fs.readFileSync(new URL("./fixtures/classic-reference.json", import.meta.url), "utf8"));

export function browserStubs(w) {
  w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => (k === "measureText" ? () => ({ width: 1 }) : t[k] ?? (() => {})), set: (t, k, v) => { t[k] = v; return true; } });
  w.Element.prototype.scrollIntoView = () => {};
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.ResizeObserver = class { observe() {} disconnect() {} };
  w.scrollTo = () => {};
  w.Chart = class { constructor() {} destroy() {} static register() {} };
}

/** sample：載入內建範例；stubs：瀏覽器替身；body：共用繪圖函式會寫入的元素；before：頁面腳本執行前的其他設定 */
export function refPage({ sample = true, stubs = browserStubs, body = "", before = null } = {}) {
  const html = fs.readFileSync(HTML, "utf8").replace('<div id="root"></div>', () => `<div id="root"></div>${body}`);
  return new JSDOM(html, {
    runScripts: "dangerously", url: "https://example.test/",
    beforeParse(w) { stubs(w); withIdb(w); if (before) before(w); w.SPI_MODULES = { bootSample: sample }; },
  });
}

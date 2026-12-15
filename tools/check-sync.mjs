// 只讀檢查：各內嵌區塊執行同步後，spi-spc.html 必須不變（lib 正本與 HTML 副本未分岔）
// 用法：node tools/check-sync.mjs（分岔時列出區塊並以非零碼退出）
import { readFileSync } from "node:fs";
import { renderAiProvidersMeta } from "./sync-ai-providers.mjs";
import { gerberBlock, START as GS, END as GE } from "./sync-gerber-pads.mjs";
import { renderSpiStatsExt } from "./sync-spi-stats-ext.mjs";
import { renderWindowsParity } from "./sync-windows-parity.mjs";
import { renderImportSchema } from "./sync-import-schema.mjs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const html = read("spi-spc.html");

const renderGerber = () => {
  const a = html.indexOf(GS), b = html.indexOf(GE);
  if (a < 0 || b < 0) throw new Error("spi-spc.html 缺少 @gerber-pads 標記");
  return html.slice(0, a) + gerberBlock(read("lib/gerber-pads.mjs")) + html.slice(b + GE.length);
};

const blocks = {
  "ai-providers-meta": () => renderAiProvidersMeta(html).next,
  "gerber-pads": renderGerber,
  "spi-stats-ext": () => renderSpiStatsExt(html, read("lib/spi-stats-ext.mjs")).next,
  "windows-parity": () => renderWindowsParity(html, read("lib/windows-parity.mjs")).next,
  "import-schema": () => renderImportSchema(html, read("lib/import-schema.mjs")),
};
const drift = Object.entries(blocks).filter(([, render]) => render() !== html).map(([name]) => name);
if (drift.length) {
  console.log(`DRIFT: ${drift.join(", ")}`);
  process.exit(1);
}
console.log(`OK: ${Object.keys(blocks).length} 個內嵌區塊與 lib 一致`);

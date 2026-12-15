// 以 Vite（Rollup）把 src/ 打包為單一內嵌腳本，嵌入 src/index.html 後輸出 spi-spc.html（單一離線 HTML）。
// 用法：node tools/build-spa.mjs            → 寫入 spi-spc.html
//       node tools/build-spa.mjs --check    → 與現有 spi-spc.html 比對，不同則非零退出（取代 tools/check-sync.mjs）
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { formatAiProvidersMetaObjectLiteral } from "../lib/ai-providers.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VIRTUAL = "virtual:ai-providers-meta";

/** AI 服務商型錄：建置時由 lib/ai-providers.mjs 產生物件字面值（與原內嵌區塊逐字相同） */
export const aiProvidersMetaPlugin = {
  name: "spi-ai-providers-meta",
  resolveId(id) { return id === VIRTUAL ? "\0" + VIRTUAL : null; },
  load(id) { return id === "\0" + VIRTUAL ? `export default ${formatAiProvidersMetaObjectLiteral()};` : null; },
};

/** minify：只用於部署產物（dist／離線版）。只壓空白、註解與語法，不改識別字名稱（行為與除錯堆疊維持原樣）。 */
export async function bundleApp(entry = join(root, "src", "main.mjs"), { minify = false } = {}) {
  const out = await build({
    root,
    configFile: false,
    logLevel: "warn",
    plugins: [aiProvidersMetaPlugin],
    esbuild: minify ? { minifyIdentifiers: false, legalComments: "none" } : undefined,
    build: {
      write: false,
      minify: minify ? "esbuild" : false,
      target: "esnext",
      lib: { entry, formats: ["iife"], name: "SPI", fileName: "app" },
      rollupOptions: { output: { indent: false } }, // 不縮排：既有測試以 "\nfunction ..." 定位原始碼
    },
  });
  const res = Array.isArray(out) ? out[0] : out;
  const chunk = res.output.find((o) => o.type === "chunk");
  if (!chunk) throw new Error("Vite 沒有輸出腳本");
  return chunk.code;
}

export async function renderHtml(entry, opts = {}) {
  const tpl = await readFile(join(root, "src", "index.html"), "utf8");
  const marker = "/*@APP_SCRIPT@*/";
  if (tpl.split(marker).length !== 2) throw new Error("src/index.html 的 @APP_SCRIPT 標記應恰好 1 個");
  const code = (await bundleApp(entry, opts)).replace(/<\/script/gi, "<\\/script");
  return tpl.replace(marker, () => "\n" + code.trim() + "\n");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const html = await renderHtml();
  const target = join(root, "spi-spc.html");
  if (process.argv.includes("--check")) {
    const cur = await readFile(target, "utf8").catch(() => "");
    const lf = (t) => t.replace(/\r\n/g, "\n"); // Windows autocrlf 檢出為 CRLF 時，只比內容不比換行
    if (lf(cur) !== lf(html)) { console.log("DRIFT: spi-spc.html 與 src/ 的建置結果不同；請執行 node tools/build-spa.mjs"); process.exit(1); }
    console.log("OK: spi-spc.html 與 src/ 建置結果一致");
  } else {
    await writeFile(target, html);
    console.log(`spi-spc.html 已由 src/ 建置（${Buffer.byteLength(html)} bytes）`);
  }
}

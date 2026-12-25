// 把 src/next/main.tsx（React＋TypeScript）打包成單一離線 HTML；正式站、離線版與測試共用。
// 用法：node tools/build-next.mjs                 → 寫入 .build/spi-spc-next.html
//       node tools/build-next.mjs --out <path>    → 寫到指定位置
// 只寫到 .build/，不影響正式站（部署產物由 tools/build-cloudflare.mjs 產生）。
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { aiProvidersMetaPlugin } from "./ai-meta-plugin.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export async function renderNextHtml(opts = {}) {
  return (await renderNextBundle(opts)).html;
}

/** 新版面首頁與打包進去的模組清單（發布檢查用 modules 掃本專案自己的原始碼，不掃第三方套件） */
export async function renderNextBundle({ minify = true, entry = join(root, "src", "next", "main.tsx") } = {}) {
  const out = await build({
    root,
    configFile: false,
    logLevel: "warn",
    plugins: [aiProvidersMetaPlugin],
    define: { "process.env.NODE_ENV": JSON.stringify(minify ? "production" : "development") },
    esbuild: { jsx: "automatic", ...(minify ? { minifyIdentifiers: false, legalComments: "none" } : {}) },
    build: {
      write: false,
      minify: minify ? "esbuild" : false,
      target: "es2022",
      lib: { entry, formats: ["iife"], name: "SPI_NEXT", fileName: "next" },
    },
  });
  const res = Array.isArray(out) ? out[0] : out;
  const chunk = res.output.find((o) => o.type === "chunk");
  if (!chunk) throw new Error("Vite 沒有輸出腳本");
  const tpl = await readFile(join(root, "src", "next", "index.html"), "utf8");
  const marker = "/*@APP_SCRIPT@*/";
  if (tpl.split(marker).length !== 2) throw new Error("src/next/index.html 的 @APP_SCRIPT 標記應恰好 1 個");
  const code = chunk.code.replace(/<\/script/gi, "<\\/script");
  // 版本號取自 lib/version.mjs（與舊版主畫面同一個來源）；更新時間由 tools/build-cloudflare.mjs 部署時注入
  const { APP_VERSION } = await import("../lib/version.mjs");
  if (tpl.split("@APP_VERSION@").length !== 2) throw new Error("src/next/index.html 的 @APP_VERSION@ 標記應恰好 1 個");
  const html = tpl.replace("@APP_VERSION@", APP_VERSION).replace(marker, () => "\n" + code.trim() + "\n");
  return { html, modules: Object.keys(chunk.modules || {}) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--out");
  const target = i > 0 && process.argv[i + 1] ? resolve(process.argv[i + 1]) : join(root, ".build", "spi-spc-next.html");
  const html = await renderNextHtml();
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html);
  console.log(`新版面預覽已建置：${target}（${Buffer.byteLength(html)} bytes）`);
}

// 測試用：把 src/next/engine.mjs 以 Vite 打包成一個 ES 模組再載入，讓測試可以直接呼叫新版面的計算函式
// （engine.mjs 匯入 virtual:ai-providers-meta，Node 不能直接 import）。共用一個 JSDOM 視窗提供舊模組要的 window／document。
import { build } from "vite";
import { writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import { cachedText } from "./_bundle-cache.mjs";
import { aiProvidersMetaPlugin } from "../tools/ai-meta-plugin.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let ENGINE = null;
export function loadEngine() {
  if (ENGINE) return ENGINE;
  ENGINE = (async () => {
    const code = await cachedText("engine.mjs", async () => {
    const out = await build({
      root, configFile: false, logLevel: "warn", plugins: [aiProvidersMetaPlugin],
      build: { write: false, minify: false, target: "es2022", lib: { entry: join(root, "src", "next", "engine.mjs"), formats: ["es"], fileName: "engine" } },
    });
    const res = Array.isArray(out) ? out[0] : out;
    return res.output.find((o) => o.type === "chunk").code;
    });
    const dir = await mkdtemp(join(tmpdir(), "spi-engine-"));
    const file = join(dir, "engine.mjs");
    await writeFile(file, code);
    const dom = new JSDOM('<!doctype html><b id="appVer">v</b><b id="appBuilt"></b>', { url: "https://engine.test/", pretendToBeVisual: true });
    for (const k of ["window", "document", "navigator", "location", "localStorage", "sessionStorage", "HTMLElement", "Node", "getComputedStyle", "requestAnimationFrame"]) if (!(k in globalThis)) globalThis[k] = dom.window[k];
    return import(pathToFileURL(file).href);
  })();
  return ENGINE;
}

// 將 lib/import-schema.mjs 同步進 spi-spc.html（移除行首 export，名稱維持頁面全域）
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const htmlPath = join(root, "spi-spc.html");
const libPath = join(root, "lib", "import-schema.mjs");

export const START = "/* @import-schema START */";
export const END = "/* @import-schema END */";

/** 把模組原文套進頁面的標記區塊，回傳新頁面內容 */
export function renderImportSchema(html, lib) {
  const a = html.indexOf(START), b = html.indexOf(END);
  if (a < 0 || b < 0) throw new Error("spi-spc.html 缺少 @import-schema 標記");
  const body = lib.replace(/\r\n/g, "\n").replace(/^export /gm, "").trim();
  const nl = html.includes("\r\n") ? "\r\n" : "\n";
  const block = `${START}\n${body}\n${END}`.replace(/\n/g, nl);
  return html.slice(0, a) + block + html.slice(b + END.length);
}

export async function syncImportSchema() {
  const [lib, html] = await Promise.all([readFile(libPath, "utf8"), readFile(htmlPath, "utf8")]);
  const next = renderImportSchema(html, lib);
  if (next !== html) await writeFile(htmlPath, next);
  return { changed: next !== html };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { changed } = await syncImportSchema();
  console.log(`${changed ? "Synced" : "Unchanged"} import-schema in spi-spc.html`);
}

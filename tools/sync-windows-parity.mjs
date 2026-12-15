import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const htmlPath = join(root, "spi-spc.html");
const libPath = join(root, "lib", "windows-parity.mjs");

const START = "/* @windows-parity START */";
const END = "/* @windows-parity END */";

function stripModuleExports(src) {
  return src
    .replace(/^export const /gm, "const ")
    .replace(/^export function /gm, "function ")
    .replace(/^export \{[\s\S]*?\};?\s*$/m, "");
}

/** 純函式：回傳同步後的 HTML，不寫檔（tools/check-sync.mjs 共用） */
export function renderWindowsParity(html, lib) {
  if (!html.includes(START) || !html.includes(END)) {
    throw new Error("spi-spc.html 缺少 @windows-parity 標記");
  }
  const body = stripModuleExports(lib).trim();
  const block = `${START}\n${body}\n${END}`;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return { next: html.replace(new RegExp(`${esc(START)}[\\s\\S]*?${esc(END)}`), () => block), bytes: Buffer.byteLength(body) };
}

export async function syncWindowsParity() {
  const lib = await readFile(libPath, "utf8");
  const html = await readFile(htmlPath, "utf8");
  const { next, bytes } = renderWindowsParity(html, lib);
  if (next !== html) await writeFile(htmlPath, next);
  return { bytes, changed: next !== html };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { bytes, changed } = await syncWindowsParity();
  console.log(`${changed ? "Synced" : "Unchanged"} windows-parity in spi-spc.html (${bytes} bytes)`);
}

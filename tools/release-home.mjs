// 發布檢查用：建置實際部署的首頁（與 tools/build-cloudflare.mjs 同一個 renderNextHtml，minify 相同），
// 寫到 .build/release-home.html，並列出打包進首頁的本專案原始碼（不含 node_modules 與虛擬模組）。
// 用法：node tools/release-home.mjs → stdout 一行 JSON { file, modules }
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { renderNextBundle } from "./build-next.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { html, modules } = await renderNextBundle({ minify: true });
const file = join(".build", "release-home.html");
await mkdir(join(root, ".build"), { recursive: true });
await writeFile(join(root, file), html);
// Vite 的模組 id 一律用「/」，Windows 的 root 是「\」：兩邊都換成「/」再比對（CI 跑在 windows-latest）
const slash = (p) => p.split(sep).join("/").replace(/\\/g, "/");
const rootS = slash(root).toLowerCase() + "/";
const own = [...new Set(modules
  .map((id) => slash(id.split("?")[0]))
  .filter((id) => !id.startsWith("\0") && !id.includes("/node_modules/") && id.toLowerCase().startsWith(rootS))
  .map((id) => id.slice(rootS.length)))].sort();
console.log(JSON.stringify({ file: file.split(sep).join("/"), modules: own }));

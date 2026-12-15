// 測試用頁面：與正式頁面同一份 src/index.html，但入口換成 tests/_entry.mjs（攤平成 window.SPI_MODULES）。
// 輸出 .build/spi-spc.test.html（已被 .gitignore 排除）。由 tests/_load.js 在來源較新時同步呼叫。
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderHtml } from "../tools/build-spa.mjs";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, ".build", "spi-spc.test.html");
await mkdir(dirname(out), { recursive: true });
await writeFile(out, await renderHtml(join(root, "tests", "_entry.mjs")));
console.log(out);

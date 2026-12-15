// 測試用頁面：與正式頁面同一份 src/index.html，但入口換成 tests/_entry.mjs（攤平成 window.SPI_MODULES）。
// 輸出 .build/spi-spc.test.html（已被 .gitignore 排除）。由 tests/_load.js 在來源較新時同步呼叫。
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderHtml } from "../tools/build-spa.mjs";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// SPI_TEST_MINIFY=1：頁面測試改用壓縮後的打包（驗證部署產物的行為；讀原始碼文字的測試在這個模式不適用）
const minify = process.env.SPI_TEST_MINIFY === "1";
const out = join(root, ".build", minify ? "spi-spc.test.min.html" : "spi-spc.test.html");
await mkdir(dirname(out), { recursive: true });
await writeFile(out, await renderHtml(join(root, "tests", "_entry.mjs"), { minify }));
console.log(out);

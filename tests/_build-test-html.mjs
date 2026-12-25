// 測試用頁面：新版面首頁的樣式與版本標記，加上 tests/_entry.mjs（把共用模組攤平成 window.SPI_MODULES），不掛 React 畫面。
// 輸出 .build/spi-spc.test.html（已被 .gitignore 排除）。由 tests/_load.js 在來源較新時同步呼叫。
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderNextHtml } from "../tools/build-next.mjs";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, ".build", "spi-spc.test.html");
await mkdir(dirname(out), { recursive: true });
await writeFile(out, await renderNextHtml({ entry: join(root, "tests", "_entry.mjs"), minify: false }));
console.log(out);

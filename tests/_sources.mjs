// 需要直接讀原始碼文字的檢查用：首頁各頁面、問題偵測各階段分成多個檔案，這裡依畫面／執行順序接起來。
// 清單漏列時 tests/slop-guards.test.mjs 會失敗，不會有檔案悄悄不被檢查。
import { readFileSync } from "node:fs";
const join = (dir, files) => files.map((f) => readFileSync(new URL(`../src/${dir}/${f}`, import.meta.url), "utf8")).join("\n");
export const PAGE_FILES = ["App.tsx", "run-state.ts", "load-page.tsx", "scope-bar.tsx", "overview-page.tsx", "report-page.tsx", "item-page.tsx", "diag-cards.tsx", "control-chart.tsx", "detail-page.tsx", "relations-page.tsx"];
export const DETECT_FILES = ["issues-stats.mjs", "stats-table.mjs", "issues-scan.mjs", "nonnormal.mjs", "process-signs.mjs", "issue-cases.mjs", "detect-setup.mjs", "detect-boards.mjs", "detect-trend.mjs", "detect-process.mjs", "detect-features.mjs", "detect-verdict.mjs", "issues.mjs"];
export const pagesSource = () => join("next", PAGE_FILES);
export const detectSource = () => join("core", DETECT_FILES);

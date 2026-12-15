# P1-2／P1-3 結構重整進度（Vite＋ES modules）

分支：`claude/p1-restructure`（自 `claude/p0-fixes` 3092870）。原則：每階段行為不變、可獨立回退；階段間以 `tests/fixtures/baseline-p1-2.json` 逐項比對。

## 驗收基準
- `node tools/gen-baseline.mjs --check tests/fixtures/baseline-p1-2.json` 輸出 `BASELINE IDENTICAL`（analyze、X̄-S、X̄-R、I-MR、Cpk、detectIssues、dfmTable、T²、compareRuns；數值逐位元相同）。
- 基準以 3092870 的原始 `spi-spc.html` 產生（經 vm 沙箱載入核心）。產生器以 `Object.prototype.toString` 辨識 Map／Set，避免 vm 跨 realm 的 `instanceof` 失效。

## 階段 1（完成）：Vite 建置＋核心／介面抽成模組
- `src/core/core.mjs`：原 `<script id="core">`，逐字搬出；`lib/windows-parity.mjs`、`lib/spi-stats-ext.mjs`、`lib/import-schema.mjs`、`lib/gerber-pads.mjs`（`import * as GERBER`）改由 `import` 取得，不再內嵌副本。移除 `module.exports`，改為 ES `export`。
- `src/ui/app.mjs`：原第二個 `<script>`（介面主程式）逐字搬出，所用核心名稱以明確 `import` 列出；`AI_PROVIDERS_META` 由建置時的虛擬模組 `virtual:ai-providers-meta` 產生（內容與原內嵌區塊逐字相同，不在執行期求值）。
- `src/index.html`：標記與樣式；`tools/build-spa.mjs` 以 Vite（Rollup，`minify:false`、`target:esnext`，原始碼文字不重排）打包成單一 IIFE，嵌回 `spi-spc.html`。`spi-spc.html` 仍是提交的單一離線 HTML，由 `node tools/build-spa.mjs` 產生；`node tools/build-spa.mjs --check`（`npm run check:spa`）取代 `tools/check-sync.mjs`。
- `npm run build:cloudflare` 先建置 `spi-spc.html` 再輸出 `dist/`；Cloudflare build command 不變（`npm ci && npm run build:cloudflare`）。
- `src/legacy-globals.mjs`：**過渡層**，把核心名稱以 getter 掛回 `window`，讓既有 jsdom 測試的 `w.eval("名稱")` 繼續可用。階段 4 移除。
- 移除：`tools/check-sync.mjs`、`tools/sync-*.mjs`（5 支）、`tools/patch-nav-js.mjs`、`tools/patch-nav-taxonomy.mjs`。
- `tests/_load.js` 的 `loadCore()` 改為 `require("../src/core/core.mjs")`（取代 vm 沙箱）。
- 修正：`lib/spi-stats-ext.mjs` 的 `_extStrokeNorm` 原為內嵌時才可見的私有函式，核心有使用；加上 `export`。

### 階段 1 驗證（實際執行）
- `node tools/gen-baseline.mjs --check tests/fixtures/baseline-p1-2.json` → `BASELINE IDENTICAL`。
- `npm test`：773 項，767 通過、5 略過、1 失敗；失敗者為 `ui-gate-ci skips when check says not triggered`（`spi-spc.html` 有變動且尚無有效 UI 關卡結果，流程狀態）。
- `npm run build:cloudflare` 通過，`wrangler deploy --dry-run` 通過；`dist/index.html` gzip 472,584 bytes（階段 1 未精簡程式碼，P1-3 另案）。
- 離線版（`buildOffline`）以 Chromium 在 `offline: true` 下開啟：無頁面錯誤、無失敗請求，`#btnSample` 載入內建範例 2900 列並可切到問題頁。曾發現離線打包的錨點 `<script id="core">` 落入註解而產生壞腳本（現改為 `<script id="app">`，並由 `tests/offline-build.test.mjs` 檢查每個內嵌腳本語法）。
- NOT VERIFIED：`npm run verify:ui` 的 UI 矩陣與視覺基準、`test:slow`、iPhone 實機、正式站。

## 階段 2（完成）：核心依主題拆模組
- `src/core/core.mjs` 變為入口（桶檔），`export *` 各模組，對外名稱與拆分前相同（UI、測試、legacy-globals 不用改）。
- `core/`（純統計與偵測）：`stats-base`、`analyze`、`advanced`、`issues`（問題偵測引擎，約 2,000 行）、`failure-modes`、`runs-compare`、`dfm`、`aoi`、`doe`、`grr`、`spatial`。
- `domain/`（資料與流程）：`state`（S、METRICS、規格、鋼板）、`scope`（分析範圍）、`import`（CSV 與欄位對應，欄位定義沿用 `lib/import-schema.mjs`）、`sample-data`、`layout-gerber`、`export`（CSV／XLSX／Markdown 匯出）。
- 以 AST 自動切分：依原檔行段分配頂層陳述式，匯入／匯出清單由程式產生；已確認沒有跨模組對匯入名稱的賦值。頂層的 `SPI_TEST_HOOK` 掛鉤與 `loadSpiKbRules()` 呼叫留在入口。
- 模組間仍有函式層級的循環匯入（例如 `stats-base` 的規則載入用到 `S`、`f`）。入口先 `import "./issues.mjs"` 固定求值順序，否則 `issues` 的頂層常數 `ROBZ_A1` 會在 `Phi` 初始化前執行。階段 3 前需把循環拆開（把 `loadSpiKbRules` 等移出 `stats-base`）。

### 階段 2 驗證（實際執行）
- 基準：`BASELINE IDENTICAL`；`node tools/build-spa.mjs --check` 一致。
- `npm test`：773 項，767 通過、5 略過、1 失敗（同樣是 `ui-gate-ci` 流程狀態）。
- 離線 HTML 在 Chromium `offline: true` 下開啟：無頁面錯誤，範例 2900 列載入、可切到問題頁。
- NOT VERIFIED：`verify:ui` 矩陣、視覺基準、`test:slow`、iPhone、正式站。

## 後續階段（未做）
- 階段 3：`src/ui/app.mjs`（約 10,500 行單一閉包）拆為 `ui/` 與 `render/`；需先整理閉包內共用狀態。
- 階段 4：測試改為直接匯入模組、移除 `window.SPI_TEST_HOOK` 與 `src/legacy-globals.mjs`；約 200 處 `w.eval` 改寫。
- P1-3：three.js、jsPDF 在網站版已是依需要載入（`ensureThree()`、jsPDF 載入器）；首頁 HTML gzip 的減量須靠精簡／壓縮程式碼或延後載入 Chart.js，另案決定。

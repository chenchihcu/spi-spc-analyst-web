---
paths:
  - "src/**"
  - "lib/**"
  - "tests/**"
  - "tools/**"
  - "spi-spc.html"
---

# 測試環境

> `AGENTS.md` 同名段落的細節正本。修改規則改這裡，底線摘要在 `AGENTS.md`。

- **跨行 regex、多行字串替換與子行程測試輸出解析**：開發環境為 macOS（LF 檢出）；歷史上曾在 Windows 以 `core.autocrlf=true` 檢出為 CRLF，工具與測試仍須容忍兩種換行。跨行 regex 一律寫 `\r?\n`；對原碼做多行字串替換（如 `mutation-check.mjs`）須對齊檔案的換行符號；以子行程呼叫 `node --test` 並解析 `# fail`／`not ok` 時，必須傳入 `--test-reporter=tap`（Node 24 預設 `spec` reporter 不輸出 `# fail`）。
  - 檢查：`npm test` 與 `node tools/mutation-check.mjs` 在 macOS 本機與 CI 皆通過。
  - 出處：v10.3.2（版面測試 CRLF 失敗）；PR #180（v10.33.0，2026-11-15，`mutation-check.mjs` 因 CRLF 與 Node 24 預設 reporter 將失敗誤判為綠燈）。
- **SPA 啟動路徑完整性**：修改 `analyze()`、`loadExample()` 或頂層計算邏輯時，不可遺漏區域變數宣告或造成執行期例外；頁面初始化失敗會讓測試頁面的入口 `tests/_entry.mjs` 沒有填入 `window.SPI_MODULES`，後續測試連鎖失敗。正式程式（`src/`、`spi-spc.html`）不含測試掛鉤，不得重新加入 `window.SPI_TEST_HOOK` 或 `module.exports`；測試要用的名稱由 `tests/_entry.mjs` 以模組匯入提供。
  - 檢查：先跑 `node --test tests/ui.smoke.test.js`；`grep SPI_TEST_HOOK spi-spc.html src -r` 必須為空。
  - 出處：步驟 14 除錯紀錄（2026-10-17）；P1-2 階段 4（2026-12-15）移除正式程式內的測試掛鉤。
- **原始碼在 `src/`，`spi-spc.html` 是建置產物**：改程式一律改 `src/`（`core/` 純統計、`domain/` 資料與流程、`ui/` 互動、`render/` 各分頁繪圖），再執行 `node tools/build-spa.mjs` 重新產生並一併提交 `spi-spc.html`；`node tools/build-spa.mjs --check`（release-check 的 sync 關卡）會擋下兩者不一致。`lib/*.mjs` 由 `src/` 直接匯入，不再有內嵌副本或 `tools/sync-*.mjs`。部署產物（`dist/`、離線版）由 `build:cloudflare`／`build:offline` 從 `src/` 重新打包並壓縮，首頁 gzip 上限見 `tests/home-size.test.mjs`。頁面測試用的建置在 `.build/`，由 `tests/_load.js` 自動重建。
  - 模組載入陷阱：頂層常數若在載入時就會被別的模組讀取，必須放在無依賴的 `src/next/dom.mjs`（否則循環匯入會造成 TDZ 錯誤）。細節與交接見 `docs/spec-p1-restructure.md`。
  - 檢查：`node tools/build-spa.mjs --check`、`node tools/gen-baseline.mjs --check tests/fixtures/baseline-p1-2.json`（統計輸出逐位元一致）、`node tools/mutation-check.mjs`。
  - 舊版主畫面已於 v10.63.0 移除（最後含舊版的 main 是 commit `a01cbf8`，v10.62.0，可用 `git checkout a01cbf8` 取回）：正式站與離線版都只有新版面（`src/next`），舊網址 `/classic`、`/spi-spc.html` 由 Worker 轉到首頁。`spi-spc.html` 仍由 `src/` 建置並提交，只供共用模組（`src/ui`、`src/render`）與新舊數字一致性測試使用，不部署。發布檢查（`tools/release-check.js`）的版本、除錯殘留、鎖版與無障礙掃描對象是部署首頁：`tools/release-home.mjs` 以 `build:cloudflare` 同一個 `renderNextHtml` 建置 `.build/release-home.html`，除錯殘留只掃打包進首頁的本專案原始碼；README 主頁籤數與名稱對照 `src/next/App.tsx` 的 `LAYERS`（健檢 H4，v10.95.0）。新版面需要的功能一律從共用模組抽出函式呼叫，不在新版面另寫一份計算。
  - 出處：P1-2／P1-3（2026-12-15）。
  - 檢查：先跑 `node --test tests/ui.smoke.test.js`。
  - 出處：步驟 14 除錯紀錄（2026-10-17）。
- **VM 沙箱二進位物件與跨 Realm 陣列斷言**：`tests/_load.js` 的 `loadCore()` 沙箱需提供 `TextEncoder`、`TextDecoder`、`Uint8Array`、`DataView`、`ArrayBuffer`。`loadCore()` 函式回傳之陣列帶有 VM realm `Array.prototype`，在測試中以 `assert.deepStrictEqual` 與宿主陣列字面量比對前，須先以 `Array.from(...)` 轉為宿主陣列。
  - 檢查：`node --test tests/step14.test.mjs tests/reverse-traceability-5000.test.mjs` 通過。
  - 出處：步驟 14 M-20 OpenXML 匯出除錯紀錄（2026-10-17）；PR #180（v10.33.0，2026-11-15，VM 陣列跨 realm `deepStrictEqual` 失敗）。
- **非同步測試不用固定休眠**：等待 IndexedDB 交易或非同步 DOM 渲染時，用帶逾時的條件輪詢，不用 `await setTimeout(200)` 之類的固定等待。
  - 檢查：測試中等待非同步狀態處皆為條件輪詢。
  - 出處：步驟 6 除錯紀錄（2026-10-17）。
- **build 產物守衛**：`dist/` 只能有 `tools/build-cloudflare.mjs` 允許的檔案，暫存腳本不要放進 `dist/`。
  - 檢查：`npm run build:cloudflare` 不出現 `Unexpected deploy asset`。
- **SPA 多腳本區塊全域變數跨閉包讀取守衛**：在 `<script id="core">`（匯出核心、計算邏輯）存取全域版本或狀態時，不可假定第二個 `<script>` IIFE 閉包內的 `APP` 物件已完成宣告。讀取處必須優先採用安全回退架構（優先讀取 DOM `#appVer` / `#appBuilt`，次之讀取全域 `APP`），確保在 Node.js 沙箱（`_load.js`）與瀏覽器獨立匯出時均能取得正確版本。
  - 檢查：`node --test tests/spi-audit-fixes.test.mjs` issuesMd 匯出與版本更新時間整合測試通過。
  - 出處：v10.14.3（2026-11-09，issuesMd 跨閉包讀取失敗致版本號空白）。

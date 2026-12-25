# M10 分析移 Web Worker：路徑盤點與基準（健檢階段 2-1）

- 日期：2026-12-24，基準版本 v10.127.0
- 本文件只做盤點與量測，不搬程式。2-2 依此邊界實作，2-3 做降級與進度。
- 量測工具：`node tools/worker-baseline.mjs`（手動執行，不進產物、不進 CI）
- 正確性快照：`tests/fixtures/worker-baseline.json`，`node tools/worker-baseline.mjs --check tests/fixtures/worker-baseline.json`

## 分析路徑盤點

### 新版（正式站，src/next）
- 入口：`src/next/App.tsx` 以 `useMemo` 同步呼叫 `src/next/engine.mjs` 的 compute* 函式（computeView／computeItem／computeDetail／computeRelations／computeCompare 等，App.tsx:101-137），render 期間執行，算完才繪製。
- engine 的每個 compute* 以 `isolated()` 借用共用狀態 S：`setScope(run, scope, extra)` 把回合設定與範圍內量測列寫入 S，再呼叫統計核心 `analyze(S)`／`detectIssues(S)`／`buildStatsData(S)`，最後由 `src/app/*.mts` 整理成畫面形狀（engine.mjs:429-560、891-921）。
- 快取已存在：analyze 量測層 LRU 8 組（`src/core/analyze.mjs` AN_STORE，key 含規格簽章＋metric＋group＋comp）；detectIssues 依 rows＋設定簽章快取（engine.mjs DETECT，最多 8 組）；runFacts 以 WeakMap 快取。切回看過的設定很快，冷算與切新量測項目才是阻塞來源。
- 同步阻塞點：computeView = analyze + detectIssues + buildOverview；切換範圍／群組／量測項目／回合都會觸發。detectIssues 有設定簽章快取，改規格／鋼板／開孔設定才重算。

### 舊版（src/ui，已退役但模組仍被新版共用）
- `src/ui/shell.mjs` 已有 detWorker：資料超過 2 萬筆（WORKER_MIN）時 detectIssues 送背景執行緒，含 11 階段進度回呼、精簡 payload（detState 略過大型欄位）、結果快取、失敗改回同步；同一 Worker 也預算其他量測項目的 analyze（anWork 打包／anUnpack 還原，`src/core/analyze.mjs`）。
- 但舊版主畫面已於 v10.63.0 移除，正式站只有新版面，detWorker 不在新版呼叫鏈上。新版目前完全沒有 Worker。
- 2-2 可借用：detState 精簡 payload、anWork/anUnpack 打包格式、進度回呼（detectIssues 的 onStage 已存在，11 階段）、世代編號防競態（genOf）、失敗降級同步的模式。不可直接沿用：detWorker 以 `document.getElementById("core").textContent` 組 Worker 原始碼，新版產物沒有該 script 區塊，需改以建置工具打包 Worker 入口。

### 輸入／輸出與副作用
- 統計核心 `src/core/` 為純計算：無 document／window／localStorage／fetch（grep 查證）。輸入是狀態物件 st（rows 量測列陣列＋specs／stencil／step／aperture 等設定），輸出為一般物件／陣列／Map／Set，可結構化複製。
- 副作用：analyze 與 detectIssues 會就地改寫每列的 `hpct` 欄位。移 Worker 後主執行緒的 rows 不會被改寫，依賴 hpct 的讀取端（3D、匯出）須確認改讀 Worker 回傳值或在主執行緒補算，這是 2-2 的主要正確性風險。
- analyze 輸出含列物件參照（rows／defRows）與延遲欄位（lazy getter：nonNormal／pauseDecay／printerCorr／spatialAutocorr）。直接 postMessage 會複製整份列且 getter 會被求值；舊版 anWork 已解決：列改索引、延遲欄位先算好，2-2 沿用此打包。
- 必須留在主執行緒：React render 與 DOM、localStorage 設定、IndexedDB／雲端紀錄、3D（view3d）與 PDF 產生、AI 串流。適合移 Worker：analyze、detectIssues、buildStatsData 及 engine compute* 內的純計算段（src/app 整理形狀可隨 Worker 回傳或留主執行緒，2-2 依回傳大小決定）。

### 建議邊界（2-2）
- Worker 入口打包 `src/core/core.mjs`，訊息比照舊版：load（傳 rows＋設定，世代編號）→ analyze／detect（傳設定差異）→ 回傳 anWork 打包結果／問題清單＋進度。
- 門檻沿用舊版 2 萬筆：以下維持同步（避免小資料的傳輸成本），以上走 Worker；Worker 不可用或失敗降級同步（2-3）。
- rows 只在 load 時傳一次並留在 Worker，之後只傳設定差異，避免每次操作複製約 9.5 MB。

## 基準量測（本機 Node，非瀏覽器）

環境：Node v24.22.1／linux x64，中位數（冷算 3 輪、熱算 5 輪）。資料為範例板合成的三種約 4.7 萬筆形狀（與 tools/bench-large.mjs 相同合成方式）。瀏覽器實測未驗證，正式站裝置數字待 2-2 後以 ?perf=1 或實機量測。

| 形狀 | 筆數 | analyze 冷 | analyze 熱（快取） | 切量測項目（首次） | detectIssues | buildStatsData | structuredClone rows | rows JSON |
|---|---|---|---|---|---|---|---|---|
| 24 板 × 1986 焊墊 | 47,664 | 242 ms | 9 ms | 238 ms | 1,096 ms | 170 ms | 161 ms | 9,572 KB |
| 100 板 × 477 焊墊 | 47,700 | 249 ms | 4 ms | 204 ms | 1,085 ms | 144 ms | 151 ms | 9,547 KB |
| 410 板 × 116 焊墊 | 47,560 | 175 ms | 3 ms | 179 ms | 1,050 ms | 128 ms | 150 ms | 9,488 KB |

判讀：
- computeView 冷阻塞 ≈ analyze 冷 + detectIssues ≈ 1.2–1.3 秒（Node）；瀏覽器通常更慢，期間畫面凍結、輸入無回應。
- detectIssues 佔阻塞約八成，是 2-2 第一優先；analyze 冷算與切量測項目約 0.2 秒，次之。
- structuredClone 整份 rows 約 150–160 ms：每次操作都傳 rows 會吃掉大半收益，必須 load 一次、之後傳設定差異。
- 熱快取已在 10 ms 內，Worker 化不應破壞既有快取語意（結果逐位元相同）。

## 正確性基準

`tests/fixtures/worker-baseline.json`：內建範例（2,900 筆）與三種大形狀，各記錄 analyze（不含 rows 參照）／detectIssues／buildStatsData 輸出序列化後的 SHA-256。序列化規則與 tools/gen-baseline.mjs 相同（NaN／Infinity／-0／Map／Set 帶標記）。
- CI：`tests/worker-baseline.test.mjs` 只比對內建範例（約 0.6 秒）。
- 2-2 驗收：`node tools/worker-baseline.mjs --check tests/fixtures/worker-baseline.json` 全形狀 IDENTICAL，且 Worker 路徑輸出與同步路徑逐位元相同。

## 完成後的架構（2026-12-25）

2-2（#326）只搬了問題偵測；其餘統計與讀檔由這一版搬完。上面的盤點保留當時的內容。

| 檔案 | 工作 |
|---|---|
| `src/next/engine-calc.mjs` | 全部 compute* 計算。不碰畫面、不讀網路，主執行緒與背景執行緒跑同一份 |
| `src/next/engine-read.mjs` | 量測檔位元組 → 量測列 |
| `src/next/calc-worker.mjs`、`calc-host.mjs` | 背景執行緒入口與訊息處理（測試直接用 calc-host） |
| `src/next/calc-client.mjs` | 主執行緒端：排隊、取消、逾時與降級 |
| `src/next/use-calc.tsx` | 畫面取得結果的方式：2 萬筆以下直接計算，超過送背景 |
| `src/render/issues.mjs` | 範圍內的問題與主數字（v10.154.0 起只剩純計算），主執行緒與背景共用 |

規則：
- 新增畫面要用的統計，寫在 `engine-calc.mjs`，畫面以 `useCalcs`／`useCalc` 取得，不在元件裡直接呼叫。
- `engine-calc.mjs` 與它匯入的模組不得讀 `document`、`window` 或網路，否則背景會失敗並降級成同步計算。
- 背景執行緒跑的就是首頁那一段程式（`calc-client.mjs` 以 blob 啟動，`main.tsx` 沒有 `document` 時只啟動計算），所以全部前端模組在載入時（函式以外）都不得直接用 `document`、`window`。
- 量測列每份只送一次，留在背景，最多三份；之後只送回合設定。背景讀的檔案直接留在背景，不重送。
- 同一頁的計算整組算完才一起換上，不混用新舊數字；等待時標示計算中。

仍在主執行緒：匯出、3D 模擬與 AI 送出前的整理（使用者按下時才做，問題清單沿用背景結果）、`.xlsx` 解析（需要瀏覽器的 DOMParser）、2 萬筆以下的計算。

檢查：`tests/calc-worker.test.mjs`（逐項比對背景與同步結果）、`tests/calc-worker-ui.test.mjs`（計算中可換頁、不混用新舊數字）、`tools/ui-responsiveness.mjs`（真的瀏覽器量每一步畫面最久多久沒反應，CI 執行）。

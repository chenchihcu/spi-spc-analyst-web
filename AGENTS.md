# SPI·SPC 分析台 — 專案規則（正本）

本檔是本專案規則的單一正本；「發布與部署」與「測試環境」的細節正本在 `.claude/rules/`，需要時才讀。`CLAUDE.md` 與 `GEMINI.md` 以匯入方式讀取本檔，不另存副本。
iPhone／行動版 Web UI/UX 標準見 `APPLE_IPHONE_WEB_UI_UX_STANDARD.md`（`GEMINI.md` 入口）。

## 發布與部署

**動手前先完整讀過 `.claude/rules/release.md`**：commit、push、開或合併 PR、處理合併衝突、套用 migration、部署、正式站驗證，以及回報上述任何狀態之前。同一工作階段已讀過且內容仍在上下文時不重讀；讀不到就停下回報，不憑記憶執行。

以下底線隨時有效，細節、檢查與停止條件以該檔為準：

- 合併到 `main` 就會觸發正式發布；推送／合併授權依本次使用者指示與 `website-ship.md`，本檔不新增授權。
- PR 含 `cloudflare/migrations/*` 時，先確認遠端 migration 已套用才合併；套用須經使用者核准。
- GitHub `Test & Build` 在 PR 最新 commit 上成功前不合併，不以本機測試代替。
- 開出 PR 後持續追蹤 GitHub Checks（不中途交回等待），遇紅燈自行修復重推。合併閘門（見「驗證閘門」第 5、6 道）：須依第 6 道取得正式通過（高風險 Claude Code＋醫電都通過、非高風險一位即可、作者自審不算）且 exact-head CI（test＋responsiveness）雙綠才可合併；有條件通過≠正式通過，head 變更（rebase、新 push）後舊正式通過與舊 CI 綠自動失效，須重跑 CI 並增量重審。不得僅因 CI 全綠自動合併；合併後依部署後閘門驗證正式站（停止條件見 `.claude/rules/release.md`）。
- dry-run、推送成功、登入頁版本或未登入的 401，都不能當成「已部署」或「資料庫路徑已驗證」。
- 不以空提交、改連線設定或手動 `wrangler deploy` 繞過受阻的發布。

## 資料庫與雲端架構

- 新的量測、座標與規格紀錄只寫入 Cloudflare D1＋R2。未登入或離線時 `RecDB.create` 直接拋錯（fail-closed），不得重新引入本機寫入回退。既有的瀏覽器 IndexedDB 舊資料（`LocalRec`）只供查閱。
  - 檢查：`RecDB.create` 在 `mode!=="cloud"` 時拋錯；`tests/records.test.mjs` 通過。
  - 出處：v10.3.0；原 GEMINI.md 寫「不設在地 IndexedDB」與現況不符，2026-10-26 依程式更正。
- **改變列欄位語意（改名、不再填值）時，同一個 PR 更新所有讀取端**：先 grep 該欄位的全部讀取處（統計、3D、報表 3D、匯出），沒有更新的讀取端要有 fail-visible 處理，不可靜默算出 NaN。
  - 檢查：該匯入路徑有一條測試串過 `buildRows` 到各讀取端（例：`tests/step8.test.mjs`「受控座標匯入 → buildRows → 3D 示意位置皆為有限值」）。
  - 出處：PR #53（座標改寫 `componentX/Y`，3D 仍讀 `r.x/r.y`）→ 2026-10-28 正式站 3D 空白。
- **3D 空間佈局優先序與虛擬網格 Fail-Visible 守則**：焊墊 3D 位置解析（`pos3D`）必須嚴格遵守三階優先序：真實焊墊物理座標（`realXY(r)`）優先 $\to$ CAD 受控元件中心（`componentX/Y`）展開次之 $\to$ 虛擬格狀回退（`gridPos`）保底。虛擬網格座標不得搶先覆蓋 CAD 元件座標；全板僅有虛擬網格時，3D 卡片必須以醒目標示（`grid: true`、圖下的「推估與示意的部分」）明確揭露「無實際座標，為排列示意網格」，嚴禁靜默展示為真實 PCBA 佈局以防誤導檢驗判讀。`pos3D(rows)` 不得原地改寫 `r.w`／`r.d`／`r.shape` 污染 `dfmTable`；僅供 3D 渲染的推估幾何須以不可列舉屬性（`enumerable: false`）掛在 `P.get(r)` 上，維持 `{ ...P.get(r) }` 座標結構不變。
  - 檢查：`node --test tests/sim3d-model.test.mjs tests/step8.test.mjs tests/reverse-traceability-5000.test.mjs` 通過。
  - 出處：PR #98（2026-11-05，網格覆蓋 CAD 元件座標）；PR #180（v10.33.0，2026-11-15，`pos3D` 改寫 `S.rows` 致先看 3D 再看 DFM 時 `geomAssumed` 失真）。

## 分析範圍

- **分析範圍一致（全部元件 → 元件群組 → 單一元件）**：讀取量測列的頁面、圖表、報告、匯出與 AI 摘要，一律經 `scopeFilter(st)`（介面端 `inScopeS(r)`）篩選，或使用已篩選的 `S.A`；問題清單與報告的問題用 `scopedFindings()`／`issueScope()`，DFM 表用 `scopedDfmTable()`。單一元件範圍鍵值 `st.comp` 一律使用 `compKeyOf(r)`；當篩選結果為 0 列時，`scopedDfmTable()` 必須回傳 `[]`；`scopedFindings()` 只能回傳規格 FR-8 的全板層級卡（批次、跨板、無法歸屬零件，列在「全板問題」區），兩者都不得靜默退回含其他元件卡或其他群組列的全板資料。不寫行內 `r.group===S.group`。新分頁登記在 `SCOPE_PANELS`；仍以全板計算的區塊登記在 `SCOPE_BOARD_CARDS`，並放 `.scope-board-note`「全板分析，不隨元件範圍變動」。影響分析結果的範圍欄位要進 `anKey` 與 `preSet`。不對元件子集重跑偵測規則（小樣本誤報未經 `test:slow` 校準）。
  - 檢查：`node --test tests/component-scope.test.mjs` 通過；改動範圍相關程式後跑 `node tools/mutation-check.mjs`，fixture 裡每項破壞都要讓測試變紅。新增讀取端時在 `tests/fixtures/mutations-component-scope.json` 加一項對應破壞。
  - 規格：`docs/spec-component-scope-rfc.md`。
  - 出處：v10.26.0（2026-11-13，群組範圍一致化）；PR #180（v10.33.0，2026-11-15，修正空範圍退回全板與 `dfmTable` 漏篩）。

## 統計與問題偵測

| 重複錯誤類別 | 強制檢查 | 歷史證據 |
|---|---|---|
| 用縮小樣本測試代替完整穩定製程校準 | CI 的 `npm run test:slow` 執行完整 seed／群組大小模擬；`tests/release-check.test.js` 阻擋移除或重複此關卡 | #51 FastMCD 小樣本誤報 25–50 倍；#52 Moran's I 標準誤低估造成誤報 |

- **新增或修改偵測規則時，以穩定製程模擬量測誤報率**：用 i.i.d. 資料、在實際群組大小（焊墊群組常只有 30–100 個）下量測每點誤報，需接近名目值。不可使用只在大樣本成立的漸近門檻（χ²、常態近似標準誤），也不可拿同一份資料推估規格再算 Cpk。
  - 檢查：`npm run test:slow` 通過；更新 `tests/verdict-sim-expected.json` 時逐 seed 說明變動原因。
  - 出處：v9.2.0、v9.13.2（1784 項中 1716 張自我參照 Cpk 誤報）、v10.2.0、v10.2.2（FastMCD χ² 小樣本誤報 25–50 倍）、v10.2.3（Moran's I 標準誤低估約 1.5 倍）。
- **效能重構須結果逐位元相同**：只替換實作（迴圈、緩衝、快取），不改公式、門檻與加總順序。萬筆以上資料避免在巢狀迴圈中建立中間陣列（`.map().filter().reduce()`），改用單趟累加或預先索引；Bootstrap／Monte Carlo 前先過顯著性門檻，非必要時延遲計算。
  - 檢查：`tests/golden.test.mjs`、`npm run test:slow` 不變；`node --test tests/core.test.js` 與 `node tools/bench-large.mjs` 下 5 萬筆級 `analyze`、`detectIssues` 各 **<3 秒**（硬門檻）；本機優化目標 **<1 秒**。
  - 出處：v9.13.0、`docs/spec-perf-large-dataset-rfc.md`、步驟 6 效能除錯紀錄（2026-10-17）。
- **大量群組/焊墊清單字串膨脹阻斷（Array String Explosion Guard）**：問題偵測清單組裝卡片時（`detectIssues`），全板級規則（子板、單位、漂移、梯度、刮刀、擦拭、對位、量測等 8 處）與 M-09 重複不良卡之清單欄位（`group`、`refdes`、`p`、`pads`），嚴禁直接使用無界限的 `.join("; ")`。必須統一經由 `topList(arr, 10)` 截斷保底（超過 10 項時自動顯示 `另 N 個/項`），避免多元件基板導致 UI DOM 渲染卡頓與 Markdown/CSV/XLSX 報表幾何級數膨脹。
  - 檢查：`node --test tests/spi-audit-fixes.test.mjs` 全板級與重複不良卡 group 支援 topList 截斷測試通過。
  - 出處：v10.14.3（2026-11-09，656 個元件群組單卡傾印逾 4,000 字元）。

## 版面與 CSS

- **同權重 CSS 後者勝**：`@media (pointer:coarse)` 的 44px 覆寫要放在基礎規則之後；按鈕不寫行內 `min-height`（會蓋過觸控規則）。
  - 檢查：實際畫面流程（`npm run verify:ui`）。
  - 出處：v10.3.1 F1、F3、F5。
- **grid／flex 不可被內容撐寬**：grid 欄寬用 `minmax(0,1fr)`（隱式 `auto` 欄會被最小內容撐開，子項 `max-width` 單獨無效）；flex 子項含長文字時加 `min-width:0`；`select` 設 `max-width:100%`。
  - 檢查：實際畫面流程（`npm run verify:ui`）；320px 下 `scrollWidth === clientWidth`。
  - 出處：#31、#32、v10.3.1 F2、v10.3.3（製程能力與匯入頁 320px 溢出）。
- **自繪 canvas 的 CSS 尺寸要固定**：依 `getBoundingClientRect` 設 `canvas.width = W*dpr` 時，canvas 必須有 CSS `width`／`height`，否則每次重畫放大 dpr 倍。
  - 檢查：同一頁進出 3 次寬度不變；實際畫面流程（`npm run verify:ui`）。
  - 出處：v10.3.3 LISA 圖在 dpr 2 下 1200 → 2400 → 4800px。
- **固定白底區塊要固定 token**：列印用的白紙（`.report-preview`）裡的行內 `var(--*)` 會跟著深色主題變深；在該範圍重新宣告明亮 token。圖例文字用一般字色，系列色只放在符號上。
  - 檢查：深色模式下報告頁文字對比 ≥ 4.5；實際畫面流程（`npm run verify:ui`）。
  - 出處：v10.3.3（深色模式報告判定框對比 1.2）。
- **使用者可見文案只用中文標題、不附英文譯名**：介面、報告預覽、PDF 與匯出標題中，「中文（English）」或「中文 (English)」只保留中文部分。無括號的專名、單位、標準號、檔名保留（例如 Cpk、DFM、SPI、CSV、Johnson、ISO 21747、µm）。不新增「怎麼看」或只重複標題的教學副標。畫面已能顯示正確結果時，仍刪掉拿掉後不改變判讀的靜態標籤：與所在頁籤同名的前綴、口號、把輸入框已寫的欄位再列一次、只寫對象稱謂的說明。計算結果列、空狀態、錯誤與會改變判讀的警示句保留。
  - 檢查：`tests/ui-copy.test.mjs` 只擋已知禁用字串，通過仍要逐句看靜態標籤。拿掉後合格、數值、範圍或必做動作的判讀不變，就刪。
  - 契約：`docs/spec-ui-copy-rfc.md`。
  - 出處：2026-11-11 介面精簡。vibe coding 成品在文案測試通過後仍留此類標籤。
- **純文字節點嚴禁內嵌 HTML 標籤（Plain Text Integrity Guard）**：指派給 `.textContent` 的所有變數（如 `#ctrlSub.textContent` 管制圖副標、狀態摘要列等），其下游格式化函式與條件警告（`subgroupWarning`、`reason` 等）必須嚴格維持純文字字串，嚴禁包裝 `<span class="...">` 或 `<div ...>` 原始標籤以防 HTML 洩漏至畫面。
  - 檢查：`node --test tests/spi-audit-fixes.test.mjs` 管制圖小樣本副標測試通過。
  - 出處：v10.14.3（2026-11-09，X̄-S 管制圖副標 raw HTML 標籤外露）。

## 驗證

- **固定驗證資料相符才算完成**：任何程式修改，最後都要用使用者指定的兩個檔案（量測紀錄與座標檔）核對，結果相符才算完成。這是使用者 2026-12-25 訂的規則，不分改動大小。
  - 檢查：PR 最新 commit 的 CI 步驟 `Verify against golden data` 成功；本機用 `npm run golden:check`。輸出「未驗證」不等於通過。
  - 核對值由不使用本專案程式的獨立計算產生。不相符時先查明哪一邊錯；是程式錯就修程式。核對值、驗證條件與 `tests/golden-data.lock.json` 只有使用者同意後才能改，並在 PR 寫明原因與前後差異；唯一例外是修好程式後把該項從 `knownMismatch` 移除。
  - 本 repo 是公開的：原始檔、核對值、位號與數值不得寫進本 repo、PR、commit 訊息、CI 紀錄或 artifact。
  - 細節：`docs/golden-data-check.md`。
- **驗證避免重複**：安排關卡前先讀 `package.json` 與包裝腳本，確認是否內含相同測試。發布需跑 `npm run release-check` 時，直接以其內含的完整測試滿足 `npm test` 關卡，不先另跑一遍；統計變更所需的 `test:slow`、build 與 UI 驗收仍各自執行。同一份受測內容、相依與環境已有通過證據時，只因相關變更、失敗或具體未解疑慮重跑；commit／push 本身不使結果失效。
  - 已先完成 `npm test` 時：保留其命令、結果與受測版本／工作樹差異證據；內容、相依與環境未使結果失效時，使用 `npm run release-check:scans`。此入口保留全部發布掃描，測試明列 `not-run`，整體為 `SCAN ONLY`（失敗為 `BLOCKED`）；須另附有效測試證據，不把掃描成功當成完整發布通過。
  - 檢查：驗收紀錄列出每個必要關卡由哪次執行滿足；同套測試再次執行時註明失效原因或既有腳本綁定限制。版本、機密掃描與本機測試、遠端 CI 分別報告。
  - 覆蓋範圍：一般測試中的 `[slow]` 案例使用縮小樣本，不能代替 `RUN_SLOW=1` 的完整模擬；build、Worker dry-run、實際 UI 與部署後資料庫路徑各有不同目的，不能互相冒充。聚焦 smoke 可作修正後快速回饋，完整套件已覆蓋且未失效時不另重跑。遠端 CI 的乾淨環境驗證保留，但同一 job 內不安排兩次相同完整套件；遵守實際 required checks。
  - 結果判讀：`release-check` exit 0 仍可能是 `NEEDS REVIEW`，須讀取各項狀態並記錄警告判讀；不得宣稱 `READY`。`BLOCKED` 停止發布。`npm test`／發布掃描通過不代表慢速模擬、UI 矩陣或正式環境已驗證。
  - 出處：2026-11-04 本次 SPI 稽核對話；完整測試 460 項通過耗時約 12.7 分鐘，後續 `release-check` 仍內含同套測試。

- **UI 改動的驗證矩陣**：以 build 產物（非 dev server）在 1440／820／390／320 四種寬度，各跑明亮與深色，涵蓋 14 個分頁、4 個資料子分頁、「更多」選單、設定面板與全部對話框。每頁檢查整頁橫向溢出（以當下的 `clientWidth` 比較）、觸控熱區 ≥ 44px（含包住核取方塊的 label）、文字對比；在 devicePixelRatio > 1 下同一頁至少進出兩次，抓累積狀態的錯誤。
  - 檢查：驗收紀錄列出每個寬度 × 主題的結果；無法模擬的項目（例如 ≥768px 的觸控）標 `NOT TESTED`。
  - 出處：v10.3.1 巡檢只看單次進入、單一 dpr，漏掉 v10.3.3 修正的 LISA 放大、320px 溢出、核取方塊熱區與深色報告對比。
- **重現或驗收使用者回報的問題時，用與使用者相同來源的資料**：同名回合不代表同一份資料。從雲端紀錄重新開啟，或用同一種匯入路徑（受控座標／一般格式）重建；只用範例資料或另一個瀏覽器的本機回合，只能證明那份資料沒問題。
  - 檢查：驗收紀錄寫明資料來源（紀錄 ID 或匯入方式），並附資料特徵比對（有限 x/y 列數、`gridPos` 列數、`componentX` 列數）與使用者環境一致。
  - 出處：2026-10-28 3D 空白（PR #65 用內建瀏覽器本機 `gridPos` 回合驗證；使用者為受控座標回合，x/y 全空）。
- 完成開發不等於完成 iPhone 真機驗收；未實測標記 `NOT TESTED`。


## 驗證閘門（Verification Gates，2026-12-27 定稿）

> 原則：AI 可以生成答案，但不能自己證明答案。證明必須來自獨立測試、獨立基準、獨立審核與真實環境。「測試綠／CI 綠／有條件通過」都不單獨構成正確證據。批次 1–4 稽核（37 項）反推的假正確來源：判定假成功（無資料／NaN 顯示正常或 0）、基準假正確（程式輸出覆寫基準）、流程假通過（有條件通過被合併）、環境假綠（本機綠 CI 紅、flaky）、揭露假完整（腳本遺失不可重建）、體驗假完成（正式站／真機未測）。

九道閘門，任一未過維持 BLOCKED，不得合併、不得宣稱完成：

1. **重現閘門**：修 bug 先有修前紅、修後綠的測試證據；沒紅過不算修好。批次修正逐項重現紅→綠，目標 100%（docs-only 寫明不適用原因）。
2. **獨立預言機**：判定／統計類須獨立於實作的預言機（手算、golden 獨立計算、性質不變量）；重現測試與實作同作者易同錯，須以 `tools/mutation-check.mjs` 抽查，殺不死的變異視為假正確並加強測試。golden／baseline 更新遵守「驗證」節與執行揭露禁止事項，禁止程式輸出直接覆寫。
3. **不變量閘門**：無資料≠正常、NaN≠0、未知≠通過、失敗≠成功，全部 fail-closed 並揭露原因。判定類變更強制邊界值、空值、NaN、無規格、零變異、Asia/Taipei 時區測試；圖表類強制空資料、小樣本、極端值、截斷揭露。
4. **執行揭露閘門**：依「執行指令揭露」節，揭露須可重建——腳本全文＋指令原文與結果數字＋產物清單／雜湊，缺一 BLOCKED。`npm run verify:gate -- --pr-body <檔案>` 檢查 PR 描述必填節與欄位。
5. **Exact-head 閘門**：CI 與正式審核綁 PR 最新 commit（exact head）；rebase、改版號、任何新 push 後舊綠與舊正式通過自動失效，須重跑 CI 並增量重審。CI 須 test＋responsiveness 雙綠。
6. **正式審核閘門**：有條件通過≠通過。條件逐項清零、審核者明說「正式通過」才可合併；審核結論落 PR 留言，不只留在聊天。繞過本閘門合併者登錯誤帳本並開 follow-up，不得記為正式通過。正式審核者為 Claude Code 與醫電（Roy 2027-01-01 接受 Huang 定案）。**高風險 PR 需 Claude Code＋醫電都正式通過；非高風險一位正式通過即可（Claude Code 或醫電）；作者自審不算正式通過**（留言者須非作者）。高風險定義：判定、權限、錢、刪除、安全、個資、配額、日期時區、併發、不可逆、遷移、對外 API、部署、相依升級、設定、共用模組、公開 API、快取、排程，任一命中即高風險；分不清視同高風險。PR 描述必填「風險等級：高／非高」與依據。審查結論寫在 PR 留言，第一行是「審查結果：通過」或「審查結果：需修正」，並附審查者、等級與完整 40 碼 head SHA；只有「審查結果：通過」算正式通過。正式通過綁 exact head，head 變更失效須增量重審；同一審核者以最新結論為準，最新為「需修正」一律不得合併。`tools/verify-gate.mjs --pr-event` 檢查正式通過留言（綁 exact head、留言者非作者、高風險兩位不同審核者）；審核者身分綁指定 GitHub login（repo variable `VERIFY_GATE_REVIEWER_LOGINS`，格式 `Claude Code=<login>,醫電=<login>`，未綁定或 login 不符不算通過、fail-closed）；解析嚴格：第一行結論、審查者行、`head：<40碼>` 行，引用／程式碼區塊／內文提及／有條件通過都不算；留言分頁全抓不漏。風險等級不得作者自報降級：`--pr-event` 依 PR diff 路徑自動判定，命中判定（`tools/`）、權限／設定（`.github/`、`.claude/`、AGENTS/CLAUDE、package 檔、wrangler、env、auth/permission/security/quota/billing/payment/migration/deploy/config/settings 路徑）、共用模組（`lib/`、`src/lib/`、`functions/_lib/`）、遷移（`migrations/`、`*.sql`）任一即強制高風險；變更檔案清單讀不到視同高風險。審核者 login 支援 bot 形式 `xxx[bot]`。讀不到留言輸出 BLOCKED 未驗證，不得假綠。
7. **合併佇列閘門**：版號、golden lock、baseline 單一順序，先合先得、後者 rebase 順延並重跑 exact-head CI；同一時間只允許一支 PR 佔用下一版號。合併入口單一，不平行合併互相衝突的 PR。一次只合併一支 PR（使用者 2026-12-30 決定）；前一支合併後，其他 PR 要先與最新 main 同步、重跑 CI 並增量重審，才能合併。不使用 GitHub 合併佇列。
8. **部署後閘門**：合併≠上線。部署後正式站 smoke：版號讀回、關鍵流程、分享／匯出實際操作（判定見 `tools/deploy-verify.mjs`，401／dry-run 不算驗證）；iPhone 真機與圖表／3D 視覺未測列「待實測」，不宣稱完成。
9. **自我改善閘門**：每次假正確（閘門繞過、假成功、基準污染、揭露缺失）登錯誤帳本（問題、根因、影響、補的測試／規則）；同類錯誤第二次發生，升級為常駐自動閘門（測試或檢查工具），不只寫文件提醒。

量化門檻：每批重現紅→綠 100%、變更行覆蓋與 mutation 抽查有紀錄、CI exact-head 雙綠、閘門繞過 0、部署 smoke 結果與待實測清單公開。稽核乾淨定義：連續兩輪雙方都找不到新增已驗證問題。

落地檢查：`npm run verify:gate` 驗證本節、PR 模板必填欄位與既有驗證入口（test／lint／typecheck／golden:check／release-check:scans／verify:ui:ci／mutation-check）齊全；它不取代各入口本身的執行證據。

## 測試環境

**動手前先完整讀過 `.claude/rules/test-env.md`**：修改或除錯 `src/`、`lib/`、`tests/`、`tools/` 或建置流程之前。已載入就不重讀。

- 改程式一律改 `src/`；頁面於 build 時打包，沒有需要提交的建置產物。
- 正式程式不含測試掛鉤（`window.SPI_TEST_HOOK`、`module.exports`）。
- 非同步測試用帶逾時的條件輪詢，不用固定休眠。

<!-- BEGIN ui-ux-universal (auto-synced; edit C:/Dropbox/AI_Coding_Agent_Governance/Institution/06-ui-ux-universal.md) -->
> UI/UX work: read C:/Dropbox/AI_Coding_Agent_Governance/Institution/06-ui-ux-universal.md.
> Core Git and publication authority: read C:/Dropbox/AI_Coding_Agent_Governance/Institution/00-core-rules.md.
> Auto-deploy applies only to an explicitly authorized project, environment and site after required gates pass.
<!-- END ui-ux-universal -->

## Code Review Rules

審查 PR 時只報會影響正確性、判定結果、安全或成本的問題，不報風格建議。重點檢查：

- **判定邏輯**：鋼板厚度、高度判斷、座標檔更換是否重置已編輯的回合設定；本機寬檔報告厚度與實際轉換是否一致。
- **時區**：日期預設與量測日一律 Asia/Taipei，不用 UTC 日期。
- **成本閘門**：AI 用量上限為站方金鑰硬上限（20 次/日、$5/月，非管理員），不得由使用者自行調高；不接受 BYOK 金鑰。
- **權限與刪除**：權限判斷、資料刪除/覆寫路徑是否 fail-closed，刪錯救不回來的操作要有確認與測試。
- **合併流程**：合併前等 GitHub `Test & Build` 在 PR 最新 commit 上成功；review 未完成前不合併重要邏輯變更。
- **執行揭露**：PR 描述須含完整「執行揭露」節（見下「執行指令揭露」），缺揭露或生成型操作無腳本維持 BLOCKED。

## 執行指令揭露（Execution Disclosure）

> 目的：PR 的 diff 只顯示最後改了什麼，看不到 agent／開發者實際跑過的腳本、指令與 diff 外操作。審查者必須能從 PR 描述重建「做了什麼、用什麼做的、產生什麼、結果如何」，否則視為證據不完整。
> 適用：所有人與所有 agent（Claude Code、Codex、Cursor、Antigravity、Gemini、Muse 等），所有 PR，不分大小。`CLAUDE.md` 以 `@AGENTS.md` 匯入本檔，不另存副本；其他工具的規則檔只指向本節，不複寫內容，避免版本漂移。

### 硬性規則

1. **每支 PR 描述必須含「## 執行揭露」一節**，欄位依下方範本逐項填寫；沒有的項目寫「無」，未跑的寫「未執行＋原因」，不得留空、不得刪除欄位、不得只寫「已測試／已驗證」。
2. **指令寫原文**：實際執行過的指令逐字列出（含參數、環境變數名稱、旗標），不改寫、不省略關鍵參數。指令中的機密值（token、密碼、金鑰、連線字串）一律以 `<REDACTED>` 代替，只留變數名稱；原始私人資料、golden 原始檔與核對值不得貼入。
3. **分類標示**：每條指令標一類——`唯讀查詢`／`測試驗證`／`生成檔案`／`批次改檔`／`外部寫入`（GitHub、Cloudflare、API、資料庫等）／`部署`。唯讀查詢可彙總成一行（例：「唯讀查詢：grep／git log／gh pr view 共 N 次，未寫檔」）；但只要查詢結果影響判定、結論或修改內容，就必須列原文與結果摘要。
4. **生成與批次改檔必須附腳本**：凡用腳本產生檔案（baseline、golden lock、快照、圖表、文件、程式碼）或批次修改多個檔案，腳本必須 (a) 已在 repo 內並寫路徑＋commit，或 (b) 全文附在 PR 描述／留言。一次性 inline 腳本（`python3 - <<'EOF'`、`node -e` 等）同樣全文附上，不得只寫「以腳本產生」。腳本在私人 repo 時，寫 repo 名＋commit SHA＋執行指令，不貼私人資料內容。
5. **輸入與輸出都要寫**：輸入來源（檔案路徑、資料來源、commit SHA；必要時附雜湊），輸出／產生檔清單（路徑＋大小或行數），以及哪些輸出進了 diff、哪些沒有進（diff 外產物寫明去向：刪除、留本機、傳私人 repo、附 PR）。
6. **結果寫數字**：每條測試／驗證指令寫 exit code 與通過／失敗／略過數量；CI 寫 run 連結與 exact head SHA，本機結果不得冒充 CI。失敗過又重跑的，寫失敗原因與重跑差異，不得只留最後一次成功。
7. **外部寫入逐項列**：建立分支、push、開／合併 PR、留言、套用 migration、部署、呼叫付費 API 等，逐項寫目標、識別碼或連結、結果。未經核准不得執行的操作（刪除、付款、對外發送、權限擴大、正式部署、不可逆 migration）寫明核准來源。
8. **環境寫清楚**：執行環境（本機／雲端容器／CI）、作業系統、runtime 與工具版本（Node、Python、套件管理器等）、工作目錄（repo 相對路徑即可，不寫個人絕對路徑）、時區（日期時間一律 Asia/Taipei 標示）。
9. **可重現性**：審查者照揭露內容應能重跑得到相同結果；做不到的（依賴私人資料、一次性狀態、外部服務當下狀態）明寫原因與替代證據（雜湊、截圖、log 連結）。
10. **審查閘門**：缺「執行揭露」節、欄位留空、生成型操作無腳本、測試只寫結論無指令與數字者，審查維持 BLOCKED，不得合併；補齊後在 exact head 重新審查。

### 禁止事項

- **只寫結果不寫過程**：不得只寫「已測試／已驗證／已產生」而無指令原文、輸入、輸出與數字；結論不能替代證據。
- **用程式輸出覆寫獨立基準**：不得以受測程式自身的輸出直接覆寫 golden／baseline／lock 等獨立基準來讓測試變綠。基準更新必須 (a) 說明為何基準應變（規格或判定規則變更）、(b) 以獨立於受測程式的方法重算或交叉核對（獨立計算程式、人工核對、私人 repo 核對值），(c) 揭露重算指令／腳本與差異摘要，(d) 經核准。只跑產生器把現況寫回基準、無獨立核對者，審查維持 BLOCKED。
- **事後補寫冒充當時紀錄**：揭露必須依實際執行紀錄填寫；事後重建的指令須標「事後重建」並說明依據，不得把未跑過的指令寫成已跑。
- **刪欄位／留空／寫「同上」**：欄位不適用寫「無」並附一句原因；不得刪欄位、留空或以「同上／見前 PR」代替本 PR 的揭露（可附連結補充，但本 PR 欄位仍須自足）。
- **揭露機密與私人資料**：指令與腳本中的 token、密碼、金鑰、連線字串、私人原始資料、golden 原始檔與核對值不得貼入；以 `<REDACTED>` 與 repo 名＋commit SHA 代替。

### 審查者檢查點

審查者逐項核對，任一不符維持 BLOCKED 並指出缺項：

1. 「## 執行揭露」節存在，範本欄位齊全、無留空、未跑項目有原因。
2. 指令為原文且分類正確；影響判定／結論的唯讀查詢有列原文與結果摘要，非僅彙總。
3. 生成／批次改檔有腳本全文或 repo 路徑＋commit；輸入來源與產生檔清單（路徑＋大小或行數）與 diff 實際檔案一致，diff 外產物有去向。
4. 測試／驗證有指令、exit code 與通過／失敗／略過數字；CI run 連結與 exact head SHA 對應本 PR 最新 commit，本機結果未冒充 CI。
5. 失敗與重跑有紀錄，未只留最後一次成功；外部寫入逐項列目標與識別碼，需核准操作有核准來源。
6. golden／baseline／lock 變更符合「禁止事項」：有變更理由、獨立重算證據與核准，非程式輸出直接覆寫。
7. 環境、版本、時區（Asia/Taipei）齊全；揭露內容足以重現，或不可重現處有原因與替代證據。
8. 無機密、私人原始資料或核對值外洩於 PR 描述、留言或腳本。

### 例外處理

- **純文件／註解／文案 PR**：仍須填揭露節；測試欄寫「未執行＋docs-only 原因」，生成欄無腳本寫「無」，不得整節省略。
- **緊急修復（hotfix）**：可先開 PR 並在揭露節標「緊急修復，揭露待補」與已知欄位，但合併前必須補齊完整揭露並重新審查；緊急不免除 BLOCKED 閘門，只允許延後補齊至合併前。
- **外部服務或私人資料導致不可重現**：寫明原因、當下狀態（時間 Asia/Taipei、識別碼）與替代證據（雜湊、log 連結、截圖、私人 repo 名＋commit），審查者據此判斷，不要求貼出私人內容。
- **工具自動產生且無腳本可附**（如 GitHub UI 操作、IDE 重構）：逐項寫工具、操作步驟與受影響檔案清單，視同腳本揭露；不得只寫「以工具產生」。
- **規則本身修訂**：修訂本節的 PR 須在揭露外另寫修訂理由與前後差異摘要，並同步檢查 `CLAUDE.md` 匯入與其他工具規則檔指向是否仍一致。


### PR 描述範本（複製後逐項填寫）

```markdown
## 執行揭露
- 執行者／工具：（人或 agent 名稱＋模型／版本，例：Claude Code / Opus；Codex；人工）
- Base／Head：（base 分支＋SHA → head 分支＋SHA）
- 環境：（本機 macOS／Linux 雲端容器／CI；Node x.y.z、Python x.y；時區 Asia/Taipei）
- 核准：（本 PR 範圍的核准來源；無特殊核准寫「一般任務授權」）

### 指令（原文，機密以 <REDACTED> 代替）
| # | 分類 | 指令原文 | 輸入 | 輸出／產生檔 | 結果（exit code＋數字） |
|---|---|---|---|---|---|
| 1 | 唯讀查詢 | （彙總或原文） |  | 無 |  |
| 2 | 測試驗證 |  |  | 無 |  |
| 3 | 生成檔案／批次改檔 |  |  |  |  |
| 4 | 外部寫入／部署 |  |  |  |  |

### 腳本（生成／批次改檔必填；無則寫「無」）
- 路徑或連結：（repo 路徑＋commit，或「全文附下」）
- 全文：（一次性 inline 腳本貼在此；已在 repo 者免貼，寫路徑即可）

### diff 外操作與產物
- （未進 diff 的檔案／操作逐項寫去向；無則寫「無」）

### 失敗與重跑
- （失敗指令、原因、修正與重跑結果；無則寫「無」）

### 未執行項目
- （未跑的測試／驗證＋原因；無則寫「無」）
```

### 完整填寫範例（示意，數字為範例格式）

```markdown
## 執行揭露
- 執行者／工具：Muse（麻糬）＋子任務；模型 Muse Spark
- Base／Head：main `528458d` → fix/audit-batch3 `9ee9eb2`
- 環境：Linux 雲端容器；Node 24.x；時區 Asia/Taipei
- 核准：Roy 2026-12-26「10 個問題一批，修完開一個 PR」

### 指令（原文，機密以 <REDACTED> 代替）
| # | 分類 | 指令原文 | 輸入 | 輸出／產生檔 | 結果（exit code＋數字） |
|---|---|---|---|---|---|
| 1 | 唯讀查詢 | `git log --oneline -5`、`grep -rn "LOWA" src/ tests/` 共 12 次 | repo 工作樹 | 無 | exit 0；確認 LOWA 原不存在 |
| 2 | 生成檔案 | `node tools/gen-baseline.mjs` | `tests/fixtures/` 既有 fixture | `tests/fixtures/baseline-p1-2.json.gz.b64`（782,604 B，進 diff） | exit 0；差異僅 LOWA 計數欄位 |
| 3 | 測試驗證 | `node --test tests/audit-batch3.test.mjs` | 本 PR 程式 | 無 | exit 0；9 pass / 0 fail |
| 4 | 測試驗證 | `npm test` | 本 PR 程式 | 無 | exit 0；1081 pass / 0 fail / 3 skipped |
| 5 | 測試驗證 | `npm run lint`、`npm run typecheck` | 本 PR 程式 | 無 | exit 0；lint 0 errors（12 既有 warnings） |
| 6 | 外部寫入 | GitHub：建立分支 fix/audit-batch3、push、開 PR #392、留言請 Claude Code 審查 | 本機工作樹 | PR #392 | 成功；CI run 連結見 PR checks，exact head `9ee9eb2` |

### 腳本（生成／批次改檔必填；無則寫「無」）
- 路徑或連結：`tools/gen-baseline.mjs`（本 PR 內，隨 diff 審查）
- 全文：已在 repo，免貼

### diff 外操作與產物
- golden 核對值在私人 repo 以獨立計算程式重產（repo 名＋commit 寫於 PR 留言），原始資料與核對值未進本 repo；本 PR 只更新 `tests/golden-data.lock.json` 雜湊，原因：B2 新增 LOWA 分類改變不良計數，經 Roy 同意。

### 失敗與重跑
- CI test 第一次紅：A5 測試斷言過時（Radar placeLabels 標名），修正斷言後本機 9/9 綠並重推；第二次 CI 紅因 golden 核對值未跟上 LOWA，見上。

### 未執行項目
- iPhone 真機視覺驗證未執行（待 Roy 裝置確認）；正式站部署待合併後驗證。
```

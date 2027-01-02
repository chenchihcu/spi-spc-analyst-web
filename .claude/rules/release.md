---
paths:
  - "cloudflare/**"
  - "wrangler*.jsonc"
  - ".github/workflows/**"
---

# 發布與部署

> `AGENTS.md` 同名段落的細節正本。修改規則改這裡，底線摘要在 `AGENTS.md`。

- **GitHub main 觸發正式發布**：已核實連接的 repository 為 `chenchihcu/spi-spc-analyst-web`、production branch 為 `main`。經授權 commit／push 或 PR 合併到 main 後，由 Cloudflare Git integration build 並部署正式 Worker；建置耗時不固定，不能以推送成功或等待固定秒數判定部署完成。測試關卡由 GitHub Actions `Test & Build`（`npm run lint`（ESLint，設定見 `eslint.config.mjs`，舊版 `src/ui`、`src/core` 不列入）、`release-check`、`test:slow`、build、Worker dry-run）在 PR 與 main 上執行；Cloudflare 的 build command 只做 `npm ci && npm run build:cloudflare`，不重跑整套測試。推送／合併授權仍依本次使用者指示與 `website-ship.md`，本條不新增授權。PR 若新增 `cloudflare/migrations/*`，合併前先執行 `npx wrangler d1 migrations list spi-spc --remote`；未套用時先備份（放在 repo 外，release-check 的機密掃描會擋下 repo 內的備份）、在本機副本演練、經使用者核准套用，再合併。
  - 檢查：合併前遠端 migration 清單回報 `No migrations to apply`。
  - 發布讀回：記錄 Git commit、Cloudflare build 狀態、部署 version／流量、正式 URL／HTTP status；資料庫路徑依下一條驗證。多個提交並行建置時，逐一對應來源，不以較新的手動部署替另一個 Git build 作證。
  - 工具受阻：CLI 在啟動前被政策拒絕代表命令未執行，不是 build 失敗；檢查既有核准入口，或以 Chrome 讀取 Cloudflare 狀態。Chrome 安全檢查中止時停止該路徑，列明 not verified、風險及下一項讀回；不以空提交、改連線設定或手動部署繞過。Actions 因付款／額度未執行時記為無測試結果；依 `website-ship.md` 與實際 required checks 繼續處理。
  - 建置時間：Cloudflare build 有時間上限。不要把整套測試加回 Cloudflare build command；新增測試時量測耗時，jsdom 頁面在同一測試檔內共用（每開一頁約 2.5–5 秒）。
  - 出處：2026-10-24 migration 事故；2026-11-05 使用者確認 GitHub → Cloudflare 發布方式。#94 Git build 約 18 分鐘；#95 觸發後仍需完成 `release-check && test:slow && build:cloudflare`，更正舊「約 30 秒」說法。2026-11-13 #161：build command 仍含整套測試，原本約 19 分鐘，加上新測試後逾時，正式站停在 v10.25.2；使用者決定測試只在 GitHub Actions 跑，Cloudflare build 只建置部署。

| 重複錯誤類別 | 檢查／執行入口 | 證據 |
|---|---|---|
| 混淆提交、建置、部署與工具執行結果 | 既有 Git integration；從 Cloudflare production build／deployment 讀回同一 commit 的狀態與 version；CLI／瀏覽器中止單列為驗證受阻 | 2026-10-24 只查登入頁而漏掉 DB 503；2026-11-05 #95／#96 並行建置與不同來源部署不可互相作證 |
| CI 紅燈或變更未進 main 就停 | `classifyWorkersSync`（`tools/deploy-verify.mjs`）；`tests/deploy-verify.test.mjs`。dry-run 且沒有 Build 結果是 `not_deployed`，Build 還在跑是 `in_progress`，`success` 才是 `deployed` | 2026-11-11 #117：`test` 失敗後曾停住；Actions 只有 `wrangler deploy --dry-run`；Workers Build `2dc2af00-961c-40c2-9b2c-3fb78e2c4a47`（`cdfface`）當時仍在 running，正式站停在 v10.15.9 |
| 未登入的 401 寫成資料庫路徑未驗證 | `classifyRecordsProbe`（`tools/deploy-verify.mjs`）；`tests/deploy-verify.test.mjs`。未送 `POST /__login` 時狀態是 `not_done`，不是 `unverified` 或 `verified` | 2026-11-11：未帶 cookie 的 `/api/records` 回 401，被寫成「無法登入／資料庫路徑未驗證」 |
- **部署驗證要走過資料庫路徑**：登入頁顯示新版本只代表靜態資產已更新。未帶 cookie 的 `GET /api/records` 回 401 只表示這個請求沒登入，不是「無法登入」，也不能寫成資料庫路徑未驗證。先 `POST /__login`，body 為 `{user,d,next}`，`d` 是登入頁同一套 PBKDF2；伺服器拒絕明文 `pass`。登入回應 `ok` 後，用 `Set-Cookie` 的 `spi_auth` 再 `GET /api/records`，HTTP 200 且 JSON 含 `records` 陣列，才算走過資料庫路徑。登入本身失敗（帳密錯誤、429、503、手邊沒有帳號所以無法計算 `d`）才寫「資料庫路徑未驗證」，並寫明登入請求的狀態碼與缺的憑證名稱。
  - 檢查：用 `classifyRecordsProbe` 寫驗收。未送登入必須是 `not_done`。`node --test tests/deploy-verify.test.mjs` 通過。
  - 出處：2026-10-24 只看登入頁版本；2026-11-11 未登入呼叫 `/api/records` 得 401，被寫成未驗證。
- **雲端部署以 Cloudflare 正式環境為準**：重現、除錯與驗收走正式 Worker 的頁面與 API（含 D1／R2）。不用只有靜態檔、沒有 Worker API 的本機預覽代替。本機測試與 `wrangler dev` 可輔助，不能把靜態預覽的結果寫成雲端已驗證。
  - 檢查：驗收紀錄寫明正式站 URL、走過的頁面或 API 與 HTTP 狀態。只開了靜態檔伺服器時寫「雲端路徑未驗證」。
  - 出處：2026-10-29 AI 分析；埠 8770 的靜態預覽沒有 `/api/analyze`，不能代表正式站。
- **產品變更做到 main，CI 紅燈自己修完再推**：使用者要求完成的產品變更，工作樹有差異就 commit 並 push。PR 的 required check 失敗時讀該 check 的失敗測試，修完再 commit、push，不把紅燈留給下一輪。須依 `AGENTS.md`「驗證閘門」第 6 道取得正式通過（高風險 PR 要 Claude Code 與醫電都通過、非高風險一位即可、作者自審不算，正式通過綁 exact head 且留言者非作者）＋exact-head CI 雙綠才可合併進 `main`（有條件≠正式，head 變更舊正式/CI 失效須增量重審；不得僅 CI 全綠自動合併）。GitHub Actions 的 `wrangler deploy --dry-run` 只證明設定可部署，不是正式站已更新。合併後讀 Cloudflare Workers Builds 裡這個 commit 的 build，等到 `success` 或 `fail`；狀態是 `running` 就繼續等，不另開手動 `wrangler deploy`。正式站登入頁版本對上這個 commit 的 `package.json` 版本後，再走「部署驗證要走過資料庫路徑」。
  - 檢查：用 `classifyWorkersSync` 寫 Build 狀態。dry-run 且沒有 Build 結果是 `not_deployed`。報告仍寫失敗 check、後續 commit、合併 SHA、Workers Build uuid 與 outcome、正式 URL 的版本。`node --test tests/deploy-verify.test.mjs` 通過。
  - 停止條件：使用者明確說不要合併或不要上正式站；migration 未核准；衝突會改變已審查行為（沿用下一條）；同一 CI 錯誤修完再推後原樣重現且沒有新證據。
  - 出處：2026-11-11 #117。
- **合併前等 GitHub `Test & Build` 在 PR 最新 commit 上成功**：check 仍在 queued／in_progress 時不合併，也不以本機測試代替；回報寫明 check 結論、head SHA 與完成時間。
  - 檢查：`gh api repos/chenchihcu/spi-spc-analyst-web/commits/<head SHA>/check-runs` 中 `test` 的 `conclusion` 為 `success`。
  - 同一個 `test` job 內含固定驗證資料核對（`Verify against golden data`）；略過、未驗證或失敗都不合併。
  - 出處：#250（2026-12-21）於 07:42:44 合併，該 commit 的 test 在 07:43:01 才完成且失敗，正式站帶著失敗版本直到 #251 補正。

- **合併失敗先自行修復再重試，不等使用者要求**：已核准合併的 PR，`gh pr merge` 失敗時先讀錯誤輸出，依下列分類修正，再重跑因修正而失效的必要關卡；完整測試與 `release-check` 的安排依 `AGENTS.md`「驗證避免重複」規則。必要關卡通過就仍在原核准範圍內，直接重試合併，不需要再問。
  - 與 main 衝突（`gh pr view --json mergeStateStatus` 為 `DIRTY`）：在工作分支 `git merge origin/main`。版本檔（`package.json`、`package-lock.json`、`lib/version.mjs`、`CHANGELOG.md`；首頁版本與更新時間由 build 注入）先採 main 的內容，再把本 PR 的版本改成 main 版本的下一號，保留本 PR 的 CHANGELOG 條目；依「驗證避免重複」完成受影響關卡後 push，再合併。
  - `--match-head-commit` 一律用 `gh pr view --json headRefOid` 的完整 40 碼 SHA（短 SHA 會被 GraphQL 拒絕）。
  - 遠端已合併、只有本機收尾失敗（worktree 刪除 Permission denied、main 被其他 worktree 佔用、本機分支刪不掉）：以 `gh pr view --json state` 確認 `MERGED` 後繼續部署驗證，收尾失敗只在報告列出殘留路徑。
  - 重試前先確認 `git status` 沒有 `UU`；不在未解決的合併上再開新的合併。
  - **PR hygiene（DIRTY／fix-merge-conflicts）**：`git fetch origin main` 後先 `node tools/pr-merge-sync.mjs --dry-run`；僅 `docs/**/*.md` 勾選型衝突可 `node tools/pr-merge-sync.mjs --sync` 自癒。版本檔、`CHANGELOG.md`、`cloudflare/migrations/`、`lib/auth*`、`.github/workflows/` 衝突為黑名單，**不得**自動 push，僅報告 diff。白／黑名單與驗收見 `docs/spec-pr-merge-auto-resolve-rfc.md`。合併解完至少 `node --test tests/merge-conflict-resolve.test.mjs` 與 `tests/release-check.test.js`；`ui-gate-run --check` 若 `triggered` 再跑 `npm run verify:ui`。
  - 停止條件：衝突落在邏輯程式碼且解法會改變已審查的行為時，解完把差異給使用者看並重新取得核准；auto mode 分類器或使用者拒絕合併屬授權問題，不改寫指令繞過，回報待執行的指令；同一錯誤修正後重現且沒有新證據時停止。
  - 檢查：報告寫明失敗類型、採取的修正與重試結果，或停在哪一個停止條件。
  - 出處：#40–#46、#51、#55 的合併紀錄（2026-10-22～25，5 個 session）：版本檔衝突、短 SHA、worktree 刪除失敗，每次都停下來，直到使用者主動要求修正；這些修正事後都通過原有驗證，證明本可自行完成。

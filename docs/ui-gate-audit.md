# Web UI 驗收稽核（validate-web-ui × SPI·SPC）

## 現況（稽核摘要）

| 層級 | 機制 | 涵蓋 | 缺口 |
| --- | --- | --- | --- |
| 單元／結構 | `tests/mobile-layout.test.mjs`、`tests/ui-copy.test.mjs`、`tests/type-scale.test.mjs` 等 | CSS 字串、viewport meta、44px 規則、對比 token | 無真實 Chromium；不檢 L1–L8 幾何、無 `pageerror`／網路 |
| jsdom 冒煙 | `tests/ui.smoke.test.js`、各 `layout-*.test.mjs` | 全分頁 `SPI_TEST_HOOK` 流程 | 非 build 產物、無 Worker／登入真實路徑 |
| 本機 E2E | `.agents/skills/verify-spi-spc`（Python + Playwright） | 隔離 D1、登入、`ui-matrix` 多寬度／深色 | 未掛 PR hook；與 `git push` 無綁定 |
| **UI gate（新增）** | `node $G/ui-gate.mjs` + `.ui-gate.json` | G0–G6：fresh build、隔離 Worker、G2 runtime、G3 版面、G5 流程 | G4 baseline 待核准；主應用頁截圖仍以流程末端狀態為主 |

## 優化決策

1. **隔離 Worker 與 verify 對齊**：`tools/ui-gate-stage.mjs` 複用 verify 的 stage／`prepare` 模式（臨時帳密、本地 D1 migration），避免污染開發者 `.dev.vars`。
2. **watch 範圍收窄**：僅 `spi-spc.html`、`vendor/**`、`lib/auth-handler.mjs`，版面與登入頁變更才觸發 gate，不把全 repo 算進 tree hash。
3. **額外 viewport**：在 gate 預設 390／768／1280 之外加入 `320`、`852`（與 AGENTS／duo RFC 對齊）。
4. **流程取代 hook 冒煙（第一階段）**：`tests/flows/login.flow.spec.mjs`、`app-tabs.flow.spec.mjs` 以真實 `#loginForm` 與底欄分頁操作，補 jsdom 無法覆蓋的 G2／G3。
5. **G4 策略**：登入頁 baseline 需使用者明示核准後 `--init-baseline`；變更視覺前須 `--lock-intent`。

## 操作入口

```bash
npm install
npm run verify:ui              # 完整 gate（含 G4 baseline）
npm run verify:ui:core         # G0–G3 + G5（略過 G4，迭代用）
node /path/to/skills/validate-web-ui/scripts/ui-gate.mjs --repo . --check --json
```

Gate 腳本正本：`~/.agents/skills/validate-web-ui/scripts/ui-gate.mjs`（雲端：`/cursor/stores/user/skills/validate-web-ui/scripts/ui-gate.mjs`）。

## 與既有 AGENTS 驗證矩陣的關係

- **不取代** `verify-spi-spc full`／14 分頁 × 亮暗手動矩陣；UI gate 是 PR 前輕量真瀏覽器閘門。
- **互補** `mobile-layout`：gate G3 在 Chromium 量測橫向捲動與觸控尺寸；jsdom 測試仍保留快速回歸。
- 發布到 Cloudflare 仍以 AGENTS「部署驗證要走過資料庫路徑」為準。

## 待辦（需人決策）

- [x] 登入頁 G4 baseline 已建立：`tests/ui-baseline/{win32,darwin}/login.{mobile,tablet,desktop,narrow,phone,duo-landscape}.png`（2026-11-27；2026-12-16 起依作業系統分開）；入口 `npm run verify:ui:baseline`（僅缺圖時寫入）
- [x] `release-check` 已加入 `ui-gate` 掃描：`watch` 有變更且無有效 `.ui-gate/result.json` 時 **warn** 並提示 `npm run verify:ui`
- [x] GitHub Actions：`watch` 相對 merge-base 有變更時安裝 Chromium 並執行 `npm run verify:ui`（早於 `release-check`，使同 job 內 gate 結果可被掃描）；runner 已 vendored 至 `tools/validate-web-ui/scripts/`（刻意不在 `vendor/**` watch 內）
- [ ] 第二階段：更多 `tests/flows/*.flow.spec.mjs` 對應 AC 與 14 分頁（可逐步從 verify journeys 移植）
- [x] **duo-landscape（852×393）**：根因為 gate 內 12 次登入觸發 `LOGIN_LIMIT` 10/60（duo 為第 11–12 次）；gate stage 放寬至 500/60，並新增 `tests/flows/duo-landscape.flow.spec.mjs`（AC-3）

## 驗收紀錄（2026-11-27 台北時間）

`npm run verify:ui` → G0–G5 **PASS**（約 18 s；含 duo-landscape AC-1 與 AC-3）。
# validate-web-ui runner (vendored)

正本：`~/.agents/skills/validate-web-ui/scripts/`（規格 2026-11-27-03）。

本目錄讓 CI 與本機在無 skill 路徑時仍可執行 `npm run verify:ui`。**放在 `tools/` 而非 `vendor/`**，避免觸發 `.ui-gate.json` 的 `vendor/**` watch。變更 skill 腳本時請同步此處兩檔：

- `scripts/ui-gate.mjs`
- `scripts/gate-browser.mjs`

## 與正本的差異

本副本為 1.0.0，含 Windows Git Bash 修正，不要整份覆蓋。2026-12-16 依 institution-governance 規格 2026-12-16-01 補上：

- `baselineDir` 的 `{platform}`：基準圖分放 `tests/ui-baseline/win32/`（GitHub Actions）與 `tests/ui-baseline/darwin/`（本機 macOS）。Windows 圖取自 CI 失敗時附上的檔案（已有舊圖的頁面看 `ui-gate-report`，新頁面看 `ui-baseline-candidates`），Mac 圖在本機產生，兩者更換都要使用者看過並同意。
- 一般執行缺基準圖時只回報失敗，不自動寫入。
- 2026-12-25 補上 `controlKey`、`hitScript`（取自正本）：`tests/ui-gate/gate-fixture.mjs` 更新後會匯入 `hitScript`，缺少時 CI 的流程會全部失敗。CI 仍不檢查 G5 控制項涵蓋率，該項只在正本執行時檢查。

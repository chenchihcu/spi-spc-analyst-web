# Gemini 專案 UI/UX 指令入口

本專案規則正本：

@./AGENTS.md

本專案所有 iPhone／行動版 Web UI/UX 規劃、實作與驗收任務，必須先閱讀以下文件：

@./APPLE_IPHONE_WEB_UI_UX_STANDARD.md

執行規則：
- 先 Audit + Plan，除非使用者明確要求直接實作。
- 以 `IOS-XX` 規則、`P0/P1/P2` 及 Acceptance Gates 追溯修改。
- 不破壞 API、資料結構、權限、業務邏輯、既有桌面版。
- 雲端 Linux 容器無本機路徑（Windows 舊路徑 `C:/...`、macOS 的本機資料夾、`website-ship.md`、`~/.agents/skills`）；規則若指到這些路徑，視為雲端不可用，不推測內容。
- 專案技能位於 `.agents/skills/`（通用 UI/UX 規則同步本位於 `.cursor/rules/ui-ux-universal.mdc`）。

# 網站異常通知

使用者 2026-12-25 決定：網站異常時只寄信給使用者本人，不用付費服務。

## 怎麼運作

1. GitHub 每小時（第 17 分，忙碌時會延遲）執行 `.github/workflows/site-health.yml`，讀正式站的 `/api/health`。
2. 網站連不上、登入設定不完整、資料庫或檔案儲存讀不到、或最近 2 小時內發生過伺服器錯誤（5xx），這次執行就失敗，GitHub 寄信。
3. 異常沒有排除前，每小時會再寄一次。單一錯誤最多會收到約 2 封。

不通知的情況：AI 供應商自己的失敗（`/api/analyze` 回 502）、帳密錯誤、檔案格式不正確、瀏覽器裡的畫面錯誤。

## 設定（一次）

到程式庫的 Settings → Secrets and variables → Actions → New repository secret，名稱 `SITE_URL`，內容是正式站網址（以 `https://` 開頭）。沒設定時排程只顯示警告、不寄信。程式庫與執行紀錄都是公開的，網址不要寫進檔案。

收信：GitHub 個人設定 → Notifications → Actions 要開啟 Email。

設定後到 Actions → Site health → Run workflow 手動執行一次，看到「網站正常」就完成。

## 收到信以後

1. 打開信裡的執行紀錄，錯誤訊息會說是連不上、資料庫、檔案儲存，還是伺服器錯誤。
2. 伺服器錯誤：到 Cloudflare 控制台 → Workers → spi-spc-analyst → Logs，查「伺服器錯誤」，前一行是原因。

## 限制

- 公開程式庫 60 天沒有任何更新時，GitHub 會自動停用排程，要到 Actions 頁重新啟用。
- 排程可能延遲或被跳過，不是即時監控。
- `/api/health` 不必登入，只回正常或異常與版本，不含錯誤內容與任何紀錄；30 秒內重複呼叫不再查資料庫。

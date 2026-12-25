# PDF 報告中文字型子集建置說明（8.1 P1-b / D-48）

## 為什麼需要自建 TrueType (`glyf`) 子集？
`jsPDF` 只支援嵌入 **TrueType (`glyf`)** 靜態字型，不支援 OpenType CFF (`CFF ` / `CFF2`) 或可變字型 (`fvar`)（參見 jsPDF issue #2276、#3152）。此外，為了讓前端離線可快取且符合 Cloudflare Workers 免費方案靜態資產限制，我們使用 `fonttools` 將 Google Fonts 的 `NotoSansTC[wght].ttf` 固定字重並裁切子集。

## 兩套字集
| 檔案 | 字集 | 何時載入 |
|---|---|---|
| `vendor/NotoSansTC-<字重>-core.<hash>.ttf`（約 0.42 MB） | `tools/font-charset-core.txt`：原始碼用到的字、ASCII 與符號、常見姓氏、地名與廠商用字 | 匯出 PDF 時先載 |
| `vendor/NotoSansTC-<字重>.<hash>.ttf`（約 3.13 MB） | `tools/font-charset.txt`：上列全部、Big5 第一級常用字 5,401 字、原有字集與假名 | 內容有精簡字型以外的漢字或假名時才載；離線版內嵌這一套 |

- 兩套來自同一個來源字型，字形與字寬相同，換字型不改變版面。精簡字集必須是完整字集的子集，兩者只能差在漢字與假名（`src/render/problem-map.mjs` 的 `CJK` 判斷以此為準）。
- 換檔後要改 `PDF_FONTS`（`src/render/problem-map.mjs`）與 `tools/build-offline.mjs` 的檔名。
- 介面新增的字不在精簡字型時不會缺字，只是那份報告會改載完整字型；`tests/step8.test.mjs` 會檢查範例報告只用到精簡字型。

若報告中出現兩套字集都沒有的罕用字（例如「𪚥」），前端 PDF 產生器會在嵌入前掃描字元，將含缺字的段落改以 Canvas 繪製點陣圖嵌入，並於報告附錄列出缺字清單，確保永遠不出現 `□` 豆腐字。

## 建置步驟
1. 安裝 Python 與 `fonttools`：
   ```bash
   pip install fonttools brotli
   ```
2. 準備來源字型 `NotoSansTC[wght].ttf`（或使用系統內建的 `C:\Windows\Fonts\NotoSansTC-VF.ttf`，亦可透過環境變數 `NOTO_FONT_SRC` 指定路徑）。
3. 執行建置腳本：
   ```bash
   bash tools/build-font.sh
   ```
4. 腳本會自動執行：
   - `fontTools.varLib.instancer` 固定字重 `wght=400` 與 `wght=700`（移除 `fvar`/`gvar`/`HVAR`/`STAT`）。
   - `fontTools.subset`（即 `pyftsubset`）依兩份字集檔裁切，加上 `--no-hinting --desubroutinize --layout-features=""`。
   - 自動驗證輸出 TTF 必含 `glyf` 表、不含 `CFF ` / `CFF2` / `fvar` 表，且 `cmap` 必含 `format 4` 子表。
   - 以內容 SHA-256 前 8 碼輸出至 `vendor/`（檔名見上表）。

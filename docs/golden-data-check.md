# 固定驗證資料核對

使用者 2026-12-25 訂的規則：任何程式修改，最後都要經過指定的量測紀錄與座標檔驗證相符，才算完成。

## 資料放在哪裡

| 內容 | 位置 |
|---|---|
| 原始量測紀錄、座標檔、`manifest.json`（驗證條件）、`baseline.json`（核對值）、獨立計算程式 | 私人 repo `chenchihcu/spi-spc-golden-data` |
| 核對程式 `tools/golden-check.mjs`、雜湊鎖 `tests/golden-data.lock.json` | 本 repo |

本 repo 是公開的。原始檔、核對值、位號與數值不得出現在本 repo、PR、commit 訊息、CI 紀錄或 artifact。`dist/` 與離線版只收 `tools/build-cloudflare.mjs` 允許的檔案，不含這些資料。

## 核對什麼

匯入走正式路徑（`runFromRecord`、`placeFromRecord`），統計走 `computeItem` 等畫面使用的函式與 `analyze()`。

- 匯入筆數、板數、焊墊數、元件數；機台判定逐板計數
- 位號與座標對應：選對面別、選錯面別、對不上清單、座標檔有而量測沒有的位號、mm 座標
- 體積、面積、高度、高度 %：平均、標準差、組內與長期 σ、偏態、峰態、逐板統計
- X̄-S、EWMA、CUSUM、I-MR、X̄-R、P′ 圖的點與界限；直方圖
- 依封裝與依位號分組的 Cp、Cpk（含信賴區間）、Pp、Ppk、PPM；失效模式計數
- 相關係數

不在範圍內：問題偵測的卡片文字、Nelson 規則 2–8 的判定、常態檢定（Anderson-Darling、Shapiro-Wilk）、非常態能力、空間自相關、3D、PDF、畫面排版。這些仍靠原有測試。

浮點容許誤差為相對 1e-8（絕對值小於 1 時為 1e-8），筆數與清單必須完全相同。

## 公式

- 標準差：樣本標準差（n − 1）。分位數：線性內插（同 Excel QUARTILE.INC）。
- 組內 σ：同一片板、同一元件群組內的合併標準差。長期 σ：扣除各群組平均後的標準差。
- Cp、Cpk 用組內 σ；Pp、Ppk 用整體標準差。Cpk 95% 信賴區間：Cpk ± 1.96·√(1/(9n) + Cpk²/(2(n−1)))，n 取板數。
- X̄ 圖界限：總平均 ± 3 × 板平均移動全距平均 ÷ 1.128（三向法，各板焊墊數相同）。S 圖：c4·σ ± 3σ·√(1 − c4²)。
- EWMA：λ = 0.2、L = 3。CUSUM：k = 0.5、h = 5。I-MR：3 ÷ 1.128、MR 上限 3.267。
- X̄-R：n = 4，A2 = 0.729、D4 = 2.282、d2 = 2.059。P′ 圖：二項式界限 × σz（Laney）。
- 高度：原檔高度 % × 鋼板厚度，取到 0.01 µm。

## 執行

- 本機：把私人 repo 放在本 repo 旁邊（或設 `SPI_GOLDEN_DIR`），執行 `npm run golden:check`，會列出每一處的程式值、核對值與差值。
- CI：`Test & Build` 用唯讀金鑰 `GOLDEN_DATA_TOKEN` 取出資料。公開紀錄只印哪一項不符、幾處。讀不到金鑰（含 fork 來的 PR）時顯示「未驗證」並失敗。
- 金鑰：GitHub fine-grained token，只選私人 repo、Contents 唯讀，存成本 repo 的 Actions secret。金鑰到期後 CI 會顯示未驗證，由使用者換新。

## 更改核對值

1. 先取得使用者同意。
2. 在私人 repo 改 `manifest.json` 或獨立計算程式，重新產生 `baseline.json`。
3. 在本 repo 的 PR 更新 `tests/golden-data.lock.json`，寫明原因（不寫資料內容）。

不得用程式目前的輸出覆寫核對值。

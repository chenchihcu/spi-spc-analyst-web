// 數字與 p 值的顯示格式（健檢：原本散在 App、charts、deep、improve、sim3d 各一份，p 值有三種寫法）
// 一律用 zh-Hant 千分位；無效值顯示「—」。

/** 固定小數位數，千分位；null、undefined、NaN、∞ 顯示「—」 */
export const fmt = (v: number | null | undefined, d = 2): string =>
  v != null && Number.isFinite(v) ? v.toLocaleString("zh-Hant", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";

/** 整數（四捨五入）千分位；也用於 PPM */
export const fmtInt = (v: number | null | undefined): string => (v != null && Number.isFinite(v) ? Math.round(v).toLocaleString("zh-Hant") : "—");

/** p 值本身：< 0.001 或三位小數；無效值「—」 */
export const fmtP = (p: number | null | undefined): string => (p == null || !Number.isFinite(p) ? "—" : p < 0.001 ? "< 0.001" : fmt(p, 3));

/** 接在「p」後面的寫法：「< 0.001」或「＝0.012」 */
export const fmtPEq = (p: number): string => (p < 0.001 ? "< 0.001" : `＝${fmt(p, 3)}`);

/** 完整標示：「p < 0.001」或「p = 0.012」；無效值空字串 */
export const fmtPv = (p: number | null | undefined): string => (p == null || !Number.isFinite(p) ? "" : p < 0.001 ? "p < 0.001" : `p = ${fmt(p, 3)}`);

/** 例外轉成給人看的訊息（Error 取 message，其他轉字串） */
export const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

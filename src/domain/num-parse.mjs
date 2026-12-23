/* domain/num-parse.mjs：數值輸入的單一解析入口（健檢階段 1-3）。
   以前 parseFloat／Number 散在匯入、規格、開孔、階梯區域各寫一份，規則不一致：
   parseFloat("12abc")=12（部分解析）、Number("0x10")=16（十六進位）、Number("")=0、
   "Infinity"／"NaN" 字串與逗號小數在各入口結果不同，NaN／Infinity 能靜默流入統計與畫面。
   統一規則（parseNumInput）：
   - number 型別：有限值原樣回傳，NaN／±Infinity 回 null。
   - 字串：去頭尾空白與尾端 %；空字串回 null。
   - 千分位：1,234／1,234.5／1,234,567 形式去掉逗號（與匯入 H2 規則相同）。
   - 逗號小數：單一逗號且不是千分位形式（1,5／0,125）視為小數點；
     opts.commaDecimal=false 時不接受（匯入檔整欄模式已判定為千分位時用）。
     opts.commaDecimal=true 時所有逗號都當小數點（匯入檔整欄判定為逗號小數時用，
     行為與舊版 replace(/,/g,".") 相同，多個逗號會因格式不符回 null）。
   - 其餘只接受完整十進位數字（含正負號、小數、指數）：部分解析、十六進位、
     "NaN"／"Infinity" 字串、混合字元一律回 null，不猜。
   回 null 代表「沒有可用數值」；呼叫端決定是清除欄位、標記未解析或顯示錯誤，
   不讓 NaN／Infinity 進統計。 */
const THOUSANDS = /^[+-]?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/;
const DECIMAL = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

export function parseNumInput(v, opts = {}) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (s.endsWith("%")) s = s.slice(0, -1).trim();
  if (s === "") return null;
  if (opts.commaDecimal === true) s = s.replace(/,/g, ".");
  else if (THOUSANDS.test(s)) s = s.replace(/,/g, "");
  else if (opts.commaDecimal !== false && /^[+-]?\d+,\d+$/.test(s)) s = s.replace(",", ".");
  if (!DECIMAL.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

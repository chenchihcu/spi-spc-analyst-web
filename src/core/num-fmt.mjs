/* core/num-fmt.mjs：統計核心共用的數字格式（不匯入任何模組；健檢 M11 從 analyze.mjs 抽出，讓 stats-base 不必匯入 analyze 形成循環） */
const f=(v,d=2)=>v==null||!isFinite(v)?"—":(+v).toFixed(d);
export { f };

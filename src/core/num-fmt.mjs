/* core/num-fmt.mjs：統計核心共用的數字格式（不匯入任何模組；健檢 M11 從 analyze.mjs 抽出，讓 stats-base 不必匯入 analyze 形成循環） */
const f=(v,d=2)=>v==null||!isFinite(v)?"—":(+v).toFixed(d);
/* 大量清單截斷保底：超過 max 項只列前 max 項並註明另有幾項，避免報告／畫面字串膨脹 */
const topList=(arr,max=10)=>arr.length<=max?arr.join("; "):arr.slice(0,max).join("; ")+`; 另 ${arr.length-max} 個`;
export { f, topList };

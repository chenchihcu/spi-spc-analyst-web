/* 問題偵測的背景執行緒共用核心（健檢階段 2-2）：Worker 入口與測試共用同一份，
   確保背景路徑與同步路徑跑的是同一個 detectIssues、同一組輸入。
   detectIssues 會就地改寫每列 hpct；在 Worker 裡改的是複製過去的列，
   所以把 hpct 陣列一併回傳，主執行緒套回自己的列，畫面讀到的值與同步路徑一致。 */
import { detectIssues } from "../core/issues.mjs";

/** 在（Worker 的）狀態 st 上跑問題偵測，回傳可結構化複製的結果與 hpct 陣列（無值為 NaN） */
export function runDetect(st, onStage) {
  const F = detectIssues(st, onStage);
  const hpct = new Float64Array(st.rows.length);
  for (let i = 0; i < st.rows.length; i++) hpct[i] = st.rows[i].hpct === undefined ? NaN : st.rows[i].hpct;
  return { F: [...F], meta: F.meta || null, hpct };
}

/** 把 Worker 回傳的 hpct 套回主執行緒的列：有值寫入、NaN 表示同步路徑會 delete 的欄位，一併刪除 */
export function applyHpct(rows, hpct) {
  for (let i = 0; i < rows.length; i++) {
    if (Number.isNaN(hpct[i])) delete rows[i].hpct;
    else rows[i].hpct = hpct[i];
  }
}

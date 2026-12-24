/* next/（健檢 3-2 自 src/ui 搬入）dom.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
const $=s=>(typeof document!=="undefined"&&document?document.querySelector(s):null),$$=s=>(typeof document!=="undefined"&&document?[...document.querySelectorAll(s)]:[]);
const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const OFFLINE=!!window.SPI_OFFLINE;
/* 啟動選項：預設空白啟動；測試入口（tests/_entry.mjs）在載入前把 sample 設為 true 以載入內建範例 */
const bootOptions={sample:false};
export { bootOptions, $, $$, OFFLINE, css };

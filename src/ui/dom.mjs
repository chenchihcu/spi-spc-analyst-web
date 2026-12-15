/* ui/dom.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
const $=s=>(typeof document!=="undefined"&&document?document.querySelector(s):null),$$=s=>(typeof document!=="undefined"&&document?[...document.querySelectorAll(s)]:[]);
const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const OFFLINE=!!window.SPI_OFFLINE;
export { $, $$, OFFLINE, css };

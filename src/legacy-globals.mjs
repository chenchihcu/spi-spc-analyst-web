/* 過渡層：把核心的頂層名稱掛回 window，讓既有測試的 w.eval("名稱") 與頁面內嵌處理器維持可用。
   只由瀏覽器入口（src/main.js）載入；測試與伺服器端直接匯入 src/core/*，不受影響。
   測試全部改為模組匯入後移除本檔（見 docs/spec-p1-restructure.md）。 */
import * as core from "./core/core.mjs";
for (const k of Object.keys(core)) {
  try {
    Object.defineProperty(globalThis, k, {
      configurable: true,
      get() { return core[k]; },
      set(v) { Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true }); },
    });
  } catch { /* 瀏覽器內建不可改寫的名稱略過 */ }
}

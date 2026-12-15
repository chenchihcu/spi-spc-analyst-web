/* 過渡層：把核心的頂層名稱掛回 window，讓既有測試的 w.eval("名稱") 與頁面內嵌處理器維持可用。
   只由測試入口（tests/_entry.mjs）載入；正式頁面不再掛全域名稱。*/
import * as core from "../src/core/core.mjs";
for (const k of Object.keys(core)) {
  try {
    Object.defineProperty(globalThis, k, {
      configurable: true,
      get() { return core[k]; },
      set(v) { Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true }); },
    });
  } catch { /* 瀏覽器內建不可改寫的名稱略過 */ }
}

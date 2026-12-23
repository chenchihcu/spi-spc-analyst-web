// 基礎設施層：取得 SPI 製程知識庫規則（健檢 M12：網路讀取從統計核心 stats-base 移出）。
// 離線版把規則內嵌在 window.SPI_KB_RULES，不另外下載；其他情況讀 vendor/spi-process-kb-rules.json。
import { applySpiKbRules, setSpiKbRulesLoadError } from "../core/stats-base.mjs";

/** 載入並套用規則；成功回 true。onLoaded 在套用成功後呼叫（舊版頁面用來重畫交叉分析頁）。 */
export async function loadSpiKbRules({ fetchFn = globalThis.fetch, inline = typeof window !== "undefined" ? window.SPI_KB_RULES : null, onLoaded } = {}) {
  try {
    let payload = inline ? JSON.parse(JSON.stringify(inline)) : null;
    if (!payload) {
      const r = await fetchFn("vendor/spi-process-kb-rules.json", { cache: "no-cache" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      payload = await r.json();
    }
    const ok = applySpiKbRules(payload);
    if (ok && typeof onLoaded === "function") onLoaded();
    return ok;
  } catch (e) {
    setSpiKbRulesLoadError(e && e.message ? e.message : String(e));
    return false;
  }
}

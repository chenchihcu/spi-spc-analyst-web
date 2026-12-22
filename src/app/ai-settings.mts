/* 「系統與 AI 設定」的顯示規則，與現行版 src/ui/ai.mjs 的 updateAiKeyBadge、renderAiUsageUI 同一套判斷：
   各服務商金鑰狀態、目前服務商的金鑰就緒說明、今日與本月用量進度條。這裡只算文字與百分比，不碰畫面。 */

export type Tone = "ok" | "warn" | "bad";

/** 金鑰遮蔽：長於 10 字顯示頭尾，否則只說已設定（與現行版相同） */
export function maskKey(key: string, head = 5, tail = 3): string {
  return key.length > 10 ? key.slice(0, head) + "…" + key.slice(-tail) : "";
}

/** 單一服務商的金鑰狀態 */
export function keyStatus(apiKey: string, serverHasKey: boolean): { tone: Tone; text: string } {
  const k = String(apiKey || "").trim();
  if (k) return { tone: "ok", text: maskKey(k) ? `已設定（${maskKey(k)}）` : "已設定" };
  if (serverHasKey) return { tone: "ok", text: "伺服器金鑰" };
  return { tone: "warn", text: "未設定" };
}

/** 目前服務商的金鑰就緒說明；沒填金鑰但其他服務商有時，分析會自動改用其他服務商 */
export function keyBadge(
  act: string,
  label: string,
  keys: Record<string, string>,
  serverKeys: Record<string, boolean>,
): { tone: Tone; text: string } {
  const ids = Object.keys(keys);
  const usable = ids.filter((p) => String(keys[p] || "").trim() || serverKeys[p]).length;
  const own = String(keys[act] || "").trim();
  if (own) return { tone: "ok", text: `${label} 金鑰已就緒${maskKey(own, 6, 4) ? `（${maskKey(own, 6, 4)}）` : ""} · 共 ${usable}/${ids.length} 組可用` };
  if (serverKeys[act]) return { tone: "ok", text: `${label} 使用伺服器金鑰` };
  if (usable > 0) return { tone: "warn", text: `${label} 未填金鑰（會自動改用其他已設定的服務商）` };
  return { tone: "warn", text: "尚未設定任何 API 金鑰" };
}

export interface Usage {
  dailyRequests?: number;
  monthlyTotalTokens?: number;
  monthlyUsd?: number;
  day?: string;
  month?: string;
}
export interface Limits {
  dailyReqLimit?: number;
  monthlyTokenLimit?: number;
  monthlyUsdLimit?: number;
}
export interface Bar {
  pct: number;
  tone: Tone;
  title: string;
  text: string;
}

/** 進度條顏色：滿額紅、八成以上黃、其餘綠（與現行版相同） */
export function barTone(pct: number): Tone {
  return pct >= 100 ? "bad" : pct >= 80 ? "warn" : "ok";
}

/** 今日呼叫次數與本月累計用量兩條進度；本月取 token 與費用兩者中用得較多的比例 */
export function usageBars(usage: Usage | null | undefined, lim: Limits, free: boolean): { daily: Bar; monthly: Bar } {
  const dLim = Math.max(1, Number(lim.dailyReqLimit) || 20);
  const tLim = Math.max(1000, Number(lim.monthlyTokenLimit) || 500000);
  const uLim = Math.max(0.5, Number(lim.monthlyUsdLimit) || 5);
  const dUsed = (usage && usage.dailyRequests) || 0;
  const tUsed = (usage && usage.monthlyTotalTokens) || 0;
  const uUsed = (usage && usage.monthlyUsd) || 0;
  const dPct = Math.min(100, Math.round((dUsed / dLim) * 100));
  const mPct = Math.min(100, Math.round(Math.max(tUsed / tLim, free ? 0 : uUsed / uLim) * 100));
  return {
    daily: { pct: dPct, tone: barTone(dPct), title: `今日呼叫次數（${(usage && usage.day) || "今日"}）`, text: `${dUsed} / ${dLim} 次（${dPct}%）` },
    monthly: {
      pct: mPct,
      tone: barTone(mPct),
      title: `本月累計用量（${(usage && usage.month) || "本月"}）`,
      text: free
        ? `${tUsed.toLocaleString("en-US")} / ${tLim.toLocaleString("en-US")} tokens · 免費`
        : `${tUsed.toLocaleString("en-US")} / ${tLim.toLocaleString("en-US")} tokens · 預估 $${uUsed.toFixed(2)} / $${uLim.toFixed(2)} USD`,
    },
  };
}

/** 主題：跟隨系統、明亮、深色；存在與現行版相同的 localStorage 鍵 spi-theme */
export type Theme = "auto" | "light" | "dark";
export const THEME_KEY = "spi-theme";
export function themeOf(raw: unknown): Theme {
  return raw === "light" || raw === "dark" ? raw : "auto";
}

// 系統與 AI 設定的顯示規則：與現行版 updateAiKeyBadge、renderAiUsageUI 同一套判斷。
import test from "node:test";
import assert from "node:assert/strict";
import { barTone, keyBadge, keyStatus, usageBars } from "../src/app/ai-settings.mts";

test("伺服器金鑰狀態（金鑰只在伺服器，不再有本機金鑰）", () => {
  assert.deepEqual(keyStatus(true), { tone: "ok", text: "伺服器金鑰" });
  assert.deepEqual(keyStatus(false), { tone: "warn", text: "伺服器未設定" });
});

test("目前服務商的金鑰就緒說明", () => {
  assert.equal(keyBadge("openai", "OpenAI", { openai: true, nvidia: false }).text, "OpenAI 使用伺服器金鑰");
  assert.equal(keyBadge("nvidia", "NVIDIA", { nvidia: true }).text, "NVIDIA 使用伺服器金鑰");
  assert.deepEqual(keyBadge("nvidia", "NVIDIA", { openai: true, nvidia: false }), { tone: "warn", text: "NVIDIA 伺服器未設定金鑰（會自動改用其他已設定的服務商）" });
  assert.equal(keyBadge("openai", "OpenAI", { openai: false, nvidia: false }).text, "伺服器尚未設定任何 AI 金鑰");
});

test("用量進度條：比例、顏色、免費服務商", () => {
  const b = usageBars({ dailyRequests: 17, monthlyTotalTokens: 100000, monthlyUsd: 4.5, day: "2026-12-22", month: "2026-12" }, { dailyReqLimit: 20, monthlyTokenLimit: 500000, monthlyUsdLimit: 5 }, false);
  assert.deepEqual(b.daily, { pct: 85, tone: "warn", title: "今日呼叫次數（2026-12-22）", text: "17 / 20 次（85%）" });
  assert.equal(b.monthly.pct, 90, "本月取 token 與費用較高的比例");
  assert.equal(b.monthly.text, "100,000 / 500,000 tokens · 預估 $4.50 / $5.00 USD");
  const f = usageBars({ monthlyTotalTokens: 600000 }, {}, true);
  assert.equal(f.monthly.pct, 100);
  assert.equal(f.monthly.tone, "bad");
  assert.equal(f.monthly.text, "600,000 / 500,000 tokens · 免費");
  assert.equal(usageBars(null, {}, false).daily.text, "0 / 20 次（0%）");
  assert.deepEqual([barTone(79), barTone(80), barTone(100)], ["ok", "warn", "bad"]);
});

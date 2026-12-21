// 新版面「設定」抽屜：模型選單、模型檢查、使用量摘要與上限存檔都和現行版「設定 → AI」同一份函式，不必回舊版畫面。
// 另測：模型選單有顯示名稱（先前讀錯欄位成空白）、伺服器有預設金鑰時照實說明。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import { AI_PROVIDER_CATALOG } from "../lib/ai-providers.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
function setVal(w, input, v) {
  Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(input, v);
  input.dispatchEvent(new w.Event("input", { bubbles: true }));
}

const OPENAI = AI_PROVIDER_CATALOG.find((p) => p.id === "openai");

async function page(calls) {
  const html = await renderNextHtml({ minify: false });
  const usage = { dailyRequests: 3, monthlyTotalTokens: 1234, monthlyUsd: 0.42 };
  return new JSDOM(html, {
    runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true,
    beforeParse(w) {
      Object.assign(w, { TextDecoder });
      w.fetch = async (u, o = {}) => {
        const url = String(u), method = (o.method || "GET").toUpperCase();
        calls.push({ url, method, body: o.body ? JSON.parse(o.body) : null });
        const res = (j, status = 200) => ({ ok: status < 400, status, json: async () => j, text: async () => JSON.stringify(j) });
        if (url.startsWith("/api/analyze?models=1")) return res({ ok: true, models: ["gpt-6.1-sol", "gpt-5.4"] });
        if (url.startsWith("/api/analyze") && method === "PUT") return res({ ok: true, usage: { ...usage, dailyRequests: 4 } });
        if (url.startsWith("/api/analyze")) return res({ ok: true, provider: "openai", hasServerKey: true, usage, providers: {} });
        if (url.startsWith("/api/records")) return res({ records: [] });
        return res({}, 404);
      };
    },
  });
}

test("設定抽屜：模型選單有名稱、伺服器金鑰照實說明、用量摘要、模型檢查與上限存檔走現行版同一份函式", async () => {
  const calls = [];
  const dom = await page(calls);
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "設定"), "設定按鈕")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-settings-modal]"), "設定抽屜");
    const sel = modal.querySelector("[data-testid=ai-model]");
    const opts = [...sel.options].map((o) => [o.value, o.textContent]);
    assert.deepEqual(opts.slice(0, OPENAI.models.length).map((o) => o[0]), OPENAI.models, "模型 id 依型錄順序");
    assert.ok(opts.every(([v, t]) => v && t), "每個選項都有值與名稱");
    assert.equal(opts[0][1], OPENAI.ui[OPENAI.models[0]]);
    await until(() => /伺服器已設預設金鑰/.test(modal.textContent), "伺服器金鑰說明");
    const usage = await until(() => modal.querySelector("[data-testid=ai-usage]"), "用量摘要");
    assert.equal(usage.textContent, "OpenAI：今日 3 / 20 次 (15%) · 本月 $0.42 / $5.00 USD");

    // 模型檢查：OpenAI 不是 liveModels，核對預設模型；目前選的不在可用清單 → 改選第一個可用的
    btn(modal, "檢查並更新模型清單").click();
    const msg = await until(() => { const m = modal.querySelector("[data-testid=ai-msg]"); return m && /預設模型/.test(m.textContent) && m; }, "檢查結果");
    assert.match(msg.textContent, /OpenAI：預設模型 2\/4 個可用，不可用：gpt-6\.1-terra、gpt-6-astra；已改選 gpt-6\.1-sol/);
    assert.equal(modal.querySelector("[data-testid=ai-model]").value, "gpt-6.1-sol", "抽屜顯示改選後的模型");
    assert.ok(calls.some((c) => c.url.startsWith("/api/analyze?models=1&provider=openai")), "查詢模型清單");

    // 使用量上限存到本機設定與伺服器（與現行版同一份 PUT）
    setVal(w, modal.querySelector("[data-testid=ai-dailyReqLimit]"), "40");
    setVal(w, modal.querySelector("[data-testid=ai-monthlyUsdLimit]"), "2.5");
    btn(modal, "儲存設定").click();
    const put = await until(() => calls.find((c) => c.method === "PUT"), "存到伺服器");
    assert.deepEqual(put.body.limits, { dailyReqLimit: 40, monthlyTokenLimit: 500000, monthlyUsdLimit: 2.5 });
    assert.deepEqual(Object.keys(put.body.providers).sort(), AI_PROVIDER_CATALOG.map((p) => p.id).sort());
    const saved = JSON.parse(w.localStorage.getItem("spi-ai-config"));
    assert.equal(saved.providers.openai.dailyReqLimit, 40);
    assert.equal(saved.providers.openai.model, "gpt-6.1-sol");
    await until(() => /今日 4 \/ 40 次/.test(modal.querySelector("[data-testid=ai-usage]").textContent), "存檔後更新用量");
    assert.ok(!modal.querySelector("a[href='/classic']"), "不再要使用者回舊版畫面");
  } finally {
    dom.window.close();
  }
});

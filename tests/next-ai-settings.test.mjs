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
    await until(() => modal.querySelector("[data-testid=ai-key-badge]")?.textContent === "OpenAI 使用伺服器金鑰", "伺服器金鑰說明");
    assert.match(modal.querySelector("[data-testid=ai-key-openai]").textContent, /OpenAI API Key\s*伺服器金鑰/, "OpenAI 金鑰卡標示伺服器金鑰");
    const daily = await until(() => { const b = modal.querySelector("[data-testid=ai-bar-daily]"); return b && /3 \/ 20 次/.test(b.textContent) && b; }, "今日用量");
    assert.equal(daily.querySelector(".mono").textContent, "3 / 20 次（15%）");
    assert.equal(modal.querySelector("[data-testid=ai-bar-monthly] .mono").textContent, "1,234 / 500,000 tokens · 預估 $0.42 / $5.00 USD");

    // 模型檢查：OpenAI 不是 liveModels，核對預設模型；目前選的不在可用清單 → 改選第一個可用的
    btn(modal, "檢查可用模型").click();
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
    await until(() => modal.querySelector("[data-testid=ai-bar-daily] .mono").textContent === "4 / 40 次（10%）", "存檔後更新用量");
    assert.ok(!modal.querySelector("a[href='/classic']"), "不再要使用者回舊版畫面");
  } finally {
    dom.window.close();
  }
});

// 2026-12-22 使用者：「系統與 AI 設定這項目的功能不齊全」→ 對照現行版「介面與 AI 服務」補齊：
// 主題、各服務商金鑰卡（狀態、顯示／隱藏）、自訂模型只在選「自訂」時出現、推理強度（推薦）、自訂 API 端點、
// 清除當前金鑰、免費服務商不能設費用上限、計價基準、模型清單說明、今日／本月用量進度條、各服務商今日次數。
test("設定抽屜補齊現行版功能：主題、各家金鑰、自訂端點、清除金鑰、計價與用量", async () => {
  const calls = [];
  const dom = await page(calls);
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "設定"), "設定按鈕")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-settings-modal]"), "設定抽屜");

    // 主題：深色 → data-theme 與 localStorage（與現行版同一鍵 spi-theme）；跟隨系統 → 拿掉
    modal.querySelector("[data-testid=theme-dark]").click();
    await until(() => d.documentElement.getAttribute("data-theme") === "dark", "深色");
    assert.equal(w.localStorage.getItem("spi-theme"), "dark");
    assert.equal(modal.querySelector("[data-testid=theme-dark]").getAttribute("aria-pressed"), "true");
    modal.querySelector("[data-testid=theme-auto]").click();
    await until(() => !d.documentElement.hasAttribute("data-theme"), "跟隨系統");
    assert.equal(w.localStorage.getItem("spi-theme"), null);

    // 每個服務商一張金鑰卡；未填的標示未設定；顯示／隱藏切換輸入框型別
    for (const p of AI_PROVIDER_CATALOG) assert.ok(modal.querySelector(`[data-testid=ai-key-${p.id}]`), p.id + " 金鑰卡");
    const nv = modal.querySelector("[data-testid=ai-key-nvidia]");
    assert.match(nv.textContent, /NVIDIA API Key\s*未設定/);
    const nvIn = nv.querySelector("input");
    assert.equal(nvIn.type, "password");
    btn(nv, "顯示").click();
    await until(() => nv.querySelector("input").type === "text", "顯示金鑰");
    setVal(w, nv.querySelector("input"), "nvapi-1234567890abcd");
    await until(() => /已設定（nvapi…bcd）/.test(nv.textContent), "填入後標示已設定");

    // 自訂模型名稱只在選「自訂」時出現
    assert.equal(modal.querySelector("[data-testid=ai-custom-model]"), null);
    const sel = modal.querySelector("[data-testid=ai-model]");
    Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(sel, "custom");
    sel.dispatchEvent(new w.Event("change", { bubbles: true }));
    const cm = await until(() => modal.querySelector("[data-testid=ai-custom-model]"), "自訂模型欄");
    setVal(w, cm, " my-model ");
    setVal(w, modal.querySelector("[data-testid=ai-endpoint]"), " https://proxy.example.test/v1 ");
    assert.match(modal.querySelector("[data-testid=ai-endpoint]").placeholder, /^預設：https:\/\//);
    assert.match(modal.querySelector("[data-testid=ai-effort]").textContent, /（推薦）/);
    assert.match(modal.querySelector("[data-testid=ai-price]").textContent, /^計價基準：/);
    assert.match(modal.querySelector("[data-testid=ai-list-note]").textContent, /^推薦型錄 \d+ 個模型 · 尚未檢查$/);
    assert.equal(modal.querySelectorAll("[data-testid=ai-all-usage] .chip").length, AI_PROVIDER_CATALOG.length, "各服務商今日次數");

    btn(modal, "儲存設定").click();
    await until(() => calls.some((c) => c.method === "PUT"), "存檔");
    const saved = JSON.parse(w.localStorage.getItem("spi-ai-config"));
    assert.equal(saved.providers.openai.model, "custom");
    assert.equal(saved.providers.openai.customModel, "my-model", "去掉前後空白");
    assert.equal(saved.providers.openai.endpoint, "https://proxy.example.test/v1");
    assert.equal(saved.providers.nvidia.apiKey, "nvapi-1234567890abcd", "其他服務商的金鑰也存下");

    // 清除當前金鑰：只清目前服務商（OpenAI），立即存檔
    setVal(w, modal.querySelector("[data-testid=ai-key-openai] input"), "sk-proj-abcdefghijklmnop");
    btn(modal, "清除當前金鑰").click();
    await until(() => /已清除 OpenAI API 金鑰/.test(modal.querySelector("[data-testid=ai-msg]").textContent), "清除訊息");
    const after = JSON.parse(w.localStorage.getItem("spi-ai-config"));
    assert.equal(after.providers.openai.apiKey, "");
    assert.equal(after.providers.nvidia.apiKey, "nvapi-1234567890abcd");

    // 免費服務商（NVIDIA）不能設費用上限
    const prov = modal.querySelector("[data-testid=ai-provider]");
    Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(prov, "nvidia");
    prov.dispatchEvent(new w.Event("change", { bubbles: true }));
    await until(() => modal.querySelector("[data-testid=ai-monthlyUsdLimit]").disabled, "免費服務商停用費用上限");
    assert.match(modal.querySelector("[data-testid=ai-bar-monthly] .mono").textContent, /tokens · 免費$/);
  } finally {
    dom.window.close();
  }
});

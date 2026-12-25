// 健檢「看完報告後可以做的事」第 1 項：AI 分析、登入與問題偵測原本有 10 個空 catch，出錯時沒有任何紀錄。
// 每一處都用真的會走到那個 catch 的錯誤來測：原流程不變（不擋分析、不放行登入），但要留下原因，而且不能把機密寫進紀錄。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { handleAnalyze } from "../cloudflare/ai.mjs";
import { configured, loginPage, users } from "../lib/auth-handler.mjs";
import { detectIssues } from "../src/core/issues.mjs";

const USER = { id: "u1", email: "test@example.com" };
const BODY = JSON.stringify({ payload: { 系統偵測問題清單: [{ 問題: "體積偏低", 事實: ["平均 82%"] }] } });
const SSE = `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: "分析結果" }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`;
const sseResponse = () => new Response(SSE, { status: 200, headers: { "content-type": "text/event-stream" } });
const analyzeReq = (headers = {}) => new Request("https://spi.example/api/analyze", { method: "POST", headers, body: BODY });

/** 執行 fn 期間收集 console 輸出，並可替換上游 fetch */
async function capture(fn, fetchImpl) {
  const logs = [];
  const real = { error: console.error, warn: console.warn, fetch: globalThis.fetch };
  console.error = (...a) => logs.push(a.map(String).join(" "));
  console.warn = (...a) => logs.push(a.map(String).join(" "));
  if (fetchImpl) globalThis.fetch = fetchImpl;
  try {
    return { value: await fn(), logs };
  } finally {
    console.error = real.error;
    console.warn = real.warn;
    globalThis.fetch = real.fetch;
  }
}

/** 符合 failSql 的寫入一律失敗，其餘正常的假資料庫 */
const dbFailing = (failSql) => ({
  prepare(sql) {
    const run = async () => {
      if (failSql.test(sql)) throw new Error("D1_ERROR: no such table: stats");
      return { success: true, results: [] };
    };
    const stmt = { bind: () => stmt, first: async () => { await run(); return /RETURNING value/.test(sql) ? { value: 1 } : null; }, all: run, run };
    return stmt;
  },
  async batch(stmts) { for (const s of stmts) await s.run(); return []; },
});

test("AI 分析：預留寫入失敗時 fail-closed 暫停分析，並記錄原因", async () => {
  const env = { OPENAI_API_KEY: "key", DB: dbFailing(/RETURNING value/) };
  const { value, logs } = await capture(async () => (await handleAnalyze(analyzeReq(), env, USER)).text(), async () => sseResponse());
  assert.match(value, /暫停分析/, "資料庫失敗 fail-closed，不放行");
  assert.ok(logs.some((l) => /AI 預留(月配額|分析次數)失敗：D1_ERROR/.test(l)), `要記錄原因：${logs.join(" | ")}`);
});

test("AI 分析：退回預留次數失敗時記錄原因", async () => {
  const env = { OPENAI_API_KEY: "key", DB: dbFailing(/MAX\(value - 1, 0\)/) };
  const { value, logs } = await capture(async () => (await handleAnalyze(analyzeReq(), env, USER)).text(), async () => new Response("bad request", { status: 400 }));
  assert.match(value, /AI 分析失敗/);
  assert.ok(logs.some((l) => /AI 退回分析次數失敗：D1_ERROR/.test(l)), `要記錄原因：${logs.join(" | ")}`);
});

test("AI 模型清單：上游回的不是 JSON 時記錄狀態與長度，不記錄內容", async () => {
  const req = new Request("https://spi.example/api/analyze?models=1", { headers: { "x-ai-provider": "openai" } });
  const html = "<html>gateway error token=abc123</html>";
  const { value, logs } = await capture(async () => (await handleAnalyze(req, { OPENAI_API_KEY: "key" }, USER)), async () => new Response(html, { status: 200 }));
  assert.equal(value.status, 502);
  assert.match((await value.json()).error, /模型清單格式無法辨識/);
  const hit = logs.find((l) => /模型清單不是有效的 JSON/.test(l));
  assert.ok(hit, `要記錄原因：${logs.join(" | ")}`);
  assert.match(hit, new RegExp(`HTTP 200，${html.length} 字`));
  assert.doesNotMatch(logs.join("\n"), /abc123|gateway/, "上游內容不進紀錄");
});

/** 讓已排入的非同步工作（串流收尾、記帳）跑完 */
const settle = async () => { for (let i = 0; i < 100; i++) await new Promise((r) => setImmediate(r)); };

/** 執行 fn 期間讓串流控制器的指定方法丟錯，模擬回應串流已經壞掉 */
async function withBrokenStream(methods, fn) {
  const proto = ReadableStreamDefaultController.prototype;
  const saved = methods.map((m) => [m, proto[m]]);
  for (const m of methods) proto[m] = () => { throw new TypeError("stream broken"); };
  try { return await fn(); } finally { for (const [m, f] of saved) proto[m] = f; }
}

test("AI 分析：失敗原因送不到畫面時，原因與收尾錯誤都留在紀錄", async () => {
  const { logs } = await capture(() => withBrokenStream(["enqueue", "close"], async () => {
    await handleAnalyze(analyzeReq(), { OPENAI_API_KEY: "key" , DB: dbFailing(/$^/) }, USER);
    await settle();
  }), async () => new Response(JSON.stringify({ error: { message: "model overloaded" } }), { status: 400 }));
  assert.ok(logs.some((l) => /AI 分析失敗且無法回傳畫面：.*model overloaded/.test(l)), `要記錄上游的原因，不是只有串流錯誤：${logs.join(" | ")}`);
  assert.ok(logs.some((l) => /AI 回應串流無法正常結束：stream broken/.test(l)), logs.join(" | "));
});

test("AI 分析：使用者自己取消不算錯誤，不留錯誤紀錄", async () => {
  let push;
  const upstream = new ReadableStream({ start(c) { push = c; c.enqueue(new TextEncoder().encode(SSE.split("data: [DONE]")[0])); } });
  const { logs } = await capture(async () => {
    const res = await handleAnalyze(analyzeReq(), { OPENAI_API_KEY: "key" , DB: dbFailing(/$^/) }, USER);
    const reader = res.body.getReader();
    await reader.read();
    await reader.cancel();
    try { push.close(); } catch { /* 已隨取消關閉 */ }
    await settle();
  }, async () => new Response(upstream, { status: 200, headers: { "content-type": "text/event-stream" } }));
  assert.deepEqual(logs, []);
});

test("登入設定：AUTH_USERS 壞掉時仍拒絕登入，只記一次原因，且不含帳號或密碼紀錄", async () => {
  const env = { AUTH_USERS: '{"boss@corp.example":"pepper-hmac-sha256$600000$SECRETHASH",', AUTH_PEPPER: "p".repeat(40), AUTH_SECRET: "x".repeat(40) };
  const { logs } = await capture(async () => {
    assert.equal(configured(env), false, "fail closed");
    assert.equal(users(env).size, 0);
    assert.equal(users(env).size, 0);
  });
  assert.equal(logs.length, 1, `同一份壞設定只記一次：${logs.join(" | ")}`);
  assert.match(logs[0], /AUTH_USERS 不是有效的 JSON/);
  assert.doesNotMatch(logs[0], /boss|corp|SECRETHASH|pepper/, "JSON.parse 的錯誤訊息會夾帶原文，不可直接寫進紀錄");
});

/** 在最小的假 DOM 執行登入頁的內嵌腳本，回傳「不是我」按鈕的動作與主控台輸出 */
async function runLoginScript(storage) {
  const html = await loginPage("/", 1000).text();
  const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes("spi-last-user"));
  assert.ok(code, "登入頁要有記住帳號的內嵌腳本");
  const els = new Map(), warns = [];
  const el = (id) => {
    if (!els.has(id)) els.set(id, { id, value: "", textContent: "", hidden: false, style: {}, on: {}, focus() {}, setAttribute() {}, addEventListener(t, f) { this.on[t] = f; } });
    return els.get(id);
  };
  const ctx = {
    document: { getElementById: el },
    MutationObserver: class { observe() {} },
    console: { warn: (...a) => warns.push(a.map(String).join(" ")) },
    localStorage: storage,
  };
  vm.runInNewContext(code, ctx);
  return { el, warns };
}

test("登入頁：瀏覽器擋住儲存空間時照常可登入，主控台寫明原因", async () => {
  const blocked = () => { throw new Error("SecurityError: storage blocked"); };
  const { el, warns } = await runLoginScript({ getItem: blocked, removeItem: blocked });
  assert.equal(warns.length, 1);
  assert.match(warns[0], /讀取記住的帳號失敗.*storage blocked/);
  el("user").value = "someone";
  el("notMe").on.click();
  assert.equal(el("user").value, "", "清不掉紀錄也要能換帳號");
  assert.match(warns[1], /清除記住的帳號失敗.*storage blocked/);
});

test("登入頁：格式不符的舊紀錄清不掉時寫明原因，且不顯示那筆內容", async () => {
  const { el, warns } = await runLoginScript({ getItem: () => "<bad>", removeItem() { throw new Error("quota"); } });
  assert.equal(warns.length, 1);
  assert.match(warns[0], /清除記住的帳號失敗.*quota/);
  assert.doesNotMatch(warns[0], /<bad>/);
  assert.equal(el("user").value, "");
});

test("登入頁：儲存空間正常時主控台沒有輸出", async () => {
  const { warns, el } = await runLoginScript({ getItem: () => "a@b.co", removeItem() {} });
  el("notMe").on.click();
  assert.deepEqual(warns, []);
});

test("問題偵測：進度回報失敗時結果不變，並寫明原因", async () => {
  const rows = [];
  for (const board of ["B1", "B2", "B3"]) for (let i = 0; i < 12; i++) {
    const k = rows.length;
    rows.push({ board, group: "R0402", pad: `R${i}-1`, refdes: `R${i}`, pin: "1", idx: k, volume: 95 + ((k * 7) % 11), height: 120 + (k % 5), area: 98 + (k % 7), offx: (k % 5) - 2, offy: (k % 3) - 1, x: i * 2, y: 3 });
  }
  const st = { rows, specs: {}, stencil: 120, heightUnit: "um", step: { on: false }, group: "ALL", comp: null };
  const plain = await capture(() => detectIssues(structuredClone(st), () => {}));
  assert.deepEqual(plain.logs, [], "正常回報進度時沒有輸出");
  const broken = await capture(() => detectIssues(structuredClone(st), () => { throw new Error("port closed"); }));
  assert.deepEqual([...broken.value], [...plain.value], "進度回報失敗不影響偵測結果");
  assert.ok(broken.logs.some((l) => /問題偵測進度回報失敗.*port closed/.test(l)), broken.logs.join(" | "));
});

test("AI、登入與統計核心不再有空的 catch", () => {
  const dir = new URL("../src/core/", import.meta.url);
  const files = ["../cloudflare/ai.mjs", "../lib/auth-handler.mjs", ...fs.readdirSync(dir).filter((f) => f.endsWith(".mjs")).map((f) => `../src/core/${f}`)];
  for (const f of files) {
    const src = fs.readFileSync(new URL(f, import.meta.url), "utf8");
    assert.doesNotMatch(src, /catch\s*(\(\w*\))?\s*\{\s*\}/, f);
  }
});

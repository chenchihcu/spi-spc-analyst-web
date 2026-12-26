// Cloudflare /api/analyze 的多平台 (OpenAI / Antigravity / NVIDIA) 站方金鑰、模型選單、推理強度選單、自訂 Endpoint 與各平台獨立雙維度使用量限額測試：攔截 fetch，不呼叫真模型。金鑰只用伺服器 env，標頭金鑰（舊 BYOK）一律忽略。
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  handleAnalyze,
  DEFAULT_MODEL,
  DEFAULT_REASONING_EFFORT,
  ALLOWED_EFFORTS,
  MAX_TOKENS,
  OPENAI_CHAT_URL,
  ANTIGRAVITY_CHAT_URL,
  NVIDIA_CHAT_URL,
  PROVIDERS,
  DEFAULT_LIMITS,
  SERVER_KEY_LIMITS,
  extractUpstreamError,
  planUpstreamRetry,
  modelsUrlFromChatUrl,
  UPSTREAM_TIMEOUTS,
  parseFallbackModels,
  FALLBACK_CONCURRENCY,
  PROBE_LIMITS,
} from '../cloudflare/ai.mjs';
import { lookupModelPricing } from '../lib/ai-providers.mjs';

function createD1Stub() {
  const settings = new Map();
  const stats = new Map();
  const admins = new Set();
  return {
    stats,
    _stats: stats,
    _admins: admins,
    _settings: settings,
    prepare(sql) {
      let bound = [];
      const stmt = {
        bind(...args) { bound = args; return stmt; },
        async first() {
          if (sql.includes('FROM admin_roles')) {
            return admins.has(bound[0]) ? { ok: 1 } : null;
          }
          if (sql.includes('FROM system_settings WHERE key = ?')) {
            const val = settings.get(bound[0]);
            return val !== undefined ? { value: val } : null;
          }
          if (sql.includes('FROM stats WHERE key = ?')) {
            const val = stats.get(bound[0]);
            return val !== undefined ? { value: val } : null;
          }
          if (sql.includes('INTO stats') && sql.includes('RETURNING value')) {
            // 條件預留 UPSERT，與 SQLite 單一語句相同為不可分割：
            // 每日次數 bound=[key, now, limit]（+1 且未達上限）；月配額 bound=[key, amount, now, amount, limit, limit]（總額不超上限）
            if (sql.includes('SELECT ?, ?, ?')) {
              const [k, amount, , , limit] = bound, cur = stats.get(k) || 0;
              if (amount > limit || cur + amount > limit) return null;
              stats.set(k, cur + amount); return { value: cur + amount };
            }
            const [k, , limit] = bound, cur = stats.get(k);
            if (cur === undefined) { stats.set(k, 1); return { value: 1 }; }
            if (cur < limit) { stats.set(k, cur + 1); return { value: cur + 1 }; }
            return null;
          }
          return null;
        },
        async all() {
          if (sql.includes('FROM stats WHERE key IN')) {
            const results = bound.filter(k => stats.has(k)).map(k => ({ key: k, value: stats.get(k) }));
            return { results };
          }
          return { results: [] };
        },
        async run() {
          if (sql.includes('INTO system_settings')) {
            settings.set(bound[0], bound[1]);
          } else if (sql.includes('INTO stats')) {
            const k = bound[0], delta = Number(bound[1] || 0);
            stats.set(k, (stats.get(k) || 0) + delta);
          } else if (sql.includes('UPDATE stats SET value = MAX(value - 1, 0)')) {
            const k = bound[1];
            if (stats.has(k)) stats.set(k, Math.max(stats.get(k) - 1, 0));
          }
          return { success: true };
        },
      };
      return stmt;
    },
    async batch(stmts) {
      for (const s of stmts) await s.run();
      return [];
    },
  };
}

const ENV = { OPENAI_API_KEY: 'key', ANTIGRAVITY_API_KEY: 'agy', NVIDIA_API_KEY: 'nv-srv' , DB: createD1Stub() };
beforeEach(() => { ENV.DB.stats.clear(); ENV.DB._settings.clear(); ENV.DB._admins.clear(); });
const USER = { id: 'u1', email: 'test@example.com' };
const BODY = JSON.stringify({ payload: { 系統偵測問題清單: [{ 問題: '體積偏低', 事實: ['平均 82%'] }] } });

// 最小的 OpenAI Chat Completions 相容串流回應：一段文字 + usage + [DONE]
const sse = (model, text, finishReason = 'stop', usage = { prompt_tokens: 1000, completion_tokens: 500, total_tokens: 1500 }) => [
  { id: 'chatcmpl-1', object: 'chat.completion.chunk', model, choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] },
  { id: 'chatcmpl-1', object: 'chat.completion.chunk', model, choices: [{ index: 0, delta: {}, finish_reason: finishReason }], usage },
].map((d) => `data: ${JSON.stringify(d)}\n\n`).join('') + 'data: [DONE]\n\n';

async function postWithCapture(env, { finishReason = 'stop', headers = {}, body = BODY, user = USER, usage } = {}) {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const sent = JSON.parse(init.body);
    calls.push({ url: String(url), headers: init.headers, body: sent });
    return new Response(sse(sent.model, '分析結果', finishReason, usage), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    const req = new Request('https://spi.example/api/analyze', { method: 'POST', headers, body });
    const res = await handleAnalyze(req, env, user);
    return { res, text: await res.text(), calls };
  } finally {
    globalThis.fetch = realFetch;
  }
}

async function withFetch(impl, fn) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = impl;
  try { return await fn(); } finally { globalThis.fetch = realFetch; }
}

test('AI 預設模型為 gpt-6.1-terra 且推理能力為 high，GET 健康檢查回報各平台狀態與允許推理強度', async () => {
  assert.equal(DEFAULT_MODEL, 'gpt-6.1-terra');
  assert.equal(DEFAULT_REASONING_EFFORT, 'high');
  assert.deepEqual(ALLOWED_EFFORTS, ['high', 'medium', 'low']);
  assert.deepEqual(Object.keys(PROVIDERS), ['openai', 'antigravity', 'nvidia']);
  assert.ok(!PROVIDERS.openai.models.includes('o4-mini'));
  assert.ok(!PROVIDERS.openai.models.includes('gpt-6.1-terra-mini'));

  const res = await handleAnalyze(new Request('https://spi.example/api/analyze'), ENV, USER);
  const data = await res.json();
  assert.equal(data.provider, 'openai');
  assert.equal(data.model, 'gpt-6.1-terra');
  assert.equal(data.reasoningEffort, 'high');
  assert.deepEqual(data.allowedEfforts, ['high', 'medium', 'low']);
  assert.equal(data.hasServerKey, true);
  assert.deepEqual(data.limits, DEFAULT_LIMITS);
  assert.deepEqual(Object.keys(data.providers), ['openai', 'antigravity', 'nvidia']);
  assert.equal(data.providers.antigravity.defaultModel, 'gemini-3.8-flash');
});

test('送往 OpenAI 的請求使用預設模型 gpt-6.1-terra、reasoning_effort: high 與足夠的 max_completion_tokens', async () => {
  const { res, text, calls } = await postWithCapture(ENV);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('X-AI-Provider'), 'openai');
  assert.equal(res.headers.get('X-AI-Model'), 'gpt-6.1-terra');
  assert.equal(res.headers.get('X-AI-Reasoning-Effort'), 'high');
  assert.equal(text, '分析結果');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, OPENAI_CHAT_URL);
  assert.equal(calls[0].headers.Authorization, 'Bearer key');
  assert.equal(calls[0].body.model, 'gpt-6.1-terra');
  assert.equal(calls[0].body.reasoning_effort, 'high');
  assert.equal(calls[0].body.stream, true);
  assert.deepEqual(calls[0].body.stream_options, { include_usage: true });
  assert.equal(calls[0].body.max_completion_tokens, MAX_TOKENS);
  assert.ok(MAX_TOKENS >= 16000, `max_completion_tokens 過低會截斷回覆，實為 ${MAX_TOKENS}`);
});

test('Antigravity 平台切換：正確轉發對應端點、預設模型與站方金鑰；已移除的 Cursor 回 400 且不呼叫上游', async () => {
  // Antigravity 平台
  const rAgy = await postWithCapture(ENV, {
    headers: { 'X-AI-Provider': 'antigravity' },
  });
  assert.equal(rAgy.res.status, 200);
  assert.equal(rAgy.res.headers.get('X-AI-Provider'), 'antigravity');
  assert.equal(rAgy.res.headers.get('X-AI-Model'), 'gemini-3.8-flash');
  assert.equal(rAgy.calls[0].url, ANTIGRAVITY_CHAT_URL);
  assert.equal(rAgy.calls[0].headers.Authorization, 'Bearer agy');
  assert.equal(rAgy.calls[0].body.model, 'gemini-3.8-flash');

  // 舊前端設定仍送 Cursor：api.cursor.com 沒有 Chat Completions 路由，必須在呼叫上游前擋下，不可默默改送 OpenAI
  const rCur = await postWithCapture(ENV, {
    headers: { 'X-AI-Provider': 'cursor', 'X-Cursor-Key': 'user-cur-key', 'X-AI-Key': 'user-cur-key' },
  });
  assert.equal(rCur.res.status, 400);
  assert.equal(JSON.parse(rCur.text).code, 'provider_removed');
  assert.match(JSON.parse(rCur.text).error, /Cursor/);
  assert.equal(rCur.calls.length, 0);
});

test('模型與推理強度選單覆寫驗證，以及自訂 HTTPS Endpoint 與 SSRF 防護', async () => {
  // 模型／推理強度覆寫（站方金鑰、官方端點）
  const rCustom = await postWithCapture(ENV, {
    headers: { 'X-AI-Model': 'gpt-5.4', 'X-AI-Reasoning-Effort': 'low' },
  });
  assert.equal(rCustom.res.status, 200);
  assert.equal(rCustom.calls[0].url, OPENAI_CHAT_URL);
  assert.equal(rCustom.calls[0].body.model, 'gpt-5.4');
  assert.equal(rCustom.calls[0].body.reasoning_effort, 'low');
  assert.equal(rCustom.calls[0].headers.Authorization, 'Bearer key');

  // 自訂端點換網域：站方金鑰不送往自訂網域，400 且不呼叫上游（帶舊 BYOK 標頭也一樣）
  const rGw = await postWithCapture(ENV, {
    headers: { 'X-OpenAI-Key': 'user-custom-key', 'X-AI-Endpoint': 'https://gateway.example.com/v1/chat/completions' },
  });
  assert.equal(rGw.res.status, 400);
  assert.equal(rGw.calls.length, 0);

  // 非法推理強度應回傳 400
  const rBadEffort = await postWithCapture(ENV, { headers: { 'X-AI-Reasoning-Effort': 'extreme' } });
  assert.equal(rBadEffort.res.status, 400);

  // SSRF 防護：拒絕非 https 或內網位址
  for (const badUrl of ['http://api.openai.com/v1/chat', 'https://localhost:8080/v1', 'https://127.0.0.1/v1', 'https://192.168.1.1/v1']) {
    const rBadUrl = await postWithCapture(ENV, { headers: { 'X-AI-Endpoint': badUrl } });
    assert.equal(rBadUrl.res.status, 400, `應拒絕不安全端點 ${badUrl}`);
  }
});

test('標頭帶的金鑰（舊 BYOK）一律忽略：只用站方金鑰；伺服器未設定時標頭金鑰也不能用', async () => {
  const withSrv = await postWithCapture(ENV, { headers: { 'X-OpenAI-Key': 'user-custom-key', 'X-AI-Key': 'user-custom-key' } });
  assert.equal(withSrv.res.status, 200);
  assert.equal(withSrv.calls[0].headers.Authorization, 'Bearer key', '上游收到站方金鑰，不是標頭金鑰');
  const noSrv = await postWithCapture({}, { headers: { 'X-OpenAI-Key': 'user-custom-key' } });
  assert.equal(noSrv.res.status, 400);
  assert.match(JSON.parse(noSrv.text).error, /伺服器尚未設定 OpenAI API Key/);
  assert.equal(noSrv.calls.length, 0);
});

test('伺服器未設定金鑰時，回傳 400 說明請管理員設定', async () => {
  const req = new Request('https://spi.example/api/analyze', { method: 'POST', headers: { 'X-AI-Provider': 'antigravity' }, body: BODY });
  const res = await handleAnalyze(req, {}, USER);
  assert.equal(res.status, 400);
  const err = await res.json();
  assert.match(err.error, /Antigravity API Key/);
});

test('AI_MODEL 環境變數可覆寫預設模型', async () => {
  const { res, calls } = await postWithCapture({ ...ENV, AI_MODEL: 'o4-mini' });
  assert.equal(res.headers.get('X-AI-Model'), 'o4-mini');
  assert.equal(calls[0].body.model, 'o4-mini');
});

test('回覆達 length 上限時附加截斷提示', async () => {
  const { text } = await postWithCapture(ENV, { finishReason: 'length' });
  assert.match(text, /回覆已達長度上限/);
});

test('D1 全站共用使用量追蹤與雙維度限額攔截（B3-08：OpenAI 額滿 Antigravity 也擋）', async () => {
  const DB = createD1Stub();
  const envWithDb = { ...ENV, DB };

  // 1. 透過 PUT /api/analyze 設定 OpenAI 限額：每日上限 2 次、每月 Token 上限 5000、每月 USD 上限 $1.00
  const putReq = new Request('https://spi.example/api/analyze', {
    method: 'PUT',
    body: JSON.stringify({ provider: 'openai', limits: { dailyReqLimit: 2, monthlyTokenLimit: 50000, monthlyUsdLimit: 1.0 } }),
  });
  const putRes = await handleAnalyze(putReq, envWithDb, USER);
  assert.equal(putRes.status, 200);
  const putData = await putRes.json();
  assert.equal(putData.limits.dailyReqLimit, 2);
  assert.equal(putData.limits.monthlyTokenLimit, 50000);

  // 2. OpenAI 第 1、2 次呼叫（各消耗 2000 tokens）：成功
  const r1 = await postWithCapture(envWithDb, { usage: { prompt_tokens: 1000, completion_tokens: 1000, total_tokens: 2000 } });
  assert.equal(r1.res.status, 200);
  const r2 = await postWithCapture(envWithDb, { usage: { prompt_tokens: 1000, completion_tokens: 1000, total_tokens: 2000 } });
  assert.equal(r2.res.status, 200);

  // 3. OpenAI 第 3 次呼叫：超過每日呼叫次數上限 (2/2)，應回傳 429
  const r3 = await postWithCapture(envWithDb);
  assert.equal(r3.res.status, 429);
  const err3 = JSON.parse(r3.text);
  assert.equal(err3.code, 'daily_limit_exceeded');
  assert.equal(err3.provider, 'openai');
  assert.equal(err3.usage.dailyRequests, 2);
  assert.equal(err3.usage.monthlyTotalTokens, 4000);

  // 4. 此時切換至 Antigravity 平台：全站日次已滿（2/2），不得換 provider 繞過
  const rAgy = await postWithCapture(envWithDb, {
    headers: { 'X-AI-Provider': 'antigravity' },
    usage: { prompt_tokens: 600, completion_tokens: 400, total_tokens: 1000 },
  });
  assert.equal(rAgy.res.status, 429);
  assert.equal(JSON.parse(rAgy.text).code, 'daily_limit_exceeded');
  const agyGet = await handleAnalyze(new Request('https://spi.example/api/analyze?provider=antigravity'), envWithDb, USER);
  const agyData = await agyGet.json();
  assert.equal(agyData.provider, 'antigravity');
  assert.equal(agyData.usage.dailyRequests, 2, 'Antigravity 顯示全站日次');
  assert.equal(agyData.usage.monthlyTotalTokens, 4000, '月 token 全站共用');
  assert.equal(agyData.providers.openai.usage.dailyRequests, 2);

  // 5. 調高 OpenAI 每日次數上限至 10，但把每月 Token 上限調為 3500（低於目前已用 4000），應觸發每月 Token 上限 429
  await handleAnalyze(new Request('https://spi.example/api/analyze', {
    method: 'PUT',
    body: JSON.stringify({ provider: 'openai', limits: { dailyReqLimit: 10, monthlyTokenLimit: 3500, monthlyUsdLimit: 10.0 } }),
  }), envWithDb, USER);
  const r4 = await postWithCapture(envWithDb);
  assert.equal(r4.res.status, 429);
  const err4 = JSON.parse(r4.text);
  assert.equal(err4.code, 'monthly_token_limit_exceeded');
});

test('成本閘門：一般使用者自助調高上限，站方金鑰仍夾硬上限（標頭金鑰不能繞過）；管理者不受限', async () => {
  assert.deepEqual(SERVER_KEY_LIMITS, DEFAULT_LIMITS);
  const DB = createD1Stub();
  const envWithDb = { ...ENV, DB };
  const user = 'alice@example.com';
  // 自助把上限調到最高
  const put = await handleAnalyze(new Request('https://spi.example/api/analyze', {
    method: 'PUT',
    body: JSON.stringify({ provider: 'openai', limits: { dailyReqLimit: 500, monthlyTokenLimit: 10000000, monthlyUsdLimit: 500 } }),
  }), envWithDb, user);
  assert.equal(put.status, 200);
  // 種今日用量到硬上限（台北日期）
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  DB._stats.set(`ai:d:${user}:${day}:req`, DEFAULT_LIMITS.dailyReqLimit);
  // 伺服器金鑰：被硬上限擋下，回報的上限是預設值而非自助調高的 500
  const capped = await postWithCapture(envWithDb, { user });
  assert.equal(capped.res.status, 429);
  const cappedErr = JSON.parse(capped.text);
  assert.equal(cappedErr.code, 'daily_limit_exceeded');
  assert.equal(cappedErr.limits.dailyReqLimit, DEFAULT_LIMITS.dailyReqLimit);
  // 帶舊 BYOK 標頭金鑰：被忽略，仍被硬上限擋下
  const own = await postWithCapture(envWithDb, { user, headers: { 'X-OpenAI-Key': 'user-custom-key' } });
  assert.equal(own.res.status, 429);
  // 管理者：伺服器金鑰也不受硬上限限制
  DB._admins.add(user);
  const admin = await postWithCapture(envWithDb, { user });
  assert.equal(admin.res.status, 200);
});

test('recordUsage 依 gpt-6-astra 模型計價：1M 輸入 tokens 約 $10 累加', async () => {
  const DB = createD1Stub();
  const envWithDb = { ...ENV, DB };
  await postWithCapture(envWithDb, {
    headers: { 'X-AI-Model': 'gpt-6-astra' },
    usage: { prompt_tokens: 1_000_000, completion_tokens: 0, total_tokens: 1_000_000 },
  });
  const data = await (await handleAnalyze(new Request('https://spi.example/api/analyze'), envWithDb, USER)).json();
  assert.equal(lookupModelPricing('openai', 'gpt-6-astra').inputPricePerM, 10);
  assert.ok(data.usage.monthlyUsd >= 9.99, `預期約 $10，實際 ${data.usage.monthlyUsd}`);
});

test('extractUpstreamError 支援 Gemini 陣列與 OpenAI 物件', () => {
  const fromArray = extractUpstreamError('[{"error":{"message":"Resource has been exhausted (e.g. check quota).","code":429}}]');
  assert.equal(fromArray.message, 'Resource has been exhausted (e.g. check quota).');
  const fromObject = extractUpstreamError('{"error":{"message":"You exceeded your current quota"}}');
  assert.equal(fromObject.message, 'You exceeded your current quota');
  const limitZero = extractUpstreamError('{"error":{"message":"Quota exceeded, limit: 0, model: gemini-3.1-pro"}}');
  assert.equal(limitZero.hasLimitZero, true);
  assert.equal(planUpstreamRetry({ status: 429, headers: new Headers(), bodyText: limitZero.bodyText, attemptIndex: 0 }).retry, false);
});

test('Antigravity 429 陣列錯誤本文：解析上游 message 且不盲目重試 limit: 0', async () => {
  const gemini429 = JSON.stringify([{
    error: {
      code: 429,
      message: 'Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-3.1-pro',
      status: 'RESOURCE_EXHAUSTED',
    },
  }]);
  let calls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(gemini429, { status: 429, headers: { 'content-type': 'application/json' } });
  };
  try {
    const req = new Request('https://spi.example/api/analyze', {
      method: 'POST',
      headers: { 'X-AI-Provider': 'antigravity' },
      body: BODY,
    });
    const res = await handleAnalyze(req, ENV, USER);
    const text = await res.text();
    assert.equal(res.status, 200);
    assert.equal(calls, 1);
    assert.match(text, /429 Quota exceeded/);
    assert.match(text, /Google AI Studio/);
    assert.doesNotMatch(text, /Antigravity 回應 HTTP 429］/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('planUpstreamRetry：503 過載退避 2→4→8 秒，第 4 次放棄', () => {
  const body = JSON.stringify([{ error: { code: 503, message: 'This model is currently experiencing high demand.', status: 'UNAVAILABLE' } }]);
  const plan = (i) => planUpstreamRetry({ status: 503, headers: new Headers(), bodyText: body, attemptIndex: i });
  assert.deepEqual([0, 1, 2].map((i) => plan(i).waitMs), [2000, 4000, 8000]);
  assert.ok([0, 1, 2].every((i) => plan(i).retry));
  assert.equal(plan(3).reason, 'exhausted');
});

for (const [name, failTimes, expectFail] of [
  ['Gemini 503 high demand 連 3 次後成功', 3, false],
  ['Gemini 503 high demand 4 次皆失敗才放棄', 4, true],
]) {
  test(name, async () => {
    let calls = 0;
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      calls += 1;
      if (calls <= failTimes) {
        return new Response(JSON.stringify([{ error: { code: 503, message: 'This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.', status: 'UNAVAILABLE' } }]), {
          status: 503,
          headers: { 'Retry-After': '0' },
        });
      }
      const sent = JSON.parse(init.body);
      return new Response(sse(sent.model, '分析結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    try {
      const req = new Request('https://spi.example/api/analyze', {
        method: 'POST',
        headers: { 'X-AI-Provider': 'antigravity' },
        body: BODY,
      });
      const text = await (await handleAnalyze(req, ENV, USER)).text();
      assert.equal(calls, 4);
      if (expectFail) assert.match(text, /［AI 分析失敗：503 This model is currently experiencing high demand[^］]*已自動重試仍失敗/);
      else assert.equal(text, '分析結果');
    } finally {
      globalThis.fetch = realFetch;
    }
  });
}

test('短暫 429 配合 Retry-After: 0 自動重試後成功', async () => {
  let calls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls += 1;
    if (calls === 1) {
      return new Response(JSON.stringify({ error: { message: 'Rate limit', status: 'RESOURCE_EXHAUSTED' } }), {
        status: 429,
        headers: { 'Retry-After': '0' },
      });
    }
    const sent = JSON.parse(init.body);
    return new Response(sse(sent.model, '分析結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    const req = new Request('https://spi.example/api/analyze', {
      method: 'POST',
      headers: { 'X-AI-Provider': 'antigravity' },
      body: BODY,
    });
    const res = await handleAnalyze(req, ENV, USER);
    const text = await res.text();
    assert.equal(calls, 2);
    assert.equal(text, '分析結果');
    assert.doesNotMatch(text, /［AI 分析失敗/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('OpenAI 形狀 { error: { message } } 的 429 可讀取 message', async () => {
  const errBody = JSON.stringify({ error: { message: 'You exceeded your current quota', type: 'insufficient_quota' } });
  let calls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(errBody, { status: 429, headers: { 'Retry-After': '120' } });
  };
  try {
    const req = new Request('https://spi.example/api/analyze', { method: 'POST', headers: {}, body: BODY });
    const res = await handleAnalyze(req, ENV, USER);
    const text = await res.text();
    assert.equal(res.status, 200);
    assert.equal(calls, 1);
    assert.match(text, /You exceeded your current quota/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('modelsUrlFromChatUrl：…/chat/completions 轉為 …/models，其他形狀回 null', () => {
  assert.equal(modelsUrlFromChatUrl(OPENAI_CHAT_URL), 'https://api.openai.com/v1/models');
  assert.equal(modelsUrlFromChatUrl(ANTIGRAVITY_CHAT_URL), 'https://generativelanguage.googleapis.com/v1beta/openai/models');
  assert.equal(modelsUrlFromChatUrl('https://gateway.example.com/v1/responses'), null);
  assert.equal(modelsUrlFromChatUrl('not a url'), null);
});

test('GET ?models=1 以站方金鑰查詢上游可用模型（OpenAI 與 Antigravity，去掉 models/ 前綴）', async () => {
  const calls = [];
  const upstream = async (url, init) => {
    calls.push({ url: String(url), auth: init?.headers?.Authorization });
    const data = String(url).includes('googleapis')
      ? [{ id: 'models/gemini-3.1-pro-preview' }, { id: 'models/gemini-3.0-flash' }]
      : [{ id: 'o4-mini' }, { id: 'gpt-6.1-terra' }, { id: 'o4-mini' }];
    return Response.json({ object: 'list', data });
  };
  await withFetch(upstream, async () => {
    const rOai = await handleAnalyze(new Request('https://spi.example/api/analyze?models=1&provider=openai', {
      headers: {},
    }), ENV, USER);
    assert.equal(rOai.status, 200);
    assert.deepEqual(await rOai.json(), { ok: true, provider: 'openai', models: ['gpt-6.1-terra', 'o4-mini'] });

    const rAgy = await handleAnalyze(new Request('https://spi.example/api/analyze?models=1&provider=antigravity', {
    }), ENV, USER);
    assert.deepEqual((await rAgy.json()).models, ['gemini-3.0-flash', 'gemini-3.1-pro-preview']);
  });
  assert.deepEqual(calls, [
    { url: 'https://api.openai.com/v1/models', auth: 'Bearer key' },
    { url: 'https://generativelanguage.googleapis.com/v1beta/openai/models', auth: 'Bearer agy' },
  ]);
});

test('GET ?models=1：伺服器無金鑰 400、上游 401 回 502 並帶上游訊息、Cursor 回 provider_removed、自訂網域端點 400', async () => {
  let calls = 0;
  await withFetch(async () => {
    calls += 1;
    return Response.json({ error: { message: 'Incorrect API key provided', code: 'invalid_api_key' } }, { status: 401 });
  }, async () => {
    const rNoKey = await handleAnalyze(new Request('https://spi.example/api/analyze?models=1&provider=openai'), {}, USER);
    assert.equal(rNoKey.status, 400);
    assert.match((await rNoKey.json()).error, /OpenAI API Key/);

    const rBad = await handleAnalyze(new Request('https://spi.example/api/analyze?models=1&provider=openai', {
      headers: {},
    }), ENV, USER);
    assert.equal(rBad.status, 502);
    const bad = await rBad.json();
    assert.equal(bad.ok, false);
    assert.match(bad.error, /401 Incorrect API key provided/);

    const rCur = await handleAnalyze(new Request('https://spi.example/api/analyze?models=1&provider=cursor'), ENV, USER);
    assert.equal(rCur.status, 400);
    assert.equal((await rCur.json()).code, 'provider_removed');

    const rCustom = await handleAnalyze(new Request('https://spi.example/api/analyze?models=1&provider=openai', {
      headers: { 'X-AI-Endpoint': 'https://gateway.example.com/v1/responses' },
    }), ENV, USER);
    assert.equal(rCustom.status, 400, '站方金鑰不送往自訂網域');
    assert.match((await rCustom.json()).error, /站方 OpenAI 金鑰不能改用自訂 API 端點/);
  });
  assert.equal(calls, 1, '只有站方金鑰的標準端點會呼叫上游');
});

test('上游 404 模型不存在與路由不存在：串流失敗訊息附上修正指引', async () => {
  const cases = [
    {
      body: { error: { message: 'The model `gpt-6.1-terra-mini` does not exist or you do not have access to it.', type: 'invalid_request_error', code: 'model_not_found' } },
      expect: /［AI 分析失敗：404 The model `gpt-6.1-terra-mini` does not exist[^］]*檢查可用模型/,
    },
    {
      body: { message: 'Route POST:/v1/chat/completions not found', error: 'Not Found', statusCode: 404 },
      expect: /［AI 分析失敗：404 Route POST:\/v1\/chat\/completions not found[^］]*自訂 API 端點/,
    },
  ];
  for (const c of cases) {
    let calls = 0;
    await withFetch(async () => { calls += 1; return Response.json(c.body, { status: 404 }); }, async () => {
      const req = new Request('https://spi.example/api/analyze', { method: 'POST', headers: {}, body: BODY });
      const text = await (await handleAnalyze(req, ENV, USER)).text();
      assert.match(text, c.expect);
    });
    assert.equal(calls, 1, '404 不重試');
  }
});

for (const [name, timeoutTimes, startEffort] of [
  ['上游 524（100 秒未回應）改用推理強度 low 重試一次後成功', 1, 'high'],
  ['上游 524 降為 low 後仍逾時：只重試一次並提示改選較快模型', 2, 'high'],
  ['推理強度已是 low 時 524 不重試', 1, 'low'],
]) {
  test(name, async () => {
    const efforts = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const sent = JSON.parse(init.body);
      efforts.push(sent.reasoning_effort);
      if (efforts.length <= timeoutTimes) {
        return new Response('error code: 524', { status: 524, headers: { 'content-type': 'text/plain' } });
      }
      return new Response(sse(sent.model, '分析結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    try {
      const req = new Request('https://spi.example/api/analyze', {
        method: 'POST',
        headers: { 'X-AI-Provider': 'openai', 'X-AI-Reasoning-Effort': startEffort },
        body: BODY,
      });
      const text = await (await handleAnalyze(req, ENV, USER)).text();
      if (startEffort === 'low') {
        assert.deepEqual(efforts, ['low']);
        assert.match(text, /［AI 分析失敗：524 error code: 524。上游超過 100 秒未開始回應（OpenAI · gpt-6\.1-terra · 推理強度 low · 共等待 \d+ 秒）；請在 AI 設定改選較快的模型/);
      } else if (timeoutTimes === 1) {
        assert.deepEqual(efforts, ['high', 'low']);
        assert.equal(text, '（OpenAI 以推理強度 high 超過 100 秒未回應，已自動改用推理強度 low 重試）\n\n分析結果');
      } else {
        assert.deepEqual(efforts, ['high', 'low']);
        assert.match(text, /［AI 分析失敗：524 error code: 524。已自動改用推理強度 low 重試仍逾時（OpenAI · gpt-6\.1-terra · 推理強度 low · 共等待 \d+ 秒）/);
      }
    } finally {
      globalThis.fetch = realFetch;
    }
  });
}

const NV_HEADERS = { 'X-AI-Provider': 'nvidia' };
function nvReq(extra = {}) {
  return new Request('https://spi.example/api/analyze', { method: 'POST', headers: { ...NV_HEADERS, ...extra }, body: BODY });
}
// 永不回應、直到被 abort 的上游
function hangingFetch(signal) {
  return new Promise((_, reject) => {
    signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
  });
}
async function withShortWatchdog(fn) {
  const saved = { ...UPSTREAM_TIMEOUTS };
  UPSTREAM_TIMEOUTS.primaryHeaderMs = 80;
  UPSTREAM_TIMEOUTS.fallbackHeaderMs = 40;
  UPSTREAM_TIMEOUTS.raceDelayMs = 10;
  try { return await fn(); } finally { Object.assign(UPSTREAM_TIMEOUTS, saved); }
}

test('NVIDIA 524：不做降推理強度重試，訊息列出模型與結果', async () => {
  const sent = [];
  await withFetch(async (url, init) => {
    sent.push(JSON.parse(init.body));
    return new Response('error code: 524', { status: 524, headers: { 'content-type': 'text/plain' } });
  }, async () => {
    const text = await (await handleAnalyze(nvReq({ 'X-AI-Model': 'deepseek-ai/deepseek-r1', 'X-AI-Reasoning-Effort': 'high' }), ENV, USER)).text();
    assert.match(text, /［AI 分析失敗：NVIDIA 候選模型都沒有產出分析內容：deepseek-ai\/deepseek-r1（524 逾時）/);
  });
  assert.equal(sent.length, 1, 'NVIDIA 524 不重試');
  assert.equal(sent[0].reasoning_effort, 'high');
});

test('NVIDIA 選定模型排隊未回應：並行送出備援模型，第一個開始回應者勝出、其餘中止，結果開頭揭露實際模型', async () => {
  const sent = [];
  const aborted = [];
  await withShortWatchdog(() => withFetch(async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    init.signal.addEventListener('abort', () => aborted.push(body.model), { once: true });
    if (body.model !== 'minimaxai/minimax-m3.1-flash') return hangingFetch(init.signal);
    return new Response(sse(body.model, '分析結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }, async () => {
    const res = await handleAnalyze(nvReq({ 'X-AI-Model': 'openai/gpt-oss-20b', 'X-AI-Fallback-Models': 'z-ai/glm-5.3-flash,minimaxai/minimax-m3.1-flash' }), ENV, USER);
    const text = await res.text();
    assert.match(text, /^（NVIDIA openai\/gpt-oss-20b 等待 \d+ 秒未開始回應，已自動改用模型 minimaxai\/minimax-m3\.1-flash）\n\n分析結果$/);
  }));
  assert.deepEqual(sent.map((b) => b.model), ['openai/gpt-oss-20b', 'z-ai/glm-5.3-flash', 'minimaxai/minimax-m3.1-flash']);
  assert.deepEqual(aborted.sort(), ['openai/gpt-oss-20b', 'z-ai/glm-5.3-flash'], '落敗的請求被中止');
  const mm = sent[2];
  assert.equal(mm.reasoning_effort, 'low', '備援模型沿用推理強度');
  assert.deepEqual(Object.keys(mm).slice(0, 2), ['model', 'reasoning_effort']);
});

test('NVIDIA 備援候選排除小型／邊緣模型：小模型回應快會搶先勝出但分析品質不足；使用者自選的小模型照常送出', async () => {
  const { SMALL_MODEL_RE } = await import('../lib/ai-providers.mjs');
  for (const m of ['nvidia/nemotron-3.5-bolt-e4b', 'meta/llama-3.2-3b-instruct', 'nvidia/nemotron-nano-9b-v2', 'microsoft/phi-4-mini-instruct', 'meta/llama-3.1-8b-instruct', 'google/gemma-3n-e4b-it']) assert.ok(SMALL_MODEL_RE.test(m), m);
  for (const m of ['minimaxai/minimax-m3.1-flash', 'deepseek-ai/deepseek-v4.1-flash', 'openai/gpt-oss-20b', 'nvidia/nemotron-3.5-lightning-30b-a3b', 'google/gemma-4-31b-it', 'z-ai/glm-5.3-flash']) assert.ok(!SMALL_MODEL_RE.test(m), m);
  const sent = [];
  await withShortWatchdog(() => withFetch(async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body.model);
    if (body.model !== 'minimaxai/minimax-m3.1-flash') return hangingFetch(init.signal);
    return new Response(sse(body.model, '分析結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }, async () => {
    const text = await (await handleAnalyze(nvReq({ 'X-AI-Model': 'deepseek-ai/deepseek-v4.1-flash', 'X-AI-Fallback-Models': 'nvidia/nemotron-3.5-bolt-e4b,meta/llama-3.2-3b-instruct,minimaxai/minimax-m3.1-flash' }), ENV, USER)).text();
    assert.match(text, /已自動改用模型 minimaxai\/minimax-m3\.1-flash）/);
  }));
  assert.deepEqual(sent, ['deepseek-ai/deepseek-v4.1-flash', 'minimaxai/minimax-m3.1-flash'], '小模型不送出');
  sent.length = 0;
  await withFetch(async (url, init) => { const body = JSON.parse(init.body); sent.push(body.model); return new Response(sse(body.model, '分析結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } }); },
    async () => { await (await handleAnalyze(nvReq({ 'X-AI-Model': 'nvidia/nemotron-3.5-bolt-e4b' }), ENV, USER)).text(); });
  assert.deepEqual(sent, ['nvidia/nemotron-3.5-bolt-e4b'], '使用者自選的模型不被過濾');
});

test('NVIDIA 備援模型回應標頭但沒有任何 token：不算勝出，改由下一個有內容的模型勝出', async () => {
  await withShortWatchdog(() => withFetch(async (url, init) => {
    const body = JSON.parse(init.body);
    if (body.model === 'empty/model') return new Response('{"error":"backend unavailable"}\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
    if (body.model === 'good/model') {
      await new Promise((r) => setTimeout(r, 15));
      return new Response(sse(body.model, '分析結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    return hangingFetch(init.signal);
  }, async () => {
    const text = await (await handleAnalyze(nvReq({ 'X-AI-Fallback-Models': 'empty/model,good/model' }), ENV, USER)).text();
    assert.match(text, /已自動改用模型 good\/model）\n\n分析結果$/);
  }));
});

test('NVIDIA 所有候選都回應為空：失敗訊息帶出上游回應內容', async () => {
  await withShortWatchdog(() => withFetch(async () => new Response('{"error":"backend unavailable"}\n', { status: 200, headers: { 'content-type': 'text/event-stream' } }), async () => {
    const text = await (await handleAnalyze(nvReq({ 'X-AI-Fallback-Models': 'empty/model' }), ENV, USER)).text();
    assert.match(text, /openai\/gpt-oss-20b（回應為空：\{"error":"backend unavailable"\}）、empty\/model（回應為空/);
  }));
});

test('NVIDIA 備援工作池：同時最多 FALLBACK_CONCURRENCY 個，404 立即補下一個，直到有模型產出內容', async () => {
  const sent = [];
  let inFlight = 0, maxInFlight = 0;
  const models = Array.from({ length: 12 }, (_, i) => `gone/m${i}`).concat(['good/model']);
  await withShortWatchdog(() => withFetch(async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body.model);
    if (body.model === 'openai/gpt-oss-20b') return hangingFetch(init.signal);
    inFlight += 1; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 2));
    inFlight -= 1;
    if (body.model === 'good/model') return new Response(sse(body.model, '分析結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    return Response.json({ status: 404, detail: 'Function not found for account' }, { status: 404 });
  }, async () => {
    const text = await (await handleAnalyze(nvReq({ 'X-AI-Fallback-Models': models.join(',') }), ENV, USER)).text();
    assert.match(text, /已自動改用模型 good\/model）\n\n分析結果$/);
  }));
  assert.equal(sent.length, 14, '選定模型＋12 個 404＋勝出模型');
  assert.ok(maxInFlight <= FALLBACK_CONCURRENCY, `同時送出 ${maxInFlight} 個`);
});

test('NVIDIA 選定模型很快開始回應：不送備援模型', async () => {
  const sent = [];
  await withShortWatchdog(() => withFetch(async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body.model);
    return new Response(sse(body.model, '分析結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }, async () => {
    const text = await (await handleAnalyze(nvReq({ 'X-AI-Fallback-Models': 'a/b,c/d' }), ENV, USER)).text();
    assert.equal(text, '分析結果');
  }));
  assert.deepEqual(sent, ['openai/gpt-oss-20b']);
});

test('NVIDIA 選定模型 410 下架、404 帳號無此模型：立即改試下一個；全部失敗時列出每個模型的結果', async () => {
  const sent = [];
  await withShortWatchdog(() => withFetch(async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body.model);
    if (body.model === 'old/model') return Response.json({ status: 410, title: 'Gone', detail: 'end of life' }, { status: 410 });
    if (body.model === 'missing/model') return Response.json({ status: 404, title: 'Not Found', detail: 'Function not found for account' }, { status: 404 });
    return hangingFetch(init.signal);
  }, async () => {
    const text = await (await handleAnalyze(nvReq({ 'X-AI-Model': 'old/model', 'X-AI-Fallback-Models': 'missing/model,slow/model' }), ENV, USER)).text();
    assert.match(text, /［AI 分析失敗：NVIDIA 候選模型都沒有產出分析內容：old\/model（410 已下架）、missing\/model（404 帳號無此模型）、slow\/model（等待 \d+ 秒未開始回應）；/);
  }));
  assert.deepEqual(sent, ['old/model', 'missing/model', 'slow/model']);
});

test('NVIDIA 401 金鑰錯誤：不改試其他模型', async () => {
  const sent = [];
  await withFetch(async (url, init) => {
    sent.push(JSON.parse(init.body).model);
    return Response.json({ status: 401, title: 'Unauthorized', detail: 'Authentication failed' }, { status: 401 });
  }, async () => {
    const text = await (await handleAnalyze(nvReq({ 'X-AI-Fallback-Models': 'a/b,c/d' }), ENV, USER)).text();
    assert.match(text, /［AI 分析失敗：/);
  });
  assert.equal(sent.length, 1);
});

test('模型只輸出推理、沒有正文：顯示失敗原因而不是空白', async () => {
  const reasoningOnly = [
    `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: '思考中' } }] })}`,
    `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: '還在思考' }, finish_reason: 'length' }] })}`,
    'data: [DONE]',
    '',
  ].join('\n');
  await withFetch(async () => new Response(reasoningOnly, { status: 200, headers: { 'content-type': 'text/event-stream' } }), async () => {
    // 非即時清單服務商：串流結束時才判定
    const req = new Request('https://spi.example/api/analyze', { method: 'POST', headers: { 'X-AI-Model': 'gpt-5.4' }, body: BODY });
    const text = await (await handleAnalyze(req, ENV, USER)).text();
    assert.equal(text, '\n\n［AI 分析失敗：OpenAI gpt-5.4 只輸出推理、沒有正文（結束原因 length，推理約 7 字）；請把推理強度調低或改選其他模型］');
    // NVIDIA：只有推理的模型不算勝出，列在候選結果中
    const nvText = await (await handleAnalyze(nvReq({ 'X-AI-Model': 'nvidia/thinker' }), ENV, USER)).text();
    assert.match(nvText, /［AI 分析失敗：NVIDIA 候選模型都沒有產出分析內容：nvidia\/thinker（只有推理、沒有正文）；/);
  });
});

test('上游拒收 reasoning_effort（400）：去掉欄位重試一次', async () => {
  const sent = [];
  await withFetch(async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    if ('reasoning_effort' in body) return Response.json({ error: { message: 'Unsupported parameter: reasoning_effort' } }, { status: 400 });
    return new Response(sse(body.model, '分析結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }, async () => {
    const text = await (await handleAnalyze(nvReq({ 'X-AI-Model': 'meta/llama-next-70b' }), ENV, USER)).text();
    assert.equal(text, '分析結果');
  });
  assert.equal(sent.length, 2);
  assert.equal('reasoning_effort' in sent[1], false);
});

test('parseFallbackModels：排除選定模型、去重、格式檢查、最多 40 個', () => {
  assert.deepEqual(parseFallbackModels('a/b, a/b ,sel/x,bad model,c/d', 'sel/x'), ['a/b', 'c/d']);
  const many = Array.from({ length: 50 }, (_, i) => `m/${i}`).join(',');
  assert.equal(parseFallbackModels(many, 'x').length, 40);
  assert.deepEqual(parseFallbackModels('', 'x'), []);
});

test('NVIDIA：站方金鑰轉發到 NVIDIA 端點，用 max_tokens；所有模型都送 reasoning_effort，未指定時預設 low', async () => {
  const r = await postWithCapture(ENV, { headers: { 'X-AI-Provider': 'nvidia' } });
  assert.equal(r.res.status, 200);
  assert.equal(r.res.headers.get('X-AI-Provider'), 'nvidia');
  assert.equal(r.res.headers.get('X-AI-Model'), 'openai/gpt-oss-20b');
  assert.equal(r.res.headers.get('X-AI-Reasoning-Effort'), 'low');
  assert.equal(r.calls[0].url, NVIDIA_CHAT_URL);
  assert.equal(r.calls[0].headers.Authorization, 'Bearer nv-srv');
  assert.equal(r.calls[0].body.max_tokens, 16384);
  assert.equal('max_completion_tokens' in r.calls[0].body, false);
  assert.equal(r.calls[0].body.reasoning_effort, 'low');
  assert.match(r.text, /分析結果/);

  // 只帶金鑰標頭、未帶 X-AI-Provider 也判定為 NVIDIA
  // 只帶舊 BYOK 標頭、不指定服務商：標頭被忽略，不會切到 NVIDIA（預設 OpenAI）
  const rKeyOnly = await postWithCapture(ENV, { headers: { 'X-Nvidia-Key': 'nvapi-user-key' } });
  assert.equal(rKeyOnly.calls[0].url, OPENAI_CHAT_URL);

  // 即時清單或自訂的其他模型：同樣送使用者選的推理強度
  const rOther = await postWithCapture(ENV, {
    headers: { 'X-AI-Provider': 'nvidia', 'X-AI-Model': 'meta/llama-next-70b', 'X-AI-Reasoning-Effort': 'medium' },
  });
  assert.equal(rOther.res.status, 200);
  assert.equal(rOther.calls[0].body.model, 'meta/llama-next-70b');
  assert.equal(rOther.calls[0].body.reasoning_effort, 'medium');
  assert.equal(rOther.res.headers.get('X-AI-Reasoning-Effort'), 'medium');
});

test('NVIDIA：站方 NVIDIA_API_KEY；伺服器無金鑰回 400；OpenAI 與 Antigravity 的請求欄位不變', async () => {
  const rSrv = await postWithCapture({ DB: createD1Stub(), NVIDIA_API_KEY: 'nv-srv' }, { headers: { 'X-AI-Provider': 'nvidia' } });
  assert.equal(rSrv.calls[0].headers.Authorization, 'Bearer nv-srv');

  const rNone = await postWithCapture({}, { headers: { 'X-AI-Provider': 'nvidia' } });
  assert.equal(rNone.res.status, 400);
  assert.match(JSON.parse(rNone.text).error, /NVIDIA API Key/);
  assert.equal(rNone.calls.length, 0);

  for (const headers of [{}, { 'X-AI-Provider': 'antigravity' }]) {
    const r = await postWithCapture(ENV, { headers });
    assert.deepEqual(Object.keys(r.calls[0].body), ['model', 'reasoning_effort', 'max_completion_tokens', 'stream', 'stream_options', 'messages']);
    assert.equal(r.calls[0].body.max_completion_tokens, MAX_TOKENS);
  }
});

test('NVIDIA：免費帳號費用累計為 0，不計日次、用量鍵與全站配額分開（B3-08）', async () => {
  const db = createD1Stub();
  const env = { DB: db, NVIDIA_API_KEY: 'nv-srv' };
  const r = await postWithCapture(env, {
    headers: { 'X-AI-Provider': 'nvidia' },
    usage: { prompt_tokens: 1000000, completion_tokens: 500000, total_tokens: 1500000 },
  });
  assert.equal(r.res.status, 200);
  const data = await (await handleAnalyze(new Request('https://spi.example/api/analyze?provider=nvidia'), env, USER)).json();
  assert.equal(data.provider, 'nvidia');
  assert.equal(data.providers.nvidia.usage.dailyRequests, 0, 'NVIDIA 不計日次');
  assert.equal(data.providers.nvidia.usage.monthlyTotalTokens, 1500000);
  assert.equal(data.providers.nvidia.usage.monthlyUsd, 0);
  assert.deepEqual(data.providers.nvidia.pricing, { inputPerM: 0, outputPerM: 0 });
  assert.equal(data.providers.openai.usage.dailyRequests, 0);
  assert.equal(data.providers.antigravity.usage.dailyRequests, 0);
  assert.deepEqual(lookupModelPricing('nvidia', 'meta/llama-next-70b'), { inputPricePerM: 0, outputPricePerM: 0, pricingSource: 'provider_max', modelId: 'meta/llama-next-70b' });
});

test('NVIDIA：GET ?models=1 查帳號當下的模型清單；429 訊息說明免費帳號上限', async () => {
  assert.equal(modelsUrlFromChatUrl(NVIDIA_CHAT_URL), 'https://integrate.api.nvidia.com/v1/models');
  const calls = [];
  await withFetch(async (url, init) => {
    calls.push({ url: String(url), auth: init?.headers?.Authorization });
    return Response.json({ object: 'list', data: [{ id: 'openai/gpt-oss-120b' }, { id: 'meta/llama-next-70b' }] });
  }, async () => {
    const res = await handleAnalyze(new Request('https://spi.example/api/analyze?models=1&provider=nvidia', {
    }), ENV, USER);
    assert.deepEqual(await res.json(), { ok: true, provider: 'nvidia', models: ['meta/llama-next-70b', 'openai/gpt-oss-120b'] });
  });
  assert.deepEqual(calls, [{ url: 'https://integrate.api.nvidia.com/v1/models', auth: 'Bearer nv-srv' }]);

  await withFetch(async () => new Response(JSON.stringify({ status: 429, title: 'Too Many Requests', detail: 'rate limit' }), {
    status: 429, headers: { 'retry-after': '60' },
  }), async () => {
    const res = await handleAnalyze(new Request('https://spi.example/api/analyze', {
      method: 'POST', headers: { 'X-AI-Provider': 'nvidia' }, body: BODY,
    }), ENV, USER);
    assert.match(await res.text(), /AI 分析失敗：.*免費帳號速率或額度已達上限/);
  });
});

test('NVIDIA 模型可用性驗證：GET ?probe=1 以極短請求實測，能產出正文才算可用（只有推理不算）', async () => {
  const saved = { ...PROBE_LIMITS };
  PROBE_LIMITS.perModelMs = 40;
  const sent = [];
  try {
    await withFetch(async (url, init) => {
      const body = JSON.parse(init.body);
      sent.push(body);
      if (body.model === 'gone/model') return Response.json({ status: 404, detail: 'Function not found for account' }, { status: 404 });
      if (body.model === 'slow/model') return hangingFetch(init.signal);
      if (body.model === 'empty/model') return new Response('', { status: 200, headers: { 'content-type': 'text/event-stream' } });
      if (body.model === 'think/model') return new Response(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: '想' }, finish_reason: 'length' }] })}\n\ndata: [DONE]\n\n`, { status: 200, headers: { 'content-type': 'text/event-stream' } });
      return new Response(sse(body.model, 'ok'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }, async () => {
      const res = await handleAnalyze(new Request('https://spi.example/api/analyze?probe=1&provider=nvidia', {
        headers: { 'X-AI-Probe-Models': 'gone/model,slow/model,good/model,empty/model,think/model' },
      }), ENV, USER);
      const j = await res.json();
      assert.equal(j.ok, true);
      assert.deepEqual(j.available, ['good/model']);
      assert.equal(j.results['gone/model'], '404 帳號無此模型');
      assert.match(j.results['slow/model'], /^等待 \d+ 秒未開始回應$/);
      assert.equal(j.results['empty/model'], '回應為空');
      assert.equal(j.results['think/model'], '只有推理、沒有正文');
      assert.match(j.results['good/model'], /^可用（[\d.]+ 秒開始回應）$/);
    });
  } finally {
    Object.assign(PROBE_LIMITS, saved);
  }
  assert.equal(sent.length, 5);
  assert.equal(sent[0].max_tokens, 512);
  assert.equal(sent[0].reasoning_effort, 'low');
  assert.deepEqual(sent[0].messages, [{ role: 'user', content: 'Reply with: ok' }]);
});

test('模型可用性驗證：伺服器沒有金鑰回 400；非即時清單服務商不支援', async () => {
  const r1 = await handleAnalyze(new Request('https://spi.example/api/analyze?probe=1&provider=nvidia', { headers: { 'X-AI-Probe-Models': 'a/b' } }), {}, USER);
  assert.equal(r1.status, 400);
  assert.match((await r1.json()).error, /NVIDIA API Key/);
  const r2 = await handleAnalyze(new Request('https://spi.example/api/analyze?probe=1&provider=openai', { headers: { 'X-AI-Probe-Models': 'a/b' } }), ENV, USER);
  assert.equal(r2.status, 400);
});

test('上游拒收輸出上限（400 提到 max_tokens）：降為 8192 重試一次', async () => {
  const sent = [];
  await withFetch(async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body.max_tokens);
    if (body.max_tokens > 8192) return Response.json({ error: { message: 'max_tokens must be <= 8192' } }, { status: 400 });
    return new Response(sse(body.model, '分析結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }, async () => {
    const text = await (await handleAnalyze(nvReq(), ENV, USER)).text();
    assert.equal(text, '分析結果');
  });
  assert.deepEqual(sent, [16384, 8192]);
});

test('NVIDIA 選定模型只推理不出正文：備援中先產出正文的模型勝出，落敗請求中止時沒有未處理的 rejection', async () => {
  const unhandled = [];
  const onUnhandled = (e) => unhandled.push(e);
  process.on('unhandledRejection', onUnhandled);
  try { await withShortWatchdog(() => withFetch(async (url, init) => {
    const body = JSON.parse(init.body);
    if (body.model === 'openai/gpt-oss-20b') {
      // 持續送推理 token、永遠不出正文
      const enc = new TextEncoder();
      let n = 0;
      const stream = new ReadableStream({
        async pull(c) {
          // 真實 fetch 的本文在請求中止後讀取會 reject（AbortError）
          if (init.signal.aborted) { c.error(Object.assign(new Error('aborted'), { name: 'AbortError' })); return; }
          if (n > 200) { c.close(); return; }
          n += 1;
          await new Promise((r) => setTimeout(r, 2));
          c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: '想' } }] })}\n\n`));
        },
      });
      return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    return new Response(sse(body.model, '分析結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }, async () => {
    const text = await (await handleAnalyze(nvReq({ 'X-AI-Fallback-Models': 'answer/model' }), ENV, USER)).text();
    assert.match(text, /已自動改用模型 answer\/model）\n\n分析結果$/);
  }));
    await new Promise((r) => setTimeout(r, 50));
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
  assert.deepEqual(unhandled, [], '落敗請求不可留下未處理的 rejection');
});

test('健檢 M3：同時送出多個分析請求，每日上限仍只放行上限數量', async () => {
  const DB = createD1Stub();
  const env = { ...ENV, DB };
  await handleAnalyze(new Request('https://spi.example/api/analyze', { method: 'PUT', body: JSON.stringify({ provider: 'openai', limits: { dailyReqLimit: 2, monthlyTokenLimit: 1000000, monthlyUsdLimit: 100 } }) }), env, USER);
  let upstreamCalls = 0;
  const statuses = await withFetch(async (url, init) => {
    upstreamCalls++;
    const sent = JSON.parse(init.body);
    return new Response(sse(sent.model, '結果'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }, async () => Promise.all(Array.from({ length: 5 }, async () => {
    const res = await handleAnalyze(new Request('https://spi.example/api/analyze', { method: 'POST', body: BODY }), env, USER);
    await res.text();
    return res.status;
  })));
  assert.deepEqual(statuses.slice().sort(), [200, 200, 429, 429, 429]);
  assert.equal(upstreamCalls, 2, '只有放行的 2 個請求呼叫上游');
  const day = [...DB.stats.entries()].find(([k]) => /^ai:d:.*:req$/.test(k));
  assert.equal(day[1], 2, '今日次數記 2 次，不多記也不少記');
});

test('健檢 M3：使用者中途取消串流仍記帳；上游完全沒回應時退回預留的次數', async () => {
  const DB = createD1Stub();
  const env = { ...ENV, DB };
  // 上游送出一段文字後停住（不送 usage），使用者此時取消
  let sentFirst;
  const firstChunk = new Promise((r) => { sentFirst = r; });
  await withFetch(async (url, init) => {
    const sent = JSON.parse(init.body);
    const enc = new TextEncoder();
    // 與真的 fetch 相同：請求被 abort 時，回應本文以 AbortError 中斷
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(enc.encode(`data: ${JSON.stringify({ model: sent.model, choices: [{ index: 0, delta: { content: '部分結果'.repeat(50) } }] })}\n\n`));
        init.signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')));
        sentFirst();
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }, async () => {
    const res = await handleAnalyze(new Request('https://spi.example/api/analyze', { method: 'POST', body: BODY }), env, USER);
    const reader = res.body.getReader();
    await firstChunk;
    await reader.read();
    await reader.cancel();
    // 等 start() 的 finally 記帳完成
    for (let i = 0; i < 50 && ![...DB.stats.keys()].some((k) => k.endsWith(':in_tok')); i++) await new Promise((r) => setTimeout(r, 10));
  });
  const get = (re) => ([...DB.stats.entries()].find(([k]) => re.test(k)) || [, 0])[1];
  assert.ok(get(/:in_tok$/) > 0, '取消後仍記輸入 tokens');
  assert.ok(get(/:out_tok$/) > 0, '取消後仍記輸出 tokens');
  assert.equal(get(/^ai:d:.*:req$/), 1);

  // 上游連線失敗：不佔次數
  const DB2 = createD1Stub();
  await withFetch(async () => { throw new TypeError('fetch failed'); }, async () => {
    const res = await handleAnalyze(new Request('https://spi.example/api/analyze', { method: 'POST', body: BODY }), { ...ENV, DB: DB2 }, USER);
    assert.match(await res.text(), /AI 分析失敗/);
  });
  const day2 = [...DB2.stats.entries()].find(([k]) => /^ai:d:.*:req$/.test(k));
  assert.equal(day2 ? day2[1] : 0, 0, '上游沒回應時退回預留的次數');
});

test('健檢 H1：站方金鑰不會送到自訂端點（分析、模型清單、模型驗證三條路徑都擋，帶舊 BYOK 標頭也擋）', async () => {
  const evil = 'https://attacker.example/v1/chat/completions';
  const seen = [];
  await withFetch(async (url, init) => {
    seen.push({ url: String(url), auth: init?.headers?.Authorization || '' });
    return new Response('{}', { status: 200 });
  }, async () => {
    // 分析
    const rPost = await handleAnalyze(new Request('https://spi.example/api/analyze', {
      method: 'POST', headers: { 'X-AI-Endpoint': evil }, body: BODY,
    }), ENV, USER);
    assert.equal(rPost.status, 400);
    assert.match((await rPost.json()).error, /站方.*金鑰.*自訂 API 端點/);
    // 模型清單
    const rList = await handleAnalyze(new Request('https://spi.example/api/analyze?models=1&provider=openai', {
      headers: { 'X-AI-Endpoint': evil },
    }), ENV, USER);
    assert.equal(rList.status, 400);
    // 模型驗證
    const rProbe = await handleAnalyze(new Request('https://spi.example/api/analyze?probe=1&provider=openai', {
      headers: { 'X-AI-Endpoint': evil, 'X-AI-Probe-Models': 'gpt-5' },
    }), ENV, USER);
    assert.equal(rProbe.status, 400);
  });
  assert.deepEqual(seen, [], '伺服器金鑰沒有被送出任何請求');

  // 伺服器金鑰仍可用在服務商自己的網域（同 origin 不同路徑也放行）
  const rSame = await postWithCapture(ENV, { headers: { 'X-AI-Endpoint': OPENAI_CHAT_URL } });
  assert.equal(rSame.res.status, 200);
  assert.equal(rSame.calls[0].url, OPENAI_CHAT_URL);
  assert.equal(rSame.calls[0].headers.Authorization, 'Bearer key');

  // 帶舊 BYOK 標頭金鑰也不能送往自訂端點（標頭被忽略，仍是站方金鑰）
  const rUser = await postWithCapture(ENV, { headers: { 'X-OpenAI-Key': 'mine-123', 'X-AI-Endpoint': evil } });
  assert.equal(rUser.res.status, 400);
  assert.equal(rUser.calls.length, 0);
});

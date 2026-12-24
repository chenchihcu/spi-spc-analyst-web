// 清單外高嚴重度 AI 配額/成本閘門迴歸測試：probe 記帳、endpoint path 鎖定、
// 配額 fail-closed、月配額預留防並發超支、付費模型 allowlist 與未知模型最高費率。
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAnalyze } from '../cloudflare/ai.mjs';
import { lookupModelPricing } from '../lib/ai-providers.mjs';

function createD1Stub({ fail = false } = {}) {
  const settings = new Map();
  const stats = new Map();
  return {
    stats,
    prepare(sql) {
      let bound = [];
      const stmt = {
        bind(...args) { bound = args; return stmt; },
        async first() {
          if (fail) throw new Error('D1 unavailable');
          if (sql.includes('FROM admin_roles')) return null;
          if (sql.includes('FROM system_settings')) return settings.has(bound[0]) ? { value: settings.get(bound[0]) } : null;
          if (sql.includes('RETURNING value')) {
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
          if (fail) throw new Error('D1 unavailable');
          if (sql.includes('FROM stats WHERE key IN')) {
            return { results: bound.filter((k) => stats.has(k)).map((k) => ({ key: k, value: stats.get(k) })) };
          }
          return { results: [] };
        },
        async run() {
          if (fail) throw new Error('D1 unavailable');
          if (sql.includes('INTO system_settings')) settings.set(bound[0], bound[1]);
          else if (sql.includes('INTO stats')) stats.set(bound[0], (stats.get(bound[0]) || 0) + Number(bound[1] || 0));
          else if (sql.includes('UPDATE stats SET value = MAX(value - 1, 0)')) {
            if (stats.has(bound[1])) stats.set(bound[1], Math.max(stats.get(bound[1]) - 1, 0));
          }
          return { success: true };
        },
      };
      return stmt;
    },
    async batch(stmts) { for (const s of stmts) await s.run(); return []; },
  };
}

const BODY = JSON.stringify({ payload: { 系統偵測問題清單: [{ 問題: '體積偏低', 事實: ['平均 82%'] }] } });
const sse = 'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1000,"completion_tokens":500}}\n\ndata: [DONE]\n\n';

async function withFetch(impl, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = impl;
  try { return await fn(); } finally { globalThis.fetch = real; }
}
const okFetch = (calls) => async (url, init) => {
  calls.push(String(url));
  return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
};
const post = (env, headers = {}) => handleAnalyze(
  new Request('https://spi.example/api/analyze', { method: 'POST', headers, body: BODY }), env, 'u1');

test('probe 計入每日額度且 DB 異常 fail-closed', async () => {
  const calls = [];
  const env = { NVIDIA_API_KEY: 'nv-key', DB: createD1Stub() };
  await withFetch(okFetch(calls), async () => {
    const url = 'https://spi.example/api/analyze?probe=1&provider=nvidia';
    const r1 = await handleAnalyze(new Request(url, { headers: { 'X-AI-Probe-Models': 'a/b' } }), env, 'u1');
    assert.equal(r1.status, 200);
    const dayKey = [...env.DB.stats.keys()].find((k) => k.includes(':d:') && k.endsWith(':req'));
    assert.equal(env.DB.stats.get(dayKey), 1, 'probe 一批應計 1 次每日額度');
  });
  const badEnv = { NVIDIA_API_KEY: 'nv-key', DB: createD1Stub({ fail: true }) };
  const calls2 = [];
  await withFetch(okFetch(calls2), async () => {
    const r = await handleAnalyze(new Request('https://spi.example/api/analyze?probe=1&provider=nvidia',
      { headers: { 'X-AI-Probe-Models': 'a/b' } }), badEnv, 'u1');
    assert.equal(r.status, 503);
    assert.equal(calls2.length, 0, 'DB 異常時不得呼叫上游');
  });
});

test('自訂 endpoint 同網域任意 path/query 被擋', async () => {
  const calls = [];
  const env = { OPENAI_API_KEY: 'sk-test', DB: createD1Stub() };
  await withFetch(okFetch(calls), async () => {
    for (const ep of ['https://api.openai.com/v1/files', 'https://api.openai.com/v1/chat/completions?x=1']) {
      const r = await post(env, { 'X-AI-Endpoint': ep });
      assert.equal(r.status, 400, ep);
    }
    assert.equal(calls.length, 0);
  });
});

test('配額 DB 異常或未設定時分析 fail-closed，不呼叫上游', async () => {
  const calls = [];
  await withFetch(okFetch(calls), async () => {
    assert.equal((await post({ OPENAI_API_KEY: 'sk-test', DB: createD1Stub({ fail: true }) })).status, 503);
    assert.equal((await post({ OPENAI_API_KEY: 'sk-test' })).status, 503);
    assert.equal(calls.length, 0);
  });
});

test('月配額預留：並發旗艦模型不超 $5 上限，完成後沖正為實際用量', async () => {
  const calls = [];
  const env = { OPENAI_API_KEY: 'sk-test', DB: createD1Stub() };
  const slowFetch = async (url) => { calls.push(String(url)); await new Promise((r) => setTimeout(r, 50));
    return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } }); };
  await withFetch(slowFetch, async () => {
    // astra 預估上限約 $0.8+/次，20 並發只有預留得下的能通過，其餘 429 且不呼叫上游
    const results = await Promise.all(Array.from({ length: 20 }, () =>
      post(env, { 'X-AI-Model': 'gpt-6-astra' }).then(async (r) => ({ status: r.status, text: await r.text() }))));
    const ok = results.filter((r) => r.status === 200).length;
    assert.ok(ok >= 1 && ok <= 6, `通過 ${ok} 次應受月預留限制`);
    assert.equal(calls.length, ok);
    const costKey = [...env.DB.stats.keys()].find((k) => k.endsWith(':ucost'));
    // 實際用量：1000*10 + 500*50 = 35000 ucost/次，沖正後不得留預留金額
    assert.equal(env.DB.stats.get(costKey), ok * 35000);
  });
});

test('付費服務商自訂模型被擋，未知模型以最高費率估價', async () => {
  const calls = [];
  const env = { OPENAI_API_KEY: 'sk-test', DB: createD1Stub() };
  await withFetch(okFetch(calls), async () => {
    const r = await post(env, { 'X-AI-Model': 'some-expensive-model' });
    assert.equal(r.status, 400);
    assert.equal(calls.length, 0);
  });
  const rates = lookupModelPricing('openai', 'some-expensive-model');
  assert.deepEqual([rates.inputPricePerM, rates.outputPricePerM], [10, 50]);
});

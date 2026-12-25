// AI 服務商一致性（靜態）：頁面與後端依型錄能力欄位分支，不比對服務商名稱；共用按鈕名稱與型錄同步
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AI_CHECK_MODELS_BTN, AI_PROVIDER_CATALOG } from '../lib/ai-providers.mjs';
import { formatUpstreamFailureMessage } from '../cloudflare/ai.mjs';

const html = ['ui/ai.mjs', 'next/ai.tsx', 'next/settings.tsx', 'next/engine.mjs'].map((f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8')).join('\n');
const server = readFileSync(new URL('../cloudflare/ai.mjs', import.meta.url), 'utf8');

test('後端錯誤訊息不比對服務商名稱；三個服務商用同一個按鈕名稱', () => {
  assert.doesNotMatch(server, /provLabel\s*===|PROVIDERS\.nvidia/);
  assert.doesNotMatch(server, /更新模型清單/);
  for (const p of AI_PROVIDER_CATALOG) {
    const msg = formatUpstreamFailureMessage(p.label, 404, { message: 'The model `x` does not exist', code: 'model_not_found' }, false);
    assert.match(msg, new RegExp(`「${AI_CHECK_MODELS_BTN}」`), p.id);
    const zero = formatUpstreamFailureMessage(p.label, 429, { message: 'limit: 0', hasLimitZero: true }, false);
    assert.ok(zero.includes(p.ui.consoleName), `${p.id} 額度為 0 時指向 ${p.ui.consoleName}`);
  }
});

test('頁面 AI 設定不手寫各服務商欄位，按鈕名稱與型錄相同', () => {
  assert.match(html, new RegExp(`AI_CHECK_MODELS_BTN\\s*=\\s*"${AI_CHECK_MODELS_BTN}"`));
  assert.doesNotMatch(html, /更新模型清單/);
  assert.doesNotMatch(html, /data-ai-prov="(?:openai|antigravity|nvidia)"/, '服務商切換鈕由型錄產生');
  // 金鑰只在伺服器（階段 1-5 拿掉 BYOK）：頁面不留金鑰輸入欄、清除入口，也不送金鑰標頭
  assert.doesNotMatch(html, /id="inAiKey|id="btnAiClearKey"|X-AI-Key|headerName/, '不留 BYOK 金鑰欄位與標頭');
  assert.doesNotMatch(server, /x-ai-key|headerKey/, 'Worker 不接受標頭金鑰');
  assert.doesNotMatch(html, /<option value="o4-mini"/, '不留已移除的靜態模型選項');
});

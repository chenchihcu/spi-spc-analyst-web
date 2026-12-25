// 健檢 Low「CSP 允許 'unsafe-inline'」：先上只回報版（Content-Security-Policy-Report-Only），
// script-src 改列 build 時算出的內嵌 script 雜湊；正式擋的 CSP 暫不變。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inlineScriptHashes, reportOnlyCsp } from '../lib/csp.mjs';
import { handleCspReport, resetCspReportRateLimit, summarizeCspReports } from '../lib/csp-report.mjs';
import { CSP } from '../lib/security-headers.mjs';
import { build } from '../tools/build-cloudflare.mjs';
import { loginPage, logoutPage } from '../lib/auth-handler.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const scriptSrc = (policy) => policy.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src '));

test('內嵌 script 雜湊：只算沒有 src 的 script，依內容逐字計算並去重', () => {
  const html = '<script src="/vendor/a.js"></script><script>var a=1;</script><script type="module">\nb()\n</script><script>var a=1;</script>';
  assert.deepEqual(inlineScriptHashes(html), [sha('var a=1;'), sha('\nb()\n')]);
  assert.deepEqual(inlineScriptHashes('<p>沒有 script</p>'), []);
});

test('只回報版 CSP：script-src 不含 unsafe-inline，其他指令與正式 CSP 相同', () => {
  const p = reportOnlyCsp([sha('x')]);
  assert.equal(scriptSrc(p), `script-src 'self' ${sha('x')}`);
  assert.ok(!scriptSrc(p).includes('unsafe-inline'));
  const others = (s) => s.split(';').map((d) => d.trim())
    .filter((d) => !d.startsWith('script-src ') && !d.startsWith('report-uri ') && !d.startsWith('report-to ')).join('; ');
  assert.equal(others(p), others(CSP), '除了 script-src 與回報指令以外與正式 CSP 一致');
  assert.ok(p.includes('report-uri /api/csp-report'), '違規 POST 到同站蒐集端點（舊格式）');
  assert.ok(p.includes('report-to csp-report'), '違規 POST 到同站蒐集端點（Reporting API）');
  assert.match(scriptSrc(CSP), /'unsafe-inline'/, '正式擋的 CSP 這一版仍保留，等只回報版確認沒有違規再換');
});

test('build 產物：首頁、登入頁、登出頁的每段內嵌 script 都有對應雜湊，Worker 送出只回報標頭', async () => {
  const infoPath = path.join(ROOT, '.build', 'build-info.mjs');
  const previous = fs.existsSync(infoPath) ? fs.readFileSync(infoPath) : null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spi-csp-'));
  try {
    const { scriptHashes } = await build({ out: path.join(dir, 'dist') });
    const home = fs.readFileSync(path.join(dir, 'dist', 'index.html'), 'utf8');
    const pages = [home, await loginPage('/').text(), await loginPage('/', 600000, true).text(), await logoutPage().text()];
    for (const h of pages.flatMap(inlineScriptHashes)) assert.ok(scriptHashes.includes(h), `缺少雜湊 ${h}`);
    assert.ok(inlineScriptHashes(home).length >= 1 && inlineScriptHashes(pages[1]).length >= 1, '首頁與登入頁確實有內嵌 script');

    // Worker（workerd 條件讀 .build/build-info.mjs）：每個回應都帶只回報標頭，正式 CSP 不變
    const script = `const { handleRequest } = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'cloudflare', 'worker.mjs')).href)});
const r = await handleRequest(new Request('https://example.test/'), {});
process.stdout.write(JSON.stringify({ ro: r.headers.get('content-security-policy-report-only'), csp: r.headers.get('content-security-policy') }));`;
    const r = spawnSync(process.execPath, ['--conditions=workerd', '--input-type=module', '-e', script], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const got = JSON.parse(r.stdout);
    assert.equal(got.ro, reportOnlyCsp(scriptHashes));
    assert.equal(got.csp, CSP);
  } finally {
    if (previous) fs.writeFileSync(infoPath, previous); else fs.rmSync(infoPath, { force: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Node 測試環境（lib/version.mjs 沒有雜湊）不送只回報標頭', async () => {
  const { handleRequest } = await import('../cloudflare/worker.mjs');
  const r = await handleRequest(new Request('https://example.test/'), {});
  assert.equal(r.headers.get('content-security-policy-report-only'), null);
  assert.equal(r.headers.get('content-security-policy'), CSP);
});

test('違規摘要去敏：blocked 去 query、document 只留路徑、雜訊丟棄', () => {
  const legacy = { 'csp-report': { 'document-uri': 'https://example.test/?share=secret-token', 'violated-directive': "script-src 'self'", 'effective-directive': 'script-src', 'blocked-uri': 'https://cdn.example.test/x.js?v=1#frag', disposition: 'report' } };
  assert.deepEqual(summarizeCspReports(legacy), [
    { directive: 'script-src', blocked: 'https://cdn.example.test/x.js', document: '/', disposition: 'report' },
  ]);
  const modern = [{ type: 'csp-violation', body: { documentURL: 'https://example.test/login?next=/', effectiveDirective: 'script-src-elem', blockedURL: 'inline', disposition: 'report' } },
    { type: 'deprecation', body: {} }];
  assert.deepEqual(summarizeCspReports(modern), [
    { directive: 'script-src-elem', blocked: 'inline', document: '/login', disposition: 'report' },
  ]);
  assert.deepEqual(summarizeCspReports({ nope: 1 }), []);
  assert.deepEqual(summarizeCspReports([{ type: 'csp-violation', body: { effectiveDirective: '!!bad' } }]), []);
});

test('蒐集端點：POST 兩種格式回 204 並寫摘要 log；方法/型別/大小/壞 JSON 分別擋下', async () => {
  resetCspReportRateLimit();
  const lines = [];
  const log = (m) => lines.push(m);
  const post = (body, type) => new Request('https://example.test/api/csp-report', {
    method: 'POST', headers: { 'content-type': type }, body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  let r = await handleCspReport(post({ 'csp-report': { 'document-uri': 'https://example.test/', 'effective-directive': 'script-src', 'blocked-uri': 'eval' } }, 'application/csp-report'), { log });
  assert.equal(r.status, 204);
  r = await handleCspReport(post([{ type: 'csp-violation', body: { documentURL: 'https://example.test/', effectiveDirective: 'img-src', blockedURL: 'https://x.test/a.png?q=1' } }], 'application/reports+json'), { log });
  assert.equal(r.status, 204);
  assert.deepEqual(lines, [
    'csp-report directive=script-src blocked=eval document=/ disposition=report',
    'csp-report directive=img-src blocked=https://x.test/a.png document=/ disposition=report',
  ]);
  assert.equal((await handleCspReport(new Request('https://example.test/api/csp-report'), { log })).status, 405);
  assert.equal((await handleCspReport(post('{}', 'text/plain'), { log })).status, 415);
  assert.equal((await handleCspReport(post('not json', 'application/json'), { log })).status, 400);
  assert.equal((await handleCspReport(post('x'.repeat(20 * 1024), 'application/json'), { log })).status, 413);
  assert.equal(lines.length, 2, '被擋下的請求不寫 log');
});

test('蒐集端點 log 限流：每分鐘最多 60 行，超過仍回 204', async () => {
  resetCspReportRateLimit();
  const lines = [];
  const many = Array.from({ length: 20 }, () => ({ type: 'csp-violation', body: { documentURL: 'https://example.test/', effectiveDirective: 'script-src', blockedURL: 'inline' } }));
  for (let i = 0; i < 5; i++) {
    const r = await handleCspReport(new Request('https://example.test/api/csp-report', {
      method: 'POST', headers: { 'content-type': 'application/reports+json' }, body: JSON.stringify(many),
    }), { log: (m) => lines.push(m), now: 1_000_000 });
    assert.equal(r.status, 204);
  }
  assert.equal(lines.length, 60);
  resetCspReportRateLimit();
});

test('Worker 路由：/api/csp-report 未登入、未設定儲存也收（登入頁違規不漏）', async () => {
  const { handleRequest } = await import('../cloudflare/worker.mjs');
  const r = await handleRequest(new Request('https://example.test/api/csp-report', {
    method: 'POST', headers: { 'content-type': 'application/csp-report' },
    body: JSON.stringify({ 'csp-report': { 'document-uri': 'https://example.test/login', 'effective-directive': 'script-src', 'blocked-uri': 'inline' } }),
  }), {});
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('content-security-policy'), CSP, '正式 CSP 不變');
});

test('違規摘要去敏：路徑 token/長 hex/UUID 段落遮罩，非 http/https 只記 scheme', () => {
  const token = 'Ab3_-xY9'.repeat(2) + 'Ab3_-x'; // 22 碼 base64url
  assert.equal(token.length, 22);
  const hex = '0123456789abcdef'.repeat(4);
  const uuid = '123e4567-e89b-12d3-a456-426614174000';
  const payload = { 'csp-report': {
    'document-uri': `https://example.test/share/${token}?x=1`,
    'effective-directive': 'script-src',
    'blocked-uri': `https://cdn.example.test/${uuid}/${hex}.js?v=1`,
    disposition: 'report',
  } };
  assert.deepEqual(summarizeCspReports(payload), [
    { directive: 'script-src', blocked: 'https://cdn.example.test/[uuid]/[hex].js', document: '/share/[token]', disposition: 'report' },
  ]);
  const schemes = [
    [{ 'csp-report': { 'document-uri': 'data:text/html;base64,SGVsbG8=', 'effective-directive': 'script-src', 'blocked-uri': 'data:text/javascript,alert(1)' } },
     { directive: 'script-src', blocked: 'data', document: 'data', disposition: 'report' }],
    [{ 'csp-report': { 'document-uri': `blob:https://example.test/${uuid}`, 'effective-directive': 'img-src', 'blocked-uri': `blob:https://example.test/${uuid}` } },
     { directive: 'img-src', blocked: 'blob', document: 'blob', disposition: 'report' }],
  ];
  for (const [input, expected] of schemes) assert.deepEqual(summarizeCspReports(input), [expected]);
});

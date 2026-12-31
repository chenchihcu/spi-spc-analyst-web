// 健檢 Low「CSP 允許 'unsafe-inline'」：正式 CSP 的 script-src 只允許本站檔案與 build 時算出的內嵌 script 雜湊，
// 其他內嵌 script 一律擋下並回報。真實瀏覽器裡的阻擋行為見 tests/flows/login.flow.spec.mjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { enforcedCsp, inlineScriptHashes } from '../lib/csp.mjs';
import { handleCspReport, resetCspReportRateLimit, summarizeCspReports } from '../lib/csp-report.mjs';
import { CSP } from '../lib/security-headers.mjs';
import { build, cspScriptHashes } from '../tools/build-cloudflare.mjs';
import { loginPage, logoutPage } from '../lib/auth-handler.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const scriptSrc = (policy) => policy.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src '));

test('內嵌 script 雜湊：只算沒有 src 的 script，依內容逐字計算並去重', () => {
  const html = '<script src="/vendor/a.js"></script><script>var a=1;</script><script type="module">\nb()\n</script><script>var a=1;</script>';
  assert.deepEqual(inlineScriptHashes(html), [sha('var a=1;'), sha('\nb()\n')]);
  assert.deepEqual(inlineScriptHashes('<p>沒有 script</p>'), []);
});

test('內嵌 script 雜湊：CRLF 先換成 LF 再算（瀏覽器解析 HTML 時會先換行正規化）', () => {
  assert.deepEqual(inlineScriptHashes('<script>\r\na()\r\nb()\r</script>'), [sha('\na()\nb()\n')]);
});

test('正式 CSP：script-src 不含 unsafe-inline，只列本站與雜湊；其餘指令不變；違規照樣回報', () => {
  const p = enforcedCsp([sha('x')]);
  assert.equal(scriptSrc(p), `script-src 'self' ${sha('x')}`);
  assert.equal(scriptSrc(CSP), "script-src 'self'", '沒有雜湊的基底不放行任何內嵌 script');
  const others = p.split(';').map((d) => d.trim()).filter((d) => !d.startsWith('script-src ')).join('; ');
  assert.equal(others, "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; frame-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'; report-uri /api/csp-report; report-to csp-report");
});

test('build 產物：首頁、登入頁、登出頁的每段內嵌 script 都有對應雜湊，Worker 送出會擋的標頭', async () => {
  const infoPath = path.join(ROOT, '.build', 'build-info.mjs');
  const previous = fs.existsSync(infoPath) ? fs.readFileSync(infoPath) : null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spi-csp-'));
  try {
    const { scriptHashes } = await build({ out: path.join(dir, 'dist') });
    const home = fs.readFileSync(path.join(dir, 'dist', 'index.html'), 'utf8');
    const pages = [home, await loginPage('/').text(), await loginPage('/', 600000, true).text(), await logoutPage().text()];
    for (const h of pages.flatMap(inlineScriptHashes)) assert.ok(scriptHashes.includes(h), `缺少雜湊 ${h}`);
    assert.ok(inlineScriptHashes(home).length >= 1 && inlineScriptHashes(pages[1]).length >= 1, '首頁與登入頁確實有內嵌 script');

    // Worker（workerd 條件讀 .build/build-info.mjs）：每個回應都帶會擋的標頭，不再送只回報標頭
    const script = `const { handleRequest } = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'cloudflare', 'worker.mjs')).href)});
const r = await handleRequest(new Request('https://example.test/'), {});
process.stdout.write(JSON.stringify(Object.fromEntries(r.headers)));`;
    const r = spawnSync(process.execPath, ['--conditions=workerd', '--input-type=module', '-e', script], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const got = JSON.parse(r.stdout);
    assert.equal(got['content-security-policy'], enforcedCsp(scriptHashes));
    assert.equal(got['content-security-policy-report-only'], undefined);
    assert.equal(got['reporting-endpoints'], 'csp-report="/api/csp-report"', 'report-to 要有對應的端點');
  } finally {
    if (previous) fs.writeFileSync(infoPath, previous); else fs.rmSync(infoPath, { force: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('build：任何一頁算不出內嵌 script 雜湊就停止，不部署打不開的首頁', async () => {
  await assert.rejects(cspScriptHashes('<html><body>沒有內嵌程式</body></html>'), /首頁.*雜湊/);
});

test('沒有雜湊時（Node 測試環境）內嵌 script 一律不放行，不退回 unsafe-inline', async () => {
  const { handleRequest } = await import('../cloudflare/worker.mjs');
  const r = await handleRequest(new Request('https://example.test/'), {});
  assert.equal(r.headers.get('content-security-policy'), enforcedCsp([]));
  assert.doesNotMatch(scriptSrc(r.headers.get('content-security-policy')), /unsafe-inline/);
  assert.equal(r.headers.get('content-security-policy-report-only'), null);
});

test('畫面原始碼不用行內事件屬性或 javascript: 網址（正式 CSP 會擋，按了沒反應）', () => {
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.(m?[jt]sx?|mts|html)$/.test(e.name)) files.push(f); } };
  walk(path.join(ROOT, 'src'));
  files.push(path.join(ROOT, 'lib', 'auth-handler.mjs'), path.join(ROOT, 'vendor', 'login-auth.js'));
  assert.ok(files.length > 50);
  const bad = files.filter((f) => /<[a-z][^<>]*\son[a-z]+\s*=\s*\\?["']|["'`=]javascript:/i.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(bad.map((f) => path.relative(ROOT, f)), []);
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
  assert.equal(summarizeCspReports({ 'csp-report': { ...legacy['csp-report'], disposition: 'enforce' } })[0].disposition, 'enforce', '擋下的違規記為 enforce');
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
  assert.equal(r.headers.get('content-security-policy'), enforcedCsp([]));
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

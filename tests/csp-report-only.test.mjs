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
  const others = (s) => s.split(';').map((d) => d.trim()).filter((d) => !d.startsWith('script-src ')).join('; ');
  assert.equal(others(p), others(CSP), '除了 script-src 以外與正式 CSP 一致');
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

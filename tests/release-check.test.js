const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'tools/release-check.js'), 'utf8');

// Exercise the real orchestration without recursively launching this test suite.
// 部署首頁的替身：release-check 改掃 tools/release-home.mjs 建置的首頁與它打包的本專案原始碼（健檢 H4）。
// 測試不實際打包，release-home 回報一個假首頁檔與真實的原始碼模組清單（含四條核准的診斷與 HAS_API 那一行）。
const { APP_VERSION } = { APP_VERSION: (fs.readFileSync(path.join(root, 'lib/version.mjs'), 'utf8').match(/APP_VERSION = "([^"]+)"/) || [])[1] };
const HOME_FILE = '.build/release-home-fixture.html';
const HOME_HTML = `<!doctype html><html><body><p class="ver">版本 <b id="appVer">${APP_VERSION}</b><span class="built"> · 更新 <b id="appBuilt"></b></span></p><div id="root"></div><script>loadScript("vendor/chart-4.4.1.umd.min.js")</script></body></html>`;
const HOME_MODULES = ['src/render/problem-map.mjs', 'src/render/view3d.mjs', 'src/next/boot-share.mjs', 'src/next/App.tsx'];
function run(args, { testFailure = false, secret = false, htmlOverride = null, srcExtra = null, homeFail = false, uiGate = null, readmeOverride = null, drift = false, baselineDiff = false } = {}) {
  let tests = 0, scans = 0, result, exit;
  const fakeFs = Object.create(fs);
  const isHome = (file) => String(file).replace(/\\/g, '/').endsWith(HOME_FILE);
  const isExtra = (file) => String(file).endsWith('release-extra.mjs');
  fakeFs.existsSync = (file) => isHome(file) || (srcExtra !== null && isExtra(file)) || fs.existsSync(file);
  fakeFs.readFileSync = (file, ...rest) => String(file).endsWith('release-sentinel.txt')
    ? 'sk-' + 'A'.repeat(24)
    : isHome(file) ? (htmlOverride !== null ? htmlOverride : HOME_HTML)
    : srcExtra !== null && isExtra(file) ? srcExtra
    : readmeOverride !== null && String(file).endsWith('README.md') ? readmeOverride : fs.readFileSync(file, ...rest);
  vm.runInNewContext(source, {
    __dirname: path.join(root, 'tools'),
    require(name) {
      if (name === 'fs') return fakeFs;
      if (name === 'path') return path;
      if (name === 'child_process') return { execSync(command) {
        if (command === 'node tools/ui-gate-run.mjs --check --json') {
          return JSON.stringify(uiGate || { gated: true, triggered: false, valid: true, reason: 'no watched change vs base' });
        }
        if (command === 'node tools/release-home.mjs') {
          if (homeFail) throw Object.assign(new Error('build'), { status: 1, stderr: 'vite build failed' });
          return JSON.stringify({ file: HOME_FILE, modules: srcExtra !== null ? [...HOME_MODULES, 'release-extra.mjs'] : HOME_MODULES }) + '\n';
        }
        if (command === 'node tools/build-spa.mjs --check') {
          if (drift) throw Object.assign(new Error('drift'), { status: 1, stdout: 'DRIFT: windows-parity' });
          return 'OK';
        }
        if (command === 'node tools/gen-baseline.mjs --check tests/fixtures/baseline-p1-2.json') {
          if (baselineDiff) throw Object.assign(new Error('baseline'), { status: 1, stdout: 'BASELINE DIFF at:\n/compareRuns/x/specA' });
          return 'BASELINE IDENTICAL';
        }
        if (command.startsWith('node --test ')) {
          tests++;
          if (testFailure) throw Object.assign(new Error('test failure'), { status: 1, stdout: '# fail 1\nnot ok 1 - sentinel' });
          return '# pass 3\n# skipped 0\n';
        }
        assert.equal(command, 'git ls-files --cached --others --exclude-standard');
        scans++;
        return secret ? 'release-sentinel.txt\n' : '';
      } };
      throw new Error(`Unexpected module ${name}`);
    },
    console: { log: s => { result = JSON.parse(s); }, error() {} },
    process: { argv: ['node', 'release-check.js', '--json', ...args], exit: n => { exit = n; } }
  });
  return { tests, scans, result, exit };
}

test('release scans do not launch tests or claim release readiness', () => {
  const r = run(['--scans-only']);
  assert.equal(r.tests, 0);
  assert.equal(r.scans, 1);
  assert.equal(r.result.checks.tests.status, 'not-run');
  assert.equal(r.result.overall, 'SCAN ONLY');
  assert.equal(r.exit, 0);
  assert.deepEqual(Object.keys(r.result.checks).sort(), ['a11y', 'baseline', 'changelog', 'debug', 'deps', 'docs', 'secrets', 'sync', 'tests', 'ui-gate', 'version']);
});

test('統計輸出與基準檔不一致會阻擋發布', () => {
  const ok = run(['--scans-only']);
  assert.equal(ok.result.checks.baseline.status, 'pass');
  const r = run(['--scans-only'], { baselineDiff: true });
  assert.equal(r.result.checks.baseline.status, 'fail');
  assert.ok(r.result.checks.baseline.messages.some((m) => m.includes('/compareRuns/x/specA')));
  assert.equal(r.result.overall, 'BLOCKED');
  assert.equal(r.exit, 1);
});

test('lib／HTML 分岔會阻擋發布', () => {
  const r = run(['--scans-only'], { drift: true });
  assert.equal(r.result.checks.sync.status, 'fail');
  assert.equal(r.result.overall, 'BLOCKED');
});

test('README 主頁籤數與程式不符時 docs 為 FAIL', () => {
  assert.equal(run(['--scans-only']).result.checks.docs.status, 'pass');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8').replace(/\d+ 個主頁籤/, '14 個主頁籤');
  const r = run(['--scans-only'], { readmeOverride: readme });
  assert.equal(r.result.checks.docs.status, 'fail');
  assert.equal(r.result.overall, 'BLOCKED');
});

test('release scan allows only the five reviewed runtime diagnostics（掃部署首頁打包的本專案原始碼）', () => {
  const clean = run(['--scans-only']);
  assert.equal(clean.result.checks.debug.status, 'pass');
  assert.deepEqual(clean.result.checks.debug.messages, ['FACT: 無 console 輸出、debugger、alert、TODO、本機位址']);

  const unexpected = run(['--scans-only'], { srcExtra: 'export const x = 1;\nconsole.log("unexpected diagnostic");\n' });
  assert.equal(unexpected.result.checks.debug.status, 'warn');
  assert.deepEqual(unexpected.result.checks.debug.messages, ['FACT: console 輸出 1 處']);
});

test('健檢 H4：版本、除錯殘留、鎖版掃的是部署首頁，不是舊版 spi-spc.html', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools/release-check.js'), 'utf8');
  assert.doesNotMatch(src, /read\("spi-spc\.html"\)/, 'release-check 不再讀 spi-spc.html 當掃描對象');
  // 首頁版本錯誤會擋下發布
  const bad = run(['--scans-only'], { htmlOverride: HOME_HTML.replace(APP_VERSION, 'v10.x') });
  assert.equal(bad.result.checks.version.status, 'fail');
  // 首頁未鎖版的 CDN 會擋下發布
  const loose = run(['--scans-only'], { htmlOverride: HOME_HTML.replace('</body>', '<script src="https://cdn.example.com/lib.min.js"></script></body>') });
  assert.equal(loose.result.checks.deps.status, 'fail');
  // 首頁建置失敗不能當成通過
  const fail = run(['--scans-only'], { homeFail: true });
  assert.equal(fail.result.checks.version.status, 'fail');
  assert.equal(fail.result.checks.debug.status, 'fail');
  assert.equal(fail.result.overall, 'BLOCKED');
});

test('scan-only mode still blocks detected secrets', () => {
  const r = run(['--scans-only'], { secret: true });
  assert.equal(r.tests, 0);
  assert.equal(r.result.checks.secrets.status, 'fail');
  assert.equal(r.result.overall, 'BLOCKED');
  assert.equal(r.exit, 1);
});

test('release check warns when ui-gate is triggered but invalid', () => {
  const { result, exit } = run(['--scans-only'], { uiGate: {
    gated: true,
    triggered: true,
    valid: false,
    reason: 'no gate result yet',
    failing: ['G6'],
    rerun: 'node tools/ui-gate-run.mjs --repo /tmp',
  } });
  assert.equal(result.checks['ui-gate'].status, 'warn');
  assert.ok(result.checks['ui-gate'].messages.some((m) => /verify:ui|ui-gate-run/.test(m)));
  assert.equal(result.overall, 'SCAN ONLY');
  assert.equal(exit, 0);
});

test('default release check launches tests once and propagates failure', () => {
  for (const testFailure of [false, true]) {
    const r = run([], { testFailure });
    assert.equal(r.tests, 1);
    assert.equal(r.scans, 1);
    assert.equal(r.result.checks.tests.status, testFailure ? 'fail' : 'pass');
    assert.equal(r.exit, testFailure ? 1 : 0);
  }
});

test('CI invokes the full release gate once without a second full suite', () => {
  const yaml = fs.readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8');
  const commands = [...yaml.matchAll(/^\s+run:\s*(.+)\r?$/gm)].map(m => m[1].trim());
  assert.equal(commands.filter(c => c === 'npm run release-check').length, 1);
  assert.equal(commands.filter(c => c === 'npm run test:slow').length, 1,
    '.github/workflows/test.yml must run npm run test:slow exactly once; npm test uses reduced simulation samples and cannot establish false-alarm calibration.');
  assert.ok(!commands.includes('npm test'));
  assert.ok(!commands.includes('npm run release-check:scans'));
  assert.ok(commands.includes('npm run build:cloudflare'));
  assert.ok(commands.includes('npx wrangler deploy --dry-run'));
  assert.equal(commands.filter((c) => c === 'npm run verify:ui').length, 1,
    'workflow must run verify:ui once when UI gate watch paths change');
  assert.equal(commands.filter((c) => c === 'npx playwright install chromium').length, 1);
  assert.ok(yaml.includes('steps.ui_gate.outputs.triggered'));
});

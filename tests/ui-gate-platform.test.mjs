// 內建 UI 關卡的分平台基準圖（institution-governance 規格 2026-12-16-01，FR-1～FR-4）。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfig, treeHash } from '../tools/validate-web-ui/scripts/ui-gate.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runner = fs.readFileSync(path.join(root, 'tools/validate-web-ui/scripts/ui-gate.mjs'), 'utf8');

function withConfig(patch, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-gate-platform-'));
  try {
    const base = JSON.parse(fs.readFileSync(path.join(root, '.ui-gate.json'), 'utf8'));
    fs.writeFileSync(path.join(dir, '.ui-gate.json'), JSON.stringify({ ...base, ...patch }));
    return fn(loadConfig(dir));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

test('基準圖資料夾依目前作業系統決定', () => {
  const { config, errors } = loadConfig(root);
  assert.deepEqual(errors, []);
  assert.equal(config.baselineDir, `tests/ui-baseline/${process.platform}`);
});

test('沒有 {platform} 的設定維持原路徑；其他佔位字樣是設定錯誤', () => {
  withConfig({ baselineDir: 'shots' }, ({ config, errors }) => {
    assert.equal(config.baselineDir, 'shots');
    assert.deepEqual(errors, []);
  });
  withConfig({ baselineDir: 'shots/{os}' }, ({ errors }) => assert.ok(errors.some((e) => e.includes('{os}'))));
});

test('Windows（CI）與 macOS 都有每頁每個寬度的基準圖，根目錄不留舊圖', () => {
  const { config } = loadConfig(root);
  const expected = config.pages.flatMap((p) => config.viewports.map((v) => `${p.name}.${v.name}.png`)).sort();
  for (const platform of ['win32', 'darwin']) {
    assert.deepEqual(fs.readdirSync(path.join(root, 'tests/ui-baseline', platform)).sort(), expected, platform);
  }
  assert.deepEqual(fs.readdirSync(path.join(root, 'tests/ui-baseline')).filter((f) => f.endsWith('.png')), []);
});

test('只換基準圖或關卡設定也會觸發關卡，並對應到登入頁流程', () => {
  const { config } = loadConfig(root);
  for (const glob of ['tests/ui-baseline/**', '.ui-gate.json']) {
    assert.ok(config.watch.includes(glob), glob);
    assert.ok(config.features.some((f) => f.paths.includes(glob)), glob);
  }
  assert.match(treeHash(root, config), /^[0-9a-f]{64}$/);
});

test('一般執行不得自動寫入缺少的基準圖', () => {
  assert.match(runner, /updateSnapshots: 'none'/);
});

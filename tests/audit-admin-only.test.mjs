// 健檢 Low「稽核紀錄所有登入者可讀」：改成只限管理者（吾皇 2026-12-23 決定）
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudHarness } from './_cloud-harness.mjs';

test('稽核紀錄：管理者可讀，非管理者回 403 且不帶任何紀錄', async () => {
  const h = await createCloudHarness();
  try {
    h.db.prepare("INSERT INTO audit_log (seq, at, by, action, target_type, target_id, detail) VALUES (1, 1700000000001, 'u', 'create', 'record', 'rec_1', '{}')").run();
    const admin = await h.fetch('/api/records?audit=1');
    assert.equal(admin.status, 200);
    assert.equal((await admin.json()).entries.length, 1);

    for (const q of ['/api/records?audit=1', '/api/records?audit=1&before=5']) {
      const viewer = await h.fetch(q, {}, true);
      assert.equal(viewer.status, 403, q);
      const body = await viewer.json();
      assert.equal(body.error, '只有管理者可以查看稽核紀錄');
      assert.equal(body.entries, undefined, '不回傳任何稽核內容');
    }
    // 其他清單仍照常可讀
    assert.equal((await h.fetch('/api/records?counts=1', {}, true)).status, 200);
  } finally {
    await h.close?.();
  }
});

// 稽核紀錄測試（原 tests/migration-sql.test.mjs 中測正式模組 lib/repo、lib/records-core 的案例；遷移工具已移除）
import test from 'node:test';
import assert from 'node:assert/strict';

test('G-1 & G-3: 稽核頁單列狀態映射與分享 6 碼 ID 回傳', async () => {
  const { Repo } = await import('../lib/repo.mjs');

  const rows = [
    { seq: 6, at: 106, by: 'u', action: 'create', target_type: 'record', target_id: 'rec_live', detail: JSON.stringify({ done: true }), target_exists: 1 },
    { seq: 5, at: 105, by: 'u', action: 'create', target_type: 'record', target_id: 'rec_gone', detail: JSON.stringify({ done: true }), target_exists: 0 },
    { seq: 4, at: 104, by: 'u', action: 'delete', target_type: 'record', target_id: 'rec_gone', detail: JSON.stringify({ done: true }), target_exists: 0 },
    { seq: 3, at: 103, by: 'migration', action: 'migrate_exclude', target_type: 'record', target_id: 'rec_ex', detail: JSON.stringify({ reason: 'test' }), target_exists: 0 },
    { seq: 2, at: 102, by: 'u', action: 'create', target_type: 'record', target_id: 'rec_inc', detail: JSON.stringify({ done: false }), target_exists: 0 },
    { seq: 1, at: 101, by: 'u', action: 'share_create', target_type: 'share', target_id: 'abcdef1234567890_share', detail: JSON.stringify({ name: 'S' }), target_exists: 0 },
  ];

  const mockDb = {
    prepare: () => ({
      bind: () => ({
        all: async () => ({ results: rows }),
      }),
    }),
  };

  const repo = new Repo(mockDb, null);
  const result = await repo.listAuditLog({ limit: 10 });
  assert.equal(result.length, 6);

  // 1. live 紀錄 -> 已存檔
  assert.equal(result[0].status, '已存檔');
  assert.equal(result[0].ok, true);

  // 2. target_type === 'record' 但已不在本站 -> 中性提示文字，不當成異常
  assert.equal(result[1].status, '目標已不在本站');
  assert.equal(result[1].ok, true);

  // 3. delete -> 刪除
  assert.equal(result[2].status, '刪除');

  // 4. migrate_exclude -> 遷移時排除
  assert.equal(result[3].status, '遷移時排除（未搬到新站）');

  // 5. done: false -> 未完成 (pill warn)
  assert.equal(result[4].status, '未完成');
  assert.equal(result[4].ok, false);

  // 6. 分享稽核列：id 應只回前 6 碼
  assert.equal(result[5].id, 'abcdef');
});

test('H-1: auditStatus 由新到舊呼叫時的 done 判定', async () => {
  const { auditStatus } = await import('../lib/records-core.mjs');

  // 沒有 done 標記、目標仍存在的 delete -> false
  const rAlive = [{ id: 'target_alive' }];
  const logDeleteAlive = [{ id: 'target_alive', action: 'delete', at: 1000, by: 'u' }];
  const res1 = auditStatus(logDeleteAlive, rAlive);
  assert.equal(res1[0].ok, false, '沒有 done 標記且目標仍存在的 delete 應為 false');

  // 沒有 done 標記、目標從未存在的 create -> false
  const rEmpty = [];
  const logCreateNever = [{ id: 'target_never', action: 'create', at: 1000, by: 'u' }];
  const res2 = auditStatus(logCreateNever, rEmpty);
  assert.equal(res2[0].ok, false, '沒有 done 標記且目標從未存在的 create 應為 false');

  // 同 id 兩筆沒有 done 標記的 delete（由新到舊呼叫）-> 只有鍵較新的為 true
  const logTwoDeletes = [
    { id: 'target_del', action: 'delete', at: 2000, by: 'u', key: 'log/000000000002000-aaaaaaaa' },
    { id: 'target_del', action: 'delete', at: 1000, by: 'u', key: 'log/000000000001000-bbbbbbbb' },
  ];
  const res3 = auditStatus(logTwoDeletes, []);
  assert.equal(res3[0].ok, true, '鍵較新的 delete 應為 true');
  assert.equal(res3[1].ok, false, '鍵較舊的 delete 應為 false');
});

test('H-4: 稽核頁 API 忽略 limit 參數，一律 LIMIT 51', async () => {
  const { Repo } = await import('../lib/repo.mjs');

  let executedSql = '';
  let executedParams = [];
  const mockDb = {
    prepare: (sql) => {
      executedSql = sql;
      return {
        bind: (...params) => {
          executedParams = params;
          return {
            all: async () => ({
              results: Array.from({ length: 51 }, (_, i) => ({
                seq: 100 - i,
                at: 1700000000000 + i,
                by: 'u',
                action: 'create',
                target_type: 'record',
                target_id: `rec_${i}`,
                detail: '{}',
                live: `rec_${i}`,
              })),
            }),
          };
        },
      };
    },
  };

  const repo = new Repo(mockDb, null);
  // 傳入 limit = 100，API 必須忽略並嚴格限制回傳最大 50 筆
  const results = await repo.listAuditLog(100);
  assert.equal(results.length, 50, '回傳筆數需截斷為最多 50 筆');
  assert.match(executedSql, /LIMIT 51/, 'SQL 語句必須包含 LIMIT 51');
  assert.equal(executedParams.length, 0, '無 cursor 時不應帶 limit 參數');
});

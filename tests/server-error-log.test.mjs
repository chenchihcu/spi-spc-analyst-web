// 伺服器失敗時要留下原因：以前只回「請稍後再試」，log 查不到是哪個功能、為什麼失敗。
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from '../cloudflare/worker.mjs';
import { issueToken, COOKIE } from '../lib/auth-handler.mjs';
import { Repo } from '../lib/repo.mjs';

const ID = 'AbCdEfGhIjKlMnOpQrStUv';
const row = { id: ID, kind: 'spi', part: 'P', name: 'x.csv', user: 'u', sha256: 'a'.repeat(64), bytes: 1, created: 1 };

/** 收集 console.error，結束後還原 */
async function errorsOf(fn) {
  const lines = [], orig = console.error;
  console.error = (...a) => lines.push(a.join(' '));
  try { return { result: await fn(), lines }; } finally { console.error = orig; }
}
const db = ({ batch } = {}) => ({
  prepare: () => ({ bind: () => ({ all: async () => ({ results: [row] }), first: async () => row, run: async () => ({}) }) }),
  batch: batch || (async () => [{}, { meta: { changes: 1 } }]),
});
const repoWith = (opts, r2) => Object.assign(new Repo(db(opts), r2), { isAdmin: async () => true });

test('刪除紀錄：資料庫寫入失敗時記下原因，紀錄 id 只留前 6 碼', async () => {
  const repo = repoWith({ batch: async () => { throw new Error('D1_ERROR: timeout'); } }, { delete: async () => assert.fail('資料庫沒刪成就不可刪原始檔') });
  const { result, lines } = await errorsOf(() => repo.deleteRecord(ID, 'u'));
  assert.equal(result.status, 503);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /刪除紀錄寫入資料庫失敗.*D1_ERROR: timeout/);
  assert.ok(!lines[0].includes(ID));
});

test('撤回剛寫入的紀錄：原始檔刪除失敗時記下原因', async () => {
  const repo = repoWith({}, { delete: async () => { throw new Error('R2 down'); } });
  const { result, lines } = await errorsOf(() => repo.deleteRecord(ID, 'u', 1, { permanent: true }));
  assert.equal(result.code, 'r2_pending');
  assert.match(lines.join('\n'), /R2 刪除原始檔失敗.*R2 down/);
});

const AUTH_SECRET = 's'.repeat(40), USER = 'local@example.com';
const env = {
  AUTH_USERS: JSON.stringify({ [USER]: `pepper-hmac-sha256$600000$${'0'.repeat(64)}` }), AUTH_PEPPER: 'p'.repeat(40), AUTH_SECRET, AUTH_KDF_ITER: '600000',
  BLOBS: { get: async () => null }, ASSETS: { fetch: async () => new Response('x') },
};
const call = async (path, e, method = 'GET') => {
  const cookie = `${COOKIE}=${await issueToken(e, USER)}`;
  return errorsOf(() => handleRequest(new Request('https://spi.example.test' + path, { method, headers: { cookie } }), e));
};

test('Worker：API 出錯時記下方法與路徑，不記查詢字串與帳號', async () => {
  // 登入狀態讀得到，之後的 records 查詢才失敗
  const broken = { ...env, DB: { prepare: (sql) => ({ bind: () => ({
    all: async () => { throw new Error('D1 down'); },
    run: async () => ({}),
    first: async () => { if (/records/i.test(sql)) throw new Error('D1 down'); return null; },
  }) }) } };
  const { result, lines } = await call('/api/records?q=secret-part', broken);
  assert.equal(result.status, 503);
  const text = lines.join('\n');
  assert.match(text, /GET \/api\/records.*D1 down/);
  assert.ok(!text.includes('secret-part') && !text.includes(USER), text);
});

test('Worker：API 自己回 503 時，除了原因也記下是哪個功能', async () => {
  const { result, lines } = await call(`/api/records?id=${ID}`, { ...env, DB: db({ batch: async () => { throw new Error('D1 down'); } }) }, 'DELETE');
  assert.equal(result.status, 503);
  assert.match(lines.join('\n'), /刪除紀錄寫入資料庫失敗.*D1 down/);
  assert.match(lines.join('\n'), /伺服器錯誤 503：DELETE \/api\/records$/m);
  assert.ok(!lines.join('\n').includes(ID));
});

test('Worker：找不到的 API（404）不算伺服器錯誤，不記', async () => {
  const { result, lines } = await call('/api/nope', { ...env, DB: db() });
  assert.equal(result.status, 404);
  assert.deepEqual(lines, []);
});

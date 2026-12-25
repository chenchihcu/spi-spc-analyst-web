import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Repo } from '../lib/repo.mjs';
import { handleRequest } from '../cloudflare/worker.mjs';
import { issueToken, COOKIE } from '../lib/auth-handler.mjs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(new URL('../cloudflare/migrations/0002_free_plan_schema.sql', import.meta.url), 'utf8'));
  db.exec(fs.readFileSync(new URL('../cloudflare/migrations/0007_controlled_coordinate_import.sql', import.meta.url), 'utf8'));
  db.exec(fs.readFileSync(new URL('../cloudflare/migrations/0008_shares_token_hash.sql', import.meta.url), 'utf8'));
  const wrap = (sql, args = []) => ({
    bind(...values) { return wrap(sql, values); },
    first() { return db.prepare(sql).get(...args) || null; },
    all() { return { results: db.prepare(sql).all(...args) }; },
    run() { const result = db.prepare(sql).run(...args); return { meta: { changes: Number(result.changes) } }; },
  });
  return {
    prepare: sql => wrap(sql),
    batch(stmts) { db.exec('BEGIN'); try { const result = stmts.map(s => s.run()); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; } },
    raw: db,
  };
}
function bucket() {
  const objects = new Map();
  return { objects, put: async (key, value) => { objects.set(key, value); },
    get: async key => objects.has(key) ? { arrayBuffer: async () => objects.get(key) } : null,
    head: async key => (objects.has(key) ? { key } : null),
    delete: async key => { objects.delete(key); } };
}
const id = n => `record_${String(n).padStart(15, '0')}`;
const place = (n, side = 'TOP', sha = String(n)) => ({ id: id(n), kind: 'place', part: 'P', rev: 'V5', side,
  sides: side === 'BOTH' ? ['TOP', 'BOT'] : [side], unit: 'mm', factor: 1, formatVersion: 1,
  validationSource: 'server_verified', lifecycle: 'active', sha256: sha, user: 'admin@example.com', bytes: 10, created: n });
const spi = (n, sha, workOrder, measuredDate = '') => ({ id: id(n), kind: 'spi', part: 'P', rev: 'V5', side: 'TOP',
  placeId: id(1), workOrder, measuredDate, validationSource: 'server_verified', lifecycle: 'active',
  sha256: sha, user: 'user@example.com', bytes: 10, created: n });

test('migration and version occupancy preserve original R2 file on conflict', async () => {
  const db = database(), r2 = bucket(), repo = new Repo(db, r2);
  const first = await repo.createRecord(place(1), new Uint8Array([1]));
  assert.equal(first.record.id, id(1));
  assert.equal((await repo.coordinateScope('P', 'V5', 'TOP')).id, id(1));
  const exact = await repo.createRecord(place(2, 'TOP', '1'), new Uint8Array([2]));
  assert.equal(exact.existing, id(1));
  assert.equal(exact.status, 200);
  const conflict = await repo.createRecord(place(3), new Uint8Array([3]));
  assert.equal(conflict.status, 409);
  assert.equal(r2.objects.has(`records/${id(3)}`), false);
  assert.equal((await repo.getRecord(id(3))), null);
});

test('並行上傳同版座標只建立一份受控內容，衝突檔不留 R2 物件', async () => {
  const db = database(), r2 = bucket(), repo = new Repo(db, r2);
  const results = await Promise.all([
    repo.createRecord(place(41, 'BOTH', 'a'), new Uint8Array([41])),
    repo.createRecord(place(42, 'TOP', 'b'), new Uint8Array([42])),
  ]);
  assert.deepEqual(results.map(x => x.status || 201).sort(), [201, 409]);
  const winners = [id(41), id(42)].filter(x => r2.objects.has(`records/${x}`));
  assert.equal(winners.length, 1);
  assert.equal((await repo.coordinateScope('P', 'V5', 'TOP')).id, winners[0]);
});

test('座標庫超過 100 份仍可用游標讀取，不以首頁判定不存在', async () => {
  const repo = new Repo(database(), bucket());
  for (let n = 1; n <= 102; n++) await repo.createRecord({ ...place(n), rev: `V${n}` }, new Uint8Array([n]));
  const first = await repo.getPlacementsForPart('P', 'TOP', '', null, null, 100);
  assert.equal(first.placements.length, 100);
  assert.ok(first.next);
  const [created, cursorId] = first.next.split(',');
  const second = await repo.getPlacementsForPart('P', 'TOP', '', +created, cursorId, 100);
  assert.equal(second.placements.length, 2);
  assert.equal(second.next, null);
  assert.ok(second.placements.some(row => row.rev === 'V1'));
});

test('measurement fingerprint ignores work-order changes; related different file can be reviewed and corrected once', async () => {
  const db = database(), r2 = bucket(), repo = new Repo(db, r2);
  await repo.bootstrapAdmin('admin@example.com', true, 1);
  await repo.createRecord(place(1), new Uint8Array([1]));
  const a = await repo.createRecord(spi(10, 'sha-a', 'WO-1'), new Uint8Array([10]));
  assert.equal(a.record.lifecycle, 'active');
  assert.equal((await repo.measurementFingerprint('P', 'V5', 'TOP', 'sha-a')).id, id(10));
  const related = await repo.relatedMeasurements('P', 'V5', 'TOP', 'WO-1', '');
  assert.deepEqual(related.map(r => r.id), [id(10)]);
  const concurrentDecision = await repo.createRecord(spi(13, 'sha-d', 'WO-1'), new Uint8Array([13]));
  assert.equal(concurrentDecision.record.lifecycle, 'pending_review', '寫入時重新判斷相關紀錄');
  const replacement = { ...spi(11, 'sha-b', 'WO-1'), lifecycle: 'pending_review' };
  await repo.createRecord(replacement, new Uint8Array([11]));
  assert.equal((await repo.judgeMeasurement(id(11), 'correct', id(10), 'admin@example.com')).ok, true);
  assert.equal((await repo.getRecord(id(10))).lifecycle, 'superseded');
  assert.equal((await repo.getRecord(id(11))).lifecycle, 'active');
  assert.equal((await repo.deleteRecord(id(10), 'admin@example.com')).ok, true);
  assert.equal(r2.objects.has(`records/${id(10)}`), true, '原始檔保留 30 天供救回');
  assert.equal(await repo.getRecord(id(10)), null);
  const another = { ...spi(12, 'sha-c', 'WO-1'), lifecycle: 'pending_review' };
  await repo.createRecord(another, new Uint8Array([12]));
  assert.equal((await repo.judgeMeasurement(id(12), 'correct', id(10), 'admin@example.com')).status, 409);
  assert.equal((await repo.getRecord(id(12))).lifecycle, 'pending_review');
});

test('admin delete place removes scope row, keeps raw file for restore, writes audit entry; non-admin forbidden', async () => {
  const db = database(), r2 = bucket(), repo = new Repo(db, r2);
  await repo.bootstrapAdmin('admin@example.com', true, 1);
  await repo.createRecord(place(1), new Uint8Array([1]));
  await repo.createRecord(spi(10, 'sha-a', 'WO-1'), new Uint8Array([10]));
  assert.equal((await repo.deleteRecord(id(1), 'user@example.com')).status, 403);
  assert.equal((await repo.deleteRecord(id(1), 'admin@example.com')).ok, true);
  assert.equal((await repo.getRecord(id(1))), null);
  assert.equal((await repo.coordinateScope('P', 'V5', 'TOP')), null);
  assert.equal(r2.objects.has(`records/${id(1)}`), true, '原始檔保留 30 天供救回');
  const spiRec = await repo.getRecord(id(10));
  assert.equal(spiRec.place_id, id(1), '引用 place_id 保留');
});

test('archive retains coordinate scope and raw file for history while excluding new selection', async () => {
  const db = database(), r2 = bucket(), repo = new Repo(db, r2);
  await repo.createRecord(place(1, 'BOTH'), new Uint8Array([1]));
  assert.equal((await repo.coordinateScope('P', 'V5', 'BOT')).id, id(1));
  assert.equal((await repo.archivePlacement(id(1), 'admin@example.com')).ok, true);
  assert.equal((await repo.getPlacementsForPart('P', 'TOP', 'V5')).placements.length, 0);
  assert.equal((await repo.coordinateScope('P', 'V5', 'TOP')).id, id(1));
  assert.equal(r2.objects.has(`records/${id(1)}`), true);
});

test('管理角色只初始化一次，撤權後立即失效，最後一位可登入管理者不可撤銷', async () => {
  const db = database(), repo = new Repo(db, bucket());
  await repo.bootstrapAdmin('admin@example.com', true, 100);
  assert.equal(await repo.isAdmin('admin@example.com'), true);
  assert.equal((await repo.setAdminRole('admin@example.com', false, 'admin@example.com', ['admin@example.com', 'other@example.com'])).status, 409);
  assert.equal((await repo.setAdminRole('other@example.com', true, 'admin@example.com', ['admin@example.com', 'other@example.com'])).ok, true);
  assert.equal((await repo.setAdminRole('admin@example.com', false, 'other@example.com', ['admin@example.com', 'other@example.com'])).ok, true);
  assert.equal(await repo.isAdmin('admin@example.com'), false);
  await repo.bootstrapAdmin('admin@example.com', true, 200);
  assert.equal(await repo.isAdmin('admin@example.com'), false);
  assert.equal(await repo.isAdmin('other@example.com'), true);
});

function apiHarness() {
  const db = database(), r2 = bucket();
  const env = { DB: db, BLOBS: r2, ASSETS: { fetch: async () => new Response('ok') },
    AUTH_USERS: JSON.stringify({ 'admin@example.com': `pepper-hmac-sha256$600000$${'a'.repeat(64)}`,
      'user@example.com': `pepper-hmac-sha256$600000$${'b'.repeat(64)}` }),
    AUTH_PEPPER: 'p'.repeat(40), AUTH_SECRET: 's'.repeat(40), AUTH_KDF_ITER: '600000',
    INITIAL_ADMIN_USER: 'admin@example.com' };
  const cookie = async user => `${COOKIE}=${await issueToken(env, user)}`;
  const upload = async (user, meta, source) => {
    const raw = Buffer.from(source), sha = createHash('sha256').update(raw).digest('hex');
    return handleRequest(new Request('https://spi.test/api/records', { method: 'POST', headers: {
      cookie: await cookie(user), origin: 'https://spi.test', 'content-type': 'application/gzip',
      'x-rec-meta': encodeURIComponent(JSON.stringify(meta)), 'x-raw-bytes': String(raw.length), 'x-raw-sha256': sha,
    }, body: gzipSync(raw) }), env);
  };
  const linkCheck = async (recordId, user = 'user@example.com') => handleRequest(new Request(
    `https://spi.test/api/records?link_check=${recordId}`, { headers: { cookie: await cookie(user) } }), env);
  return { db, r2, env, cookie, upload, linkCheck };
}

test('authenticated API enforces admin upload, server validation, unmatched confirmation and pending review', async () => {
  const { db, r2, env, cookie, upload } = apiHarness();
  const placeMeta = { kind: 'place', part: 'P', rev: 'V5', side: 'TOP', unit: 'mm', name: 'p.csv' };
  const placeCsv = 'RefDes,X,Y,Layer\nU1,1,2,L1-TOP\n';
  const nonAdminRoles = await handleRequest(new Request('https://spi.test/api/admin/users', {
    headers: { cookie: await cookie('user@example.com') },
  }), env);
  assert.equal(nonAdminRoles.status, 403);
  assert.equal((await upload('user@example.com', placeMeta, placeCsv)).status, 403);
  const created = await upload('admin@example.com', { ...placeMeta, comps: 999 }, placeCsv);
  assert.equal(created.status, 201);
  const placeRecord = (await created.json()).record;
  assert.equal(placeRecord.comps, 1, '伺服器解析值覆蓋不可信的上傳計數');
  const placeId = placeRecord.id;
  assert.equal((await upload('admin@example.com', placeMeta, placeCsv)).status, 200);
  const spiMeta = { kind: 'spi', part: 'P', rev: 'V5', side: 'TOP', placeId, workOrder: 'WO-1', name: 'm.csv' };
  assert.equal((await upload('user@example.com', { ...spiMeta, measuredDate: '2026-02-30' },
    'Component ID,PAD ID,Height(%)1\nU1_1,1,90\n')).status, 422);
  const spiCsv = 'Component ID,PAD ID,Height(%)1,Result1\nU1_1,1,88,PASS\nR1_1,1,90,PASS\n';
  const needsConfirm = await upload('user@example.com', spiMeta, spiCsv);
  assert.equal(needsConfirm.status, 422);
  assert.deepEqual((await needsConfirm.json()).missing, ['R1']);
  const accepted = await upload('user@example.com', { ...spiMeta, boards: 999, pads: 999, rows: 999,
    unmatchedConfirmed: true, unmatchedRefs: ['R1'] }, spiCsv);
  assert.equal(accepted.status, 201);
  const acceptedRecord = (await accepted.json()).record;
  assert.deepEqual([acceptedRecord.boards, acceptedRecord.pads, acceptedRecord.rows], [1, 2, 2]);
  const acceptedId = acceptedRecord.id;
  const same = await upload('user@example.com', { ...spiMeta, workOrder: 'WO-2', unmatchedConfirmed: true, unmatchedRefs: ['R1'] }, spiCsv);
  assert.equal(same.status, 409);
  assert.equal((await same.json()).existing, acceptedId);
  const related = await upload('user@example.com', { ...spiMeta, unmatchedConfirmed: true, unmatchedRefs: ['R1'] }, spiCsv.replace('90', '91'));
  assert.equal(related.status, 202);
  assert.equal((await related.json()).record.lifecycle, 'pending_review');
  const oldRaw = Buffer.from('RefDes,X,Y,Layer\nC1,1,2,L1-TOP\n');
  const old = { id: id(90), kind: 'place', part: 'unverified', rev: 'old', side: 'TOP', name: 'old.csv',
    sha256: createHash('sha256').update(oldRaw).digest('hex'), bytes: oldRaw.length, user: 'user@example.com' };
  await new Repo(db, r2).createRecord(old, gzipSync(oldRaw));
  const promote = await handleRequest(new Request('https://spi.test/api/records', { method: 'PATCH', headers: {
    cookie: await cookie('admin@example.com'), origin: 'https://spi.test', 'content-type': 'application/json',
  }, body: JSON.stringify({ action: 'register_legacy_place', id: old.id, part: 'P-OLD', rev: 'V1', side: 'TOP', unit: 'mm' }) }), env);
  assert.equal(promote.status, 201);
  assert.equal((await new Repo(db, r2).getRecord(old.id)).validation_source, 'legacy');
  assert.equal((await new Repo(db, r2).coordinateScope('P-OLD', 'V1', 'TOP')).validation_source, 'server_verified');
});

test('對應證明：上傳寫入伺服器快照，link_check 重算指紋、身分與位號', async () => {
  const { db, r2, upload, linkCheck } = apiHarness();
  const placeCsv = 'RefDes,X,Y,Layer\nU1,10,20,L1-TOP\nC9,30,40,L1-TOP\nR1,50,60,L1-BOT\n';
  const placeRecord = (await (await upload('admin@example.com', { kind: 'place', part: 'P', rev: 'V5', side: 'BOTH', unit: 'mm', name: 'p.csv' }, placeCsv)).json()).record;
  const spiCsv = 'Component ID,PAD ID,Height(%)1,Result1\nU1_1,1,88,PASS\nU1_1,2,89,PASS\nR1_1,1,90,PASS\nQ7_1,1,91,PASS\n';
  const meta = { kind: 'spi', part: 'P', rev: 'V5', side: 'TOP', placeId: placeRecord.id, workOrder: 'WO-1', name: 'm.csv',
    unmatchedConfirmed: true, unmatchedRefs: ['Q7', 'R1'],
    placeProof: { placeId: 'forged_forged_forged00', sha256: 'f'.repeat(64), matchedRefs: 999 } };
  const created = await upload('user@example.com', meta, spiCsv);
  assert.equal(created.status, 201);
  const rec = (await created.json()).record;
  const proof = JSON.parse((await new Repo(db, r2).getRecord(rec.id)).meta).placeProof;
  assert.deepEqual({ ...proof, at: undefined }, { placeId: placeRecord.id, sha256: placeRecord.sha256, part: 'P', rev: 'V5', side: 'BOTH',
    unit: 'mm', measuredSide: 'TOP', measuredRefs: 3, matchedRefs: 1, coordRefsOnSide: 2, at: undefined }, '偽造的快照被伺服器值覆蓋');
  assert.equal(proof.at, rec.created);

  const ok = await (await linkCheck(rec.id)).json();
  assert.equal(ok.linked, true);
  assert.equal(ok.measurement.shaOk, true);
  assert.equal(ok.place.shaOk, true);
  assert.deepEqual(ok.identity, { partOk: true, revOk: true, sideOk: true, proofPlaceIdOk: true });
  assert.deepEqual(ok.snapshot, { present: true, shaOk: true });
  assert.deepEqual([ok.refs.measured, ok.refs.matched, ok.refs.coordOnSide], [3, 1, 2]);
  assert.deepEqual(ok.refs.missing, ['Q7', 'R1']);
  assert.deepEqual(ok.refs.wrongSide, ['R1']);
  assert.equal(ok.refs.unmatchedConsistent, true);

  // 已確認的無座標位號和重算結果不同：只影響一致性，不影響指紋
  db.raw.prepare(`UPDATE records SET unmatched_refs = '["Q7"]' WHERE id = ?`).run(rec.id);
  assert.equal((await (await linkCheck(rec.id)).json()).refs.unmatchedConsistent, false);

  // 竄改 R2 座標原檔
  r2.objects.set(`records/${placeRecord.id}`, gzipSync(Buffer.from(placeCsv.replace('U1,10,20', 'U1,90,90'))));
  const tampered = await (await linkCheck(rec.id)).json();
  assert.equal(tampered.place.shaOk, false);
  assert.equal(tampered.place.error, '受控座標原始檔指紋不符');
  assert.equal(tampered.snapshot.shaOk, false);
  assert.ok(tampered.refs.error);

  // 座標原檔遺失
  r2.objects.delete(`records/${placeRecord.id}`);
  const gone = await (await linkCheck(rec.id)).json();
  assert.deepEqual([gone.place, gone.placeMissing], [null, 'file']);

  assert.equal((await linkCheck(placeRecord.id)).status, 404, '座標檔不是量測紀錄');
  assert.equal((await linkCheck('record_000000000000404')).status, 404);
});

test('對應證明：未登入不可呼叫 link_check', async () => {
  const { env } = apiHarness();
  const res = await handleRequest(new Request(`https://spi.test/api/records?link_check=${id(1)}`), env);
  assert.equal(res.status, 401);
});

test('對應證明：沒有快照的受控紀錄照常重算，指向不存在座標的紀錄回報 place:null', async () => {
  const { db, r2, linkCheck } = apiHarness();
  const repo = new Repo(db, r2);
  const placeRaw = Buffer.from('RefDes,X,Y,Layer\nU1,1,2,L1-TOP\n'), spiRaw = Buffer.from('Component ID,PAD ID,Height(%)1\nU1_1,1,88\n');
  const sha = b => createHash('sha256').update(b).digest('hex');
  await repo.createRecord({ ...place(1), sha256: sha(placeRaw), name: 'p.csv' }, gzipSync(placeRaw));
  await repo.createRecord({ ...spi(2, sha(spiRaw), 'WO-1'), name: 'm.csv' }, gzipSync(spiRaw));
  const old = await (await linkCheck(id(2))).json();
  assert.deepEqual(old.snapshot, { present: false, shaOk: null });
  assert.equal(old.identity.proofPlaceIdOk, null);
  assert.equal(old.place.shaOk, true);
  assert.equal(old.refs.matched, 1);
  assert.equal(old.refs.unmatchedConsistent, true);
  await repo.createRecord({ ...spi(3, 'x'.repeat(64), 'WO-2'), placeId: 'missingplace0000000000', name: 'm.csv' }, gzipSync(spiRaw));
  const missing = await (await linkCheck(id(3))).json();
  assert.deepEqual([missing.place, missing.placeMissing, missing.measurement.shaOk], [null, 'record', false]);
});

test('重新受控匯入：原檔指紋必須等於舊紀錄，舊紀錄保留並可查到新紀錄', async () => {
  const { db, r2, upload, linkCheck } = apiHarness();
  const repo = new Repo(db, r2);
  const placeRecord = (await (await upload('admin@example.com', { kind: 'place', part: 'P', rev: 'V5', side: 'TOP', unit: 'mm', name: 'p.csv' },
    'RefDes,X,Y,Layer\nU1,1,2,L1-TOP\n')).json()).record;
  const spiCsv = 'Component ID,PAD ID,Height(%)1\nU1_1,1,88\n', raw = Buffer.from(spiCsv);
  const legacy = { id: id(70), kind: 'spi', part: 'P', lot: 'L1', side: 'TOP', name: 'old.csv', user: 'user@example.com', created: 70,
    sha256: createHash('sha256').update(raw).digest('hex'), bytes: raw.length };
  await repo.createRecord(legacy, gzipSync(raw));
  const legacyCheck = await (await linkCheck(legacy.id)).json();
  assert.deepEqual([legacyCheck.linked, legacyCheck.reimportedAs, legacyCheck.measurement.shaOk], [false, [], true]);
  const meta = { kind: 'spi', part: 'P', rev: 'V5', side: 'TOP', placeId: placeRecord.id, workOrder: 'WO-9', name: 'old.csv' };
  const codeOf = async res => [res.status, (await res.json()).code];
  assert.deepEqual(await codeOf(await upload('user@example.com', { ...meta, sourceLegacyId: id(71) }, spiCsv)), [422, 'legacy_source_missing']);
  assert.deepEqual(await codeOf(await upload('user@example.com', { ...meta, sourceLegacyId: placeRecord.id }, spiCsv)), [422, 'legacy_source_invalid']);
  assert.deepEqual(await codeOf(await upload('user@example.com', { ...meta, sourceLegacyId: legacy.id }, spiCsv.replace('88', '87'))), [422, 'legacy_source_mismatch']);
  const created = await upload('user@example.com', { ...meta, sourceLegacyId: legacy.id }, spiCsv);
  assert.equal(created.status, 201);
  const rec = (await created.json()).record;
  assert.equal(JSON.parse((await repo.getRecord(rec.id)).meta).sourceLegacyId, legacy.id);
  const after = await repo.getRecord(legacy.id);
  assert.deepEqual([after.validation_source, after.lifecycle, after.place_id || ''], ['legacy', 'legacy', '']);
  assert.deepEqual((await (await linkCheck(legacy.id)).json()).reimportedAs.map(r => r.id), [rec.id]);
  assert.equal((await (await linkCheck(rec.id)).json()).refs.matched, 1);
});

test('管理者刪除 place 釋放占用、spi 的 place_id 不變', async () => {
  const db = database(), r2 = bucket(), repo = new Repo(db, r2);
  await repo.bootstrapAdmin('admin@example.com', true, 1);
  await repo.createRecord(place(1), new Uint8Array([1]));
  await repo.createRecord(spi(10, 'sha-a', 'WO-1'), new Uint8Array([10]));
  assert.equal((await repo.coordinateScope('P', 'V5', 'TOP')).id, id(1));
  assert.equal((await repo.deleteRecord(id(1), 'admin@example.com')).ok, true);
  assert.equal(await repo.coordinateScope('P', 'V5', 'TOP'), null);
  const spiRow = await repo.getRecord(id(10));
  assert.equal(spiRow.place_id || spiRow.placeId, id(1));
  assert.equal((await repo.deleteRecord(id(10), 'admin@example.com')).ok, true);
  assert.equal(await repo.getRecord(id(10)), null);
  assert.equal(r2.objects.has(`records/${id(10)}`), true, '原始檔保留 30 天供救回');
});

test('稽核紀錄刪除：只限管理者，留下不可刪的 audit_delete 列，並行只成功一次', async () => {
  const { db, env, cookie } = apiHarness();
  const repo = new Repo(db, bucket());
  await repo.bootstrapAdmin('admin@example.com', true, 1);
  await repo.createRecord(place(1), new Uint8Array([1]));
  await repo.createRecord(place(2, 'BOT'), new Uint8Array([2]));
  const target = (await repo.listAuditLog()).find(e => e.action === 'create' && e.id === id(1));
  const del = async (seq, user) => handleRequest(new Request(`https://spi.test/api/records?audit_seq=${seq}`, {
    method: 'DELETE', headers: { cookie: await cookie(user), origin: 'https://spi.test' } }), env);
  assert.equal((await del(target.seq, 'user@example.com')).status, 403, '一般使用者不可刪');
  assert.equal((await del('abc', 'admin@example.com')).status, 400);
  assert.equal((await del(99999, 'admin@example.com')).status, 404);
  const ok = await del(target.seq, 'admin@example.com');
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).deleted_seq, target.seq);
  const after = await repo.listAuditLog();
  assert.equal(after.some(e => e.seq === target.seq), false, '原列已刪');
  const tomb = after.find(e => e.action === 'audit_delete');
  assert.equal(tomb.by, 'admin@example.com');
  assert.equal(tomb.deleted.seq, target.seq);
  assert.equal(tomb.deleted.action, 'create');
  assert.equal(tomb.deleted.part, 'P');
  assert.equal((await del(tomb.seq, 'admin@example.com')).status, 409, '墓碑不可刪');
  assert.equal((await repo.getRecord(id(1))).id, id(1), '刪稽核不影響紀錄本身');
  // 並行刪同一列：一個成功、一個 404，只多一筆墓碑
  const scope = (await repo.listAuditLog()).find(e => e.action !== 'audit_delete');
  const res = await Promise.all([repo.deleteAuditEntry(scope.seq, 'admin@example.com'), repo.deleteAuditEntry(scope.seq, 'admin@example.com')]);
  assert.deepEqual(res.map(r => r.ok ? 200 : r.status).sort(), [200, 404]);
  assert.equal((await repo.listAuditLog()).filter(e => e.action === 'audit_delete').length, 2);
});

test('稽核紀錄刪除：資料庫寫入失敗時回 503 且原列仍在', async () => {
  const db = database(), repo = new Repo(db, bucket());
  await repo.createRecord(place(1), new Uint8Array([1]));
  const seq = (await repo.listAuditLog())[0].seq;
  const failing = new Repo({ ...db, prepare: db.prepare, batch() { throw new Error('d1 down'); } }, bucket());
  assert.equal((await failing.deleteAuditEntry(seq, 'admin@example.com')).status, 503);
  assert.equal((await repo.listAuditLog()).some(e => e.seq === seq), true);
});

test('管理者重新命名（records.name）：支援四類紀錄、驗證合法字元與保留指紋／稽核', async () => {
  const { db, r2, env, cookie, upload } = apiHarness();
  const repo = new Repo(db, r2);
  const pl = (await (await upload('admin@example.com', { kind: 'place', part: 'P', rev: 'V5', side: 'TOP', unit: 'mm', name: 'orig-place.csv' },
    'RefDes,X,Y,Layer\nU1,1,2,L1-TOP\n')).json()).record;
  const sp = (await (await upload('user@example.com', { kind: 'spi', part: 'P', rev: 'V5', side: 'TOP', placeId: pl.id, workOrder: 'WO-R', name: 'orig-spi.csv' },
    'Component ID,PAD ID,Height(%)1\nU1_1,1,88\n')).json()).record;
  const specId = id(80);
  await repo.createRecord({ id: specId, kind: 'spec', part: 'P', name: 'P-v1.json', sha256: 'sha-spec', user: 'admin@example.com', bytes: 12, created: 80 }, new Uint8Array([1, 2]));

  const patch = async (user, body) => handleRequest(new Request('https://spi.test/api/records', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', cookie: await cookie(user), origin: 'https://spi.test' },
    body: JSON.stringify(body),
  }), env);

  assert.equal((await patch('user@example.com', { id: sp.id, action: 'update_meta', name: 'nope.csv' })).status, 403);
  assert.equal((await patch('admin@example.com', { id: sp.id, action: 'update_meta', name: '   ' })).status, 400);
  assert.equal((await patch('admin@example.com', { id: sp.id, action: 'update_meta', name: 'bad/name.csv' })).status, 400);
  assert.equal((await patch('admin@example.com', { id: sp.id, action: 'update_meta', name: 'x'.repeat(161) })).status, 400);
  assert.equal((await patch('admin@example.com', { id: specId, action: 'update_meta', note: 'blocked' })).status, 400);

  const r1 = await patch('admin@example.com', { id: pl.id, action: 'update_meta', name: 'new-place.csv' });
  assert.equal(r1.status, 200);
  assert.equal((await repo.getRecord(pl.id)).name, 'new-place.csv');
  assert.equal((await repo.getRecord(pl.id)).sha256, pl.sha256);

  const r2Res = await patch('admin@example.com', { id: specId, action: 'update_meta', name: 'P-spec-renamed.json' });
  assert.equal(r2Res.status, 200);
  assert.equal((await repo.getRecord(specId)).name, 'P-spec-renamed.json');

  const r3 = await patch('admin@example.com', { id: sp.id, action: 'update_meta', name: 'renamed-spi.csv' });
  assert.equal(r3.status, 200);
  assert.equal((await repo.getRecord(sp.id)).name, 'renamed-spi.csv');
  assert.equal((await repo.getRecord(sp.id)).sha256, sp.sha256);

  const audits = await repo.listAuditLog();
  const metaLogs = audits.filter(e => e.action === 'update_meta');
  assert.equal(metaLogs.length, 3);
  assert.deepEqual(metaLogs[0].changes.name, { from: 'orig-spi.csv', to: 'renamed-spi.csv' });
});

test('管理者批次刪除（POST /api/records/batch-delete）：權限、數量上限、同批先刪量測再刪座標與明細回報', async () => {
  const { db, r2, env, cookie, upload } = apiHarness();
  const repo = new Repo(db, r2);
  const pl = (await (await upload('admin@example.com', { kind: 'place', part: 'P', rev: 'V5', side: 'TOP', unit: 'mm', name: 'p.csv' },
    'RefDes,X,Y,Layer\nU1,1,2,L1-TOP\n')).json()).record;
  const sp = (await (await upload('user@example.com', { kind: 'spi', part: 'P', rev: 'V5', side: 'TOP', placeId: pl.id, workOrder: 'WO-B', name: 's.csv' },
    'Component ID,PAD ID,Height(%)1\nU1_1,1,88\n')).json()).record;

  const batchDel = async (user, body) => handleRequest(new Request('https://spi.test/api/records/batch-delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: await cookie(user), origin: 'https://spi.test' },
    body: JSON.stringify(body),
  }), env);

  assert.equal((await batchDel('user@example.com', { ids: [sp.id] })).status, 403);
  assert.equal((await batchDel('admin@example.com', { ids: [] })).status, 400);
  assert.equal((await batchDel('admin@example.com', { ids: Array.from({ length: 51 }, (_, i) => id(i + 1)) })).status, 400);

  // place 排在 spi 前面，確認後端自動先刪 spi 再刪 place，且缺漏 ID 會進 failed
  const missingId = id(999);
  const res = await batchDel('admin@example.com', { ids: [pl.id, sp.id, missingId, sp.id] });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data.deleted, [sp.id, pl.id]);
  assert.equal(data.failed.length, 1);
  assert.equal(data.failed[0].id, missingId);
  assert.equal(await repo.getRecord(sp.id), null);
  assert.equal(await repo.getRecord(pl.id), null);
  assert.equal(r2.objects.has(`records/${sp.id}`), true, '原始檔保留 30 天供救回');
  assert.equal(r2.objects.has(`records/${pl.id}`), true);
  assert.equal((await repo.listAuditLog()).filter(e => e.action === 'delete').length, 2);
});

test('placeRefs：列出仍引用座標檔的量測筆數與最新 10 筆，可排除同批刪除的量測', async () => {
  const db = database(), r2 = bucket(), repo = new Repo(db, r2);
  await repo.bootstrapAdmin('admin@example.com', true, 1);
  await repo.createRecord(place(1), new Uint8Array([1]));
  for (let i = 0; i < 12; i++) await repo.createRecord(spi(20 + i, 'sha-r' + i, 'WO-R' + i), new Uint8Array([20 + i]));
  const all = await repo.placeRefs(id(1));
  assert.equal(all.count, 12);
  assert.equal(all.refs.length, 10, '最多列 10 筆');
  assert.equal(all.refs[0].id, id(31), '新到舊');
  const ex = await repo.placeRefs(id(1), [id(31), id(30), 'bad id']);
  assert.equal(ex.count, 10, '排除同批刪除的量測');
  assert.deepEqual(await repo.placeRefs('bad'), { count: 0, refs: [] });
  assert.equal((await repo.placeRefs(id(2))).count, 0);
});

test('pageRecords／recordCounts：記錄庫伺服器分頁、篩選、搜尋、總筆數與精簡欄位', async () => {
  const db = database(), r2 = bucket(), repo = new Repo(db, r2);
  await repo.bootstrapAdmin('admin@example.com', true, 1);
  await repo.createRecord(place(1), new Uint8Array([1]));
  for (let i = 0; i < 7; i++) await repo.createRecord({ ...spi(40 + i, 'sha-p' + i, 'WO-P' + i), unmatchedRefs: ['R1', 'R2'], lot: i < 3 ? 'LOT-A' : 'LOT-B' }, new Uint8Array([40 + i]));
  const p1 = await repo.pageRecords({ kind: 'spi', limit: 3 });
  assert.equal(p1.total, 7);
  assert.deepEqual(p1.records.map(r => r.id), [id(46), id(45), id(44)], '新到舊');
  assert.equal(p1.records[0].unmatched_count, 2, '位號清單只回筆數');
  assert.equal('unmatched_refs' in p1.records[0], false);
  assert.equal(JSON.parse(p1.records[0].meta).unmatchedRefs, undefined, 'meta 不帶位號清單');
  const [ts, cid] = p1.next.split(',');
  const p2 = await repo.pageRecords({ kind: 'spi', limit: 3, cursorCreated: Number(ts), cursorId: cid });
  assert.deepEqual(p2.records.map(r => r.id), [id(43), id(42), id(41)]);
  assert.equal(p2.total, undefined, '後續頁不再計數');
  const hit = await repo.pageRecords({ kind: 'spi', q: 'lot-a' });
  assert.equal(hit.total, 3, '搜尋不分大小寫');
  assert.equal((await repo.pageRecords({ kind: 'spi', q: 'wo-p6' })).records[0].id, id(46));
  assert.equal((await repo.pageRecords({ kind: 'spi', q: 'x' })).total, 7, '1 個字不搜尋');
  assert.equal((await repo.pageRecords({ kind: 'spi', q: '100%' })).total, 0, '萬用字元被跳脫');
  assert.equal((await repo.pageRecords({ kind: 'spi', lifecycle: 'superseded' })).total, 0);
  assert.equal((await repo.pageRecords({ kind: 'place' })).total, 1);
  assert.deepEqual(await repo.recordCounts(), { spi: 7, place: 1, layout: 0 });
});

test('記錄庫 API：view=page、counts=1、place_refs，以及管理者初始化同一個 D1 只寫一次', async () => {
  const { db, env, cookie, upload } = apiHarness();
  let boots = 0;
  const prep = db.prepare;
  db.prepare = (sql) => { if (/admin_bootstrap/.test(sql) && /INSERT OR IGNORE INTO system_settings/.test(sql)) boots++; return prep(sql); };
  const pl = (await (await upload('admin@example.com', { kind: 'place', part: 'P', rev: 'V5', side: 'TOP', unit: 'mm', name: 'p.csv' },
    'RefDes,X,Y,Layer\nU1,1,2,L1-TOP\n')).json()).record;
  await upload('admin@example.com', { kind: 'spi', part: 'P', rev: 'V5', side: 'TOP', placeId: pl.id, workOrder: 'WO-API', name: 's.csv' },
    'Component ID,PAD ID,Height(%)1\nU1_1,1,88\n');
  const get = async (q, user = 'user@example.com') => handleRequest(new Request(`https://spi.test/api/records?${q}`, { headers: { cookie: await cookie(user) } }), env);
  const page = await (await get('view=page&kind=spi&q=wo-api')).json();
  assert.equal(page.total, 1);
  assert.equal(page.records[0].work_order, 'WO-API');
  assert.equal((await get('view=page&kind=spec')).status, 400, '只列量測、座標、板面圖檔');
  assert.deepEqual((await (await get('counts=1')).json()).counts, { spi: 1, place: 1, layout: 0 });
  const refs = await (await get(`place_refs=${pl.id}`)).json();
  assert.equal(refs.count, 1);
  assert.equal(refs.refs[0].work_order, 'WO-API');
  assert.equal(boots, 1, '同一個 D1 binding 只做一次管理者初始化');
});

test('pageRecords：依座標檔篩選、量測日期與料號排序（offset 分頁）、座標檔對應與使用筆數、料號清單', async () => {
  const db = database(), r2 = bucket(), repo = new Repo(db, r2);
  await repo.bootstrapAdmin('admin@example.com', true, 1);
  await repo.createRecord(place(1), new Uint8Array([1]));
  await repo.createRecord({ ...place(2), rev: 'V6' }, new Uint8Array([2]));
  await repo.createRecord({ ...spi(50, 'sha-s0', 'WO-S0', '2026-12-03') }, new Uint8Array([50]));
  await repo.createRecord({ ...spi(51, 'sha-s1', 'WO-S1', '2026-12-09') }, new Uint8Array([51]));
  await repo.createRecord({ ...spi(52, 'sha-s2', 'WO-S2', '') }, new Uint8Array([52]));
  await repo.createRecord({ ...spi(53, 'sha-s3', 'WO-S3', '2026-12-01'), rev: 'V6', placeId: id(2) }, new Uint8Array([53]));
  const m = await repo.pageRecords({ kind: 'spi', sort: 'measured', limit: 2 });
  assert.deepEqual(m.records.map(r => r.id), [id(51), id(50)], '量測日期新到舊');
  assert.equal(m.next, 'o:2');
  assert.equal(m.total, 4);
  const m2 = await repo.pageRecords({ kind: 'spi', sort: 'measured', limit: 2, offset: 2 });
  assert.deepEqual(m2.records.map(r => r.id), [id(53), id(52)], '沒有量測日期排最後');
  assert.equal(m2.next, null);
  assert.deepEqual([m.records[0].place_part, m.records[0].place_rev, m.records[0].place_side, m.records[0].place_lifecycle], ['P', 'V5', 'TOP', 'active']);
  assert.deepEqual((await repo.pageRecords({ kind: 'spi', placeId: id(2) })).records.map(r => r.id), [id(53)], '依座標檔篩選');
  const pl = await repo.pageRecords({ kind: 'place', sort: 'part' });
  assert.deepEqual(pl.records.map(r => [r.rev, r.used_by]), [['V5', 3], ['V6', 1]], '依料號版次排序並附使用筆數');
  assert.deepEqual(await repo.partCatalog(), [{ part: 'P', rev: 'V5', side: 'TOP', n: 4 }, { part: 'P', rev: 'V6', side: 'TOP', n: 2 }]);
  await repo.deleteRecord(id(2), 'admin@example.com');
  const gone = (await repo.pageRecords({ kind: 'spi', placeId: id(2) })).records[0];
  assert.equal(gone.place_id, id(2));
  assert.equal(gone.place_part, null, '座標檔已刪除時對應欄位為 null');
});

test('createRecord batch 失敗後查到同 id 但 kind／sha256 不符：拋原錯且保留原始檔', async () => {
  // sha256 不符（kind 相同）
  {
    const db = database(), r2 = bucket(), repo = new Repo(db, r2);
    db.raw.prepare(`INSERT INTO records (id, kind, part, rev, side, sha256) VALUES (?, 'spi', 'P', 'V5', 'TOP', ?)`)
      .run(id(900), 'a'.repeat(64));
    const rec = { id: id(900), kind: 'spi', part: 'P', rev: 'V5', side: 'TOP', name: 'm.csv',
      sha256: 'b'.repeat(64), user: 'user@example.com', bytes: 10, created: 900 };
    await assert.rejects(repo.createRecord(rec, new Uint8Array([9])), /UNIQUE|constraint/i, 'sha256 不符不可視為存檔成功');
    assert.equal(r2.objects.has(`records/${id(900)}`), true, '不符時保留原始檔，不 deleteBlob');
    assert.equal((await repo.getRecord(id(900))).sha256, 'a'.repeat(64), '既有紀錄不被覆寫');
  }
  // kind 不符（sha256 相同）
  {
    const db = database(), r2 = bucket(), repo = new Repo(db, r2);
    db.raw.prepare(`INSERT INTO records (id, kind, part, rev, side, sha256) VALUES (?, 'place', 'P', 'V5', 'TOP', ?)`)
      .run(id(901), 'c'.repeat(64));
    const rec = { id: id(901), kind: 'spi', part: 'P', rev: 'V5', side: 'TOP', name: 'm.csv',
      sha256: 'c'.repeat(64), user: 'user@example.com', bytes: 10, created: 901 };
    await assert.rejects(repo.createRecord(rec, new Uint8Array([9])), /UNIQUE|constraint/i, 'kind 不符不可視為存檔成功');
    assert.equal(r2.objects.has(`records/${id(901)}`), true, '不符時保留原始檔，不 deleteBlob');
    assert.equal((await repo.getRecord(id(901))).kind, 'place', '既有紀錄不被覆寫');
  }
});

test('createRecord batch 已提交但回應遺失（kind／sha256 相符）仍視為成功', async () => {
  const db = database(), r2 = bucket();
  const committedThenLost = { ...db, prepare: db.prepare,
    batch(stmts) { const result = db.batch(stmts); throw new Error('response lost'); } };
  const repo = new Repo(committedThenLost, r2);
  const rec = { id: id(902), kind: 'spi', part: 'P', rev: 'V5', side: 'TOP', name: 'm.csv',
    sha256: 'd'.repeat(64), user: 'user@example.com', bytes: 10, created: 902 };
  const out = await repo.createRecord(rec, new Uint8Array([9]));
  assert.equal(out.record.id, id(902));
  assert.equal(r2.objects.has(`records/${id(902)}`), true);
});

test('restoreMissingFile：R2 head／put 異常降級回 {} 並去敏記錄，不拋錯', async () => {
  const sha = 'e'.repeat(64), existing = { id: id(903), sha256: sha };
  const logs = [], originalError = console.error;
  console.error = (...args) => logs.push(args.join(' '));
  try {
    const headDown = { ...bucket(), head: async () => { throw new Error(`head failed records/${id(903)} ${sha}`); } };
    assert.deepEqual(await new Repo(database(), headDown).restoreMissingFile(existing, new Uint8Array([1])), {});
    const putDown = { ...bucket(), put: async () => { throw new Error(`put failed records/${id(903)} ${sha}`); } };
    assert.deepEqual(await new Repo(database(), putDown).restoreMissingFile(existing, new Uint8Array([1])), {});
  } finally { console.error = originalError; }
  assert.equal(logs.length, 2, '兩種異常都要留下 log');
  for (const line of logs) {
    assert.ok(line.includes(`${id(903).slice(0, 6)}…`), 'log 只留 id 前 6 碼');
    assert.equal(line.includes(id(903)), false, 'log 不可含完整 id');
    assert.equal(line.includes(sha), false, 'log 不可含完整 sha256');
  }
  // 正常補存路徑不變
  const r2 = bucket();
  assert.deepEqual(await new Repo(database(), r2).restoreMissingFile(existing, new Uint8Array([1])), { restored: true });
  assert.equal(r2.objects.has(`records/${id(903)}`), true);
});

// 驗收第 2 項：資料庫已寫入成功、但回應沒有送回時，不能刪掉剛存好的原始檔；原始檔已遺失的紀錄，重傳同一檔要補回。
import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { createCloudHarness } from './_cloud-harness.mjs';

const PLACE = 'RefDes,X,Y,PartType,Layer\nC1,10,20,C0402,TOP\n';
const MEAS = 'Component ID,PAD ID,Height(%)1,Volume(%)1,Area(%)1,Result1\nC1_1,1,100,101,99,PASS\n';
const GERBER = 'G04 synthetic*\n%FSLAX46Y46*%\n%MOMM*%\n%ADD10R,0.5X0.3*%\nD10*\nX10000000Y20000000D03*\nM02*\n';
const placeMeta = { kind: 'place', part: 'P', rev: 'V1', side: 'TOP', unit: 'mm', name: 'p.csv' };
const measMeta = (placeId) => ({ kind: 'spi', part: 'P', rev: 'V1', side: 'TOP', placeId, workOrder: 'WO-1', name: 'm.csv' });
const layoutMeta = { kind: 'layout', part: 'P', rev: 'V1', side: 'TOP', layer: 'paste', name: 'p.gtp' };
const text = async (r) => gunzipSync(Buffer.from(await r.arrayBuffer())).toString('utf8');

/** 下一次 batch：lost＝先寫入成功再丟錯（回應遺失）；fail＝沒有寫入就丟錯；down＝沒有寫入，且之後查詢也失敗 */
function breakBatch(h, mode) {
  const db = h.env.DB, { batch, prepare } = db;
  db.batch = async (stmts) => {
    db.batch = batch;
    if (mode === 'lost') await batch.call(db, stmts);
    if (mode === 'down') db.prepare = () => { throw new Error('D1 無法連線（測試）'); };
    throw new Error('D1 回應中斷（測試）');
  };
  return () => { db.batch = batch; db.prepare = prepare; };
}

test('資料庫已寫入、回應中斷：視為成功，原始檔保留且可下載', async () => {
  const h = await createCloudHarness();
  try {
    const place = await h.upload(placeMeta, PLACE);
    for (const [meta, src] of [[measMeta(place.id), MEAS], [layoutMeta, GERBER]]) {
      const restore = breakBatch(h, 'lost');
      const r = await h.post(meta, src);
      restore();
      assert.equal(r.status, 201, `${meta.kind} ${await r.clone().text()}`);
      const { record } = await r.json();
      const file = await h.fetch('/api/records?id=' + record.id);
      assert.equal(file.status, 200);
      assert.equal(await text(file), src);
    }
  } finally { h.close(); }
});

test('資料庫沒有寫入：照舊回錯誤，不留孤兒檔', async () => {
  const h = await createCloudHarness();
  try {
    const place = await h.upload(placeMeta, PLACE), n = h.objects.size;
    const restore = breakBatch(h, 'fail');
    const r = await h.post(measMeta(place.id), MEAS);
    restore();
    assert.ok(r.status >= 500);
    assert.equal(h.objects.size, n);
    assert.equal((await h.post(measMeta(place.id), MEAS)).status, 201, '可重新上傳');
  } finally { h.close(); }
});

test('無法確認資料庫有沒有寫入：保留原始檔，不刪', async () => {
  const h = await createCloudHarness();
  try {
    const place = await h.upload(placeMeta, PLACE), n = h.objects.size;
    const restore = breakBatch(h, 'down');
    const r = await h.post(measMeta(place.id), MEAS);
    restore();
    assert.ok(r.status >= 500);
    assert.equal(h.objects.size, n + 1);
  } finally { h.close(); }
});

test('紀錄在、原始檔已遺失：重傳同一檔會補回，並說明已補存', async () => {
  const h = await createCloudHarness();
  try {
    const place = await h.upload(placeMeta, PLACE);
    const meas = await h.upload(measMeta(place.id), MEAS);
    const layout = await h.upload(layoutMeta, GERBER);
    for (const [rec, meta, src] of [[meas, measMeta(place.id), MEAS], [place, placeMeta, PLACE], [layout, layoutMeta, GERBER]]) {
      h.objects.delete('records/' + rec.id);
      assert.equal((await h.fetch('/api/records?id=' + rec.id)).status, 404);
      const r = await h.post(meta, src), j = await r.json();
      assert.equal(j.existing, rec.id);
      assert.equal(j.restored, true);
      if (meta.kind === 'spi') assert.match(j.error, /已補存/);
      const file = await h.fetch('/api/records?id=' + rec.id);
      assert.equal(await text(file), src, meta.kind);
      // 原始檔在時不重寫，也不說補存
      const again = await (await h.post(meta, src)).json();
      assert.equal(again.existing, rec.id);
      assert.ok(!again.restored);
    }
    // 內容不同的檔不能蓋掉
    h.objects.delete('records/' + layout.id);
    const other = await h.post(layoutMeta, GERBER.replace('0.5X0.3', '0.6X0.3'));
    assert.equal(other.status, 409);
    assert.ok(!h.objects.has('records/' + layout.id));
  } finally { h.close(); }
});

// 刪除的紀錄保留 30 天可救回：用真的 Worker API＋SQLite 測試台走一遍刪除、救回、衝突、權限與滿期清除。
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/worker.mjs";
import { createCloudHarness } from "./_cloud-harness.mjs";

const DAY = 86_400_000;
const PLACE = "RefDes,X,Y,PartType,Layer\nC1,10,20,C0402,TOP\nU1,30,25,QFN16,TOP\n";
const wide = (bump = 0) => "Component ID,PAD ID,Height(%)1,Volume(%)1,Area(%)1,Result1\n" +
  [["C1_1", 1], ["C1_1", 2], ["U1_1", 1]].map(([c, p], i) => `${c},${p},${(100 + i + bump).toFixed(1)},101.0,99.0,PASS`).join("\n") + "\n";

async function setup() {
  const h = await createCloudHarness();
  const place = await h.upload({ kind: "place", part: "TR", rev: "V1", side: "TOP", unit: "mm", name: "pl.csv" }, PLACE);
  const meta = { kind: "spi", part: "TR", rev: "V1", side: "TOP", placeId: place.id, workOrder: "WO-1", lot: "L-1", measuredDate: "2026-12-01", vendor: "lirong", stencil: 120 };
  const spi = await h.upload({ ...meta, name: "A.csv" }, wide());
  const call = async (path, method = "GET", body, viewer = false) => {
    const r = await h.fetch(path, { method, ...(body ? { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}) }, viewer);
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return { h, place, spi, meta, call, del: (id) => call(`/api/records?id=${id}`, "DELETE"), restore: (id, v) => call("/api/records", "PATCH", { action: "restore", id }, v),
    row: (id) => ({ ...h.db.prepare("SELECT * FROM records WHERE id = ?").get(id) }), audits: (a) => h.db.prepare("SELECT * FROM audit_log WHERE action = ?").all(a) };
}

test("刪除後清單、下載、搜尋都看不到；救回後每個欄位與原始檔都和刪除前相同", async () => {
  const t = await setup();
  const before = t.row(t.spi.id), file = Buffer.from(t.h.objects.get(`records/${t.spi.id}`));
  assert.equal((await t.del(t.spi.id)).status, 200);
  assert.equal((await t.call(`/api/records?id=${t.spi.id}`)).status, 404);
  assert.equal((await t.call("/api/records?kind=spi")).body.records.length, 0);
  assert.equal((await t.call("/api/records?q=TR")).body.records.filter((r) => r.kind === "spi").length, 0);

  const list = (await t.call("/api/records?trash=1")).body;
  assert.equal(list.total, 1);
  assert.equal(list.records[0].id, t.spi.id);
  assert.equal(list.records[0].restorable_until - list.records[0].deleted_at, 30 * DAY);
  assert.ok(!("meta" in list.records[0]) && !("value" in list.records[0]), "清單只回摘要");

  assert.equal((await t.restore(t.spi.id)).status, 200);
  assert.deepEqual(t.row(t.spi.id), before);
  assert.deepEqual(Buffer.from(t.h.objects.get(`records/${t.spi.id}`)), file);
  assert.equal((await t.call("/api/records?trash=1")).body.total, 0);
  assert.equal(t.audits("restore").length, 1);
  assert.equal((await t.restore(t.spi.id)).status, 404, "不能救回兩次");
  t.h.close();
});

test("座標檔救回後重新占用料號、版次、面別，引用它的量測自動接回", async () => {
  const t = await setup();
  await t.del(t.place.id);
  const page = async () => (await t.call("/api/records?view=page&kind=spi")).body.records[0];
  assert.equal((await page()).place_part, null);
  assert.equal((await t.restore(t.place.id)).status, 200);
  assert.equal((await page()).place_part, "TR");
  assert.equal(t.h.db.prepare("SELECT record_id FROM coordinate_scopes WHERE part='TR' AND rev='V1' AND side='TOP'").get().record_id, t.place.id);
  t.h.close();
});

test("已有新的座標檔或已重新匯入同一檔時不覆蓋，說明原因，之後仍可救回", async () => {
  const t = await setup();
  await t.del(t.place.id);
  const newer = await t.h.upload({ kind: "place", part: "TR", rev: "V1", side: "TOP", unit: "mm", name: "new.csv" }, PLACE.replace("10,20", "11,21"));
  const r = await t.restore(t.place.id);
  assert.equal(r.status, 409);
  assert.match(r.body.error, /已有另一份座標檔/);
  assert.equal(r.body.existing, newer.id);
  await t.del(newer.id);
  assert.equal((await t.restore(t.place.id)).status, 200, "刪掉新的那份後可以救回");

  await t.del(t.spi.id);
  const again = await t.h.upload({ ...t.meta, name: "A.csv" }, wide());
  const dup = await t.restore(t.spi.id);
  assert.equal(dup.status, 409);
  assert.match(dup.body.error, /已重新匯入/);
  assert.equal(t.row(again.id).lifecycle, "active", "現有資料不變");
  t.h.close();
});

test("刪除後又匯入同工單的另一份量測，救回的那份交給管理者判定", async () => {
  const t = await setup();
  await t.del(t.spi.id);
  await new Promise((r) => setTimeout(r, 5));
  const other = await t.h.upload({ ...t.meta, name: "B.csv" }, wide(3));
  assert.equal(other.lifecycle, "active");
  const r = await t.restore(t.spi.id);
  assert.equal(r.status, 200);
  assert.equal(r.body.lifecycle, "pending_review");
  assert.equal(t.row(other.id).lifecycle, "active");
  t.h.close();
});

test("只有管理者能看已刪除清單、救回與解除封存；非管理者操作不改變資料", async () => {
  const t = await setup();
  assert.equal((await t.call("/api/records", "PATCH", { action: "archive_place", id: t.place.id })).status, 200);
  assert.equal((await t.call("/api/records", "PATCH", { action: "unarchive_place", id: t.place.id }, true)).status, 403);
  assert.equal(t.row(t.place.id).lifecycle, "archived");
  assert.equal((await t.call("/api/records", "PATCH", { action: "unarchive_place", id: t.place.id })).status, 200);
  assert.equal(t.row(t.place.id).lifecycle, "active");
  assert.equal((await t.call(`/api/records?places_for=TR&side=TOP&rev=V1`)).body.placements.length, 1, "解除封存後可再選用");
  assert.equal(t.audits("unarchive_place").length, 1);

  await t.del(t.spi.id);
  assert.equal((await t.call("/api/records?trash=1", "GET", null, true)).status, 403);
  assert.equal((await t.restore(t.spi.id, true)).status, 403);
  assert.equal((await t.call("/api/records?trash=1")).body.total, 1);
  t.h.close();
});

test("資料庫寫入失敗時整筆不刪；已刪除的再刪一次不會動到原始檔", async () => {
  const t = await setup();
  const batch = t.h.env.DB.batch, err = console.error;
  t.h.env.DB.batch = () => { throw new Error("D1 down"); };
  console.error = () => {};
  try { assert.equal((await t.del(t.spi.id)).status, 503); } finally { t.h.env.DB.batch = batch; console.error = err; }
  assert.equal(t.row(t.spi.id).lifecycle, "active");
  assert.equal((await t.call("/api/records?trash=1")).body.total, 0);
  await t.del(t.spi.id);
  assert.equal((await t.del(t.spi.id)).status, 404);
  assert.ok(t.h.objects.has(`records/${t.spi.id}`));
  assert.equal((await t.restore(t.spi.id)).status, 200);
  t.h.close();
});

test("排程：未滿 30 天不動；滿 30 天刪掉原始檔並留稽核；原始檔刪不掉就留到下次", async () => {
  const t = await setup();
  await t.del(t.spi.id);
  const key = `records/${t.spi.id}`, { repo, objects } = t.h;
  await worker.scheduled({}, t.h.env);
  assert.ok(objects.has(key));
  const later = Date.now() + 30 * DAY + 1000;
  assert.equal((await repo.restoreRecord(t.spi.id, "a", later)).status, 404, "滿期後不能救回");
  assert.equal((await repo.listTrash(later)).total, 0);

  const del = t.h.env.BLOBS.delete, err = console.error;
  t.h.env.BLOBS.delete = async () => { throw new Error("R2 down"); };
  console.error = () => {};
  try { assert.equal(await repo.purgeTrash(later), 0); } finally { t.h.env.BLOBS.delete = del; console.error = err; }
  assert.ok(await repo.trashEntry(t.spi.id), "留到下次重試");

  assert.equal(await repo.purgeTrash(later), 1);
  assert.ok(!objects.has(key));
  assert.equal(await repo.trashEntry(t.spi.id), null);
  assert.equal(t.audits("purge").length, 1);
  assert.ok(objects.has(`records/${t.place.id}`), "其他紀錄不受影響");
  t.h.close();
});

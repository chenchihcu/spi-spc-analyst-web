// 料號規格（kind:"spec"）資料層：本體驗證（頁面與伺服器同規則）、records 欄位、D1 版本號／預設版原子切換與稽核、Worker 路由、本機模式
// 全部使用合成資料（不含客戶資料）
import { settled } from "./_wait.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { partSpecCheck, partSpecCanon, checkSpecBody, PART_SPEC_SCHEMA } from "../lib/part-spec-core.mjs";
import { checkMeta, handleRecords } from "../lib/records-core.mjs";
import { Repo } from "../lib/repo.mjs";
import { handleRequest } from "../cloudflare/worker.mjs";
import { issueToken, COOKIE } from "../lib/auth-handler.mjs";

const require = createRequire(import.meta.url);
const { loadCore, HTML, withIdb } = require("./_load.js");
const { JSDOM } = (() => { try { return require("jsdom"); } catch { return {}; } })();
const core = loadCore();

const W = (lsl, tgt, usl) => ({ lsl, tgt, usl });
const spec = (part = "301-000100124", extra = {}) => ({
  schema: PART_SPEC_SCHEMA, part, stencilRef: 88,
  specs: { volume: W(70, 100, 130), hpct: W(75, 100, 125), area: W(70, 100, 130), offx: W(-75, 0, 75), offy: W(-75, 0, 75) },
  groups: { "U2 BGA": { volume: W(80, 100, 120) } }, note: "合成測試", ...extra,
});
const body = (o) => Buffer.from(partSpecCanon(partSpecCheck(o).spec));
const sha = (b) => createHash("sha256").update(b).digest("hex");

/* ---------- 本體驗證：頁面 core 與伺服器 lib 同一套規則 ---------- */
const CASES = [
  ["合格", spec()],
  ["目標可空", spec("P1", { specs: { ...spec().specs, offx: { lsl: -50, usl: 50 } } })],
  ["版本錯", { ...spec(), schema: "x/1" }],
  ["缺料號", spec("  ")],
  ["缺項目", { ...spec(), specs: { volume: W(70, 100, 130) } }],
  ["LSL ≥ USL", spec("P1", { specs: { ...spec().specs, area: W(130, 100, 70) } })],
  ["字串數值", spec("P1", { specs: { ...spec().specs, area: { lsl: "70", tgt: 100, usl: 130 } } })],
  ["目標超出", spec("P1", { specs: { ...spec().specs, hpct: W(75, 140, 125) } })],
  ["群組不支援項目", spec("P1", { groups: { G: { height: W(1, 2, 3) } } })],
  ["群組名稱空白", spec("P1", { groups: { " ": { volume: W(80, 100, 120) } } })],
  ["空群組略過", spec("P1", { groups: { G: {} } })],
  ["HTML 字元清除", spec("<P1>", { note: "<b>x</b>" })],
  ["鋼板厚度超出範圍", spec("P1", { stencilRef: 9999 })],
  ["群組名稱含特殊字元", spec("P1", { groups: { "A&B": { volume: W(80, 100, 120) } } })],
  ["群組名稱前後空白", spec("P1", { groups: { " U2": { volume: W(80, 100, 120) } } })],
  ["群組名稱超過 64 字", spec("P1", { groups: { ["G".repeat(65)]: { volume: W(80, 100, 120) } } })],
  ["單邊 LSL（標準值與 USL 空）", spec("P1", { specs: { ...spec().specs, volume: W(75, null, null) } })],
  ["單邊 LSL 含標準值", spec("P1", { specs: { ...spec().specs, volume: W(75, 100, null) } })],
  ["單邊 USL（標準值與 LSL 空）", spec("P1", { specs: { ...spec().specs, area: W(null, null, 130) } })],
  ["單邊 USL 含標準值", spec("P1", { specs: { ...spec().specs, area: W(null, 100, 130) } })],
  ["雙邊皆空拒收", spec("P1", { specs: { ...spec().specs, volume: W(null, 100, null) } })],
  ["單邊 LSL 標準值低於 LSL 拒收", spec("P1", { specs: { ...spec().specs, volume: W(80, 70, null) } })],
  ["單邊 USL 標準值高於 USL 拒收", spec("P1", { specs: { ...spec().specs, area: W(null, 140, 130) } })],
];

test("規格檔驗證：頁面 partSpecCheck／partSpecCanon 與伺服器 lib 結果完全相同", () => {
  for (const [name, o] of CASES) {
    const a = partSpecCheck(o), b = core.partSpecCheck(JSON.parse(JSON.stringify(o)));
    assert.deepEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(a)), name);
    if (a.spec) assert.equal(core.partSpecCanon(b.spec), partSpecCanon(a.spec), name + "（標準化）");
  }
  assert.equal(partSpecCheck(spec()).spec.groups["U2 BGA"].volume.lsl, 80);
  assert.match(partSpecCheck(CASES[5][1]).error, /面積 的 LSL 必須小於 USL/);
  assert.match(partSpecCheck(CASES[6][1]).error, /必須是數字/);
  assert.deepEqual(partSpecCheck(CASES[10][1]).spec.groups, {});
  assert.equal(partSpecCheck(CASES[11][1]).spec.part, "P1");
  assert.equal(partSpecCheck(CASES[12][1]).spec.stencilRef, null);
  for (const i of [13, 14, 15]) assert.match(partSpecCheck(CASES[i][1]).error, /群組名稱/, CASES[i][0] + "：不改寫群組名稱，直接拒收");
  assert.equal(partSpecCheck(CASES[16][1]).spec.specs.volume.usl, null);
  assert.equal(partSpecCheck(CASES[17][1]).spec.specs.volume.tgt, 100);
  assert.equal(partSpecCheck(CASES[18][1]).spec.specs.area.lsl, null);
  assert.equal(partSpecCheck(CASES[19][1]).spec.specs.area.tgt, 100);
  assert.match(partSpecCheck(CASES[20][1]).error, /至少須設定 LSL 或 USL 之一/);
  assert.match(partSpecCheck(CASES[21][1]).error, /的目標不可小於 LSL/);
  assert.match(partSpecCheck(CASES[22][1]).error, /的目標不可大於 USL/);
});

test("單邊規格分析：classify 與 analyze 在只有 LSL 或只有 USL 時正確計算單邊 Cpk／Ppk 且不誤判缺界", () => {
  const specs = {
    volume: { lsl: 70, tgt: null, usl: null },
    height: { lsl: null, tgt: 120, usl: 160 },
    hpct: { lsl: null, tgt: 100, usl: 133.33 },
    area: { lsl: null, tgt: null, usl: 130 },
    offx: { lsl: -75, tgt: 0, usl: 75 },
    offy: { lsl: -75, tgt: 0, usl: 75 },
  };
  const st = { stencil: 120, htol: { lo: null, hi: 133.33 }, step: { on: false, zones: [] }, specsG: {}, heightUnit: "um" };
  assert.deepEqual([...core.classify({ volume: 220, height: 40, area: 30, offx: 0, offy: 0 }, specs, st)], [], "單邊上/下限缺口側不誤報");
  assert.deepEqual([...core.classify({ volume: 65, height: 165, area: 140, offx: 0, offy: 0 }, specs, st)], ["INS", "BRG", "HIH"], "單邊超標正確分類");
  const rows = Array.from({ length: 12 }, (_, i) => ({
    board: `B${String(Math.floor(i / 4) + 1).padStart(2, "0")}`,
    pad: `U1-${(i % 4) + 1}`,
    group: "0402",
    volume: 95 + (i % 4) * 3,
    height: 115 + (i % 3) * 4,
    area: 100 + (i % 4) * 2,
    offx: (i % 3) - 1,
    offy: 0,
    w: 0.7,
    d: 0.7,
  }));
  const A = core.analyze({ ...core.S, rows, specs, stencil: 120, htol: { lo: null, hi: 133.33 }, step: { on: false, zones: [] }, specsG: {}, heightUnit: "um", group: "ALL", metric: "volume" });
  assert.ok(Number.isNaN(A.cap.cp), "只有 LSL 時體積 Cp 為 NaN");
  assert.ok(Number.isFinite(A.cap.cpk) && A.cap.cpk > 0, "只有 LSL 時體積 Cpk 為有限正值");
  assert.ok(Number.isNaN(A.cap.pp), "只有 LSL 時體積 Pp 為 NaN");
  assert.ok(Number.isFinite(A.cap.ppk) && A.cap.ppk > 0, "只有 LSL 時體積 Ppk 為有限正值");
  const AH = core.analyze({ ...core.S, rows, specs, stencil: 120, htol: { lo: null, hi: 133.33 }, step: { on: false, zones: [] }, specsG: {}, heightUnit: "um", group: "ALL", metric: "height" });
  assert.ok(Number.isNaN(AH.cap.cp), "只有 USL 時高度 Cp 為 NaN");
  assert.ok(Number.isFinite(AH.cap.cpk) && AH.cap.cpk > 0, "只有 USL 時高度 Cpk 為有限正值");
});

test("標準化：鍵順序不同的同一份規格產生相同位元組與指紋；本體檢查擋下非標準化、料號不符與壞 JSON", () => {
  const flip = (v) => (v && typeof v === "object" ? Object.fromEntries(Object.keys(v).reverse().map((k) => [k, flip(v[k])])) : v);
  const o = spec(), rev = flip(o);
  assert.notEqual(JSON.stringify(rev), JSON.stringify(o));
  assert.equal(partSpecCanon(partSpecCheck(rev).spec), partSpecCanon(partSpecCheck(o).spec));
  const enc = core.partSpecEncode(o);
  assert.equal(Buffer.from(enc.bytes).toString(), body(o).toString(), "頁面產生的位元組與伺服器標準化相同");
  const meta = { part: o.part };
  assert.ok(checkSpecBody(body(o), meta).spec);
  assert.match(checkSpecBody(Buffer.from(JSON.stringify(o, null, 2)), meta).error, /標準化/);
  assert.match(checkSpecBody(body(o), { part: "OTHER" }).error, /料號/);
  assert.match(checkSpecBody(Buffer.from("{bad"), meta).error, /JSON/);
  assert.equal(core.partSpecBodyCheck(new Uint8Array(body(o)), meta).spec.part, o.part, "頁面版本體檢查");
  assert.match(core.partSpecBodyCheck(new Uint8Array(body(o)), { part: "OTHER" }).error, /料號/);
});

test("records 欄位：kind spec 只需料號；note／basedOn 清理；通用 handleRecords 拒收料號規格", async () => {
  const m = checkMeta({ kind: "spec", part: "P1", note: "<x>", basedOn: "bad", makeDefault: 1 }).meta;
  assert.deepEqual(m, { kind: "spec", part: "P1", name: "料號規格.json", note: "x", basedOn: "", makeDefault: true });
  assert.match(checkMeta({ kind: "spec", part: "" }).error, /料號/);
  assert.match(checkMeta({ kind: "other", part: "X" }).error, /類型/);
  const r = await handleRecords(new Request("https://x.test/api/records", { method: "POST", body: gzipSync(body(spec())), headers: { "x-spi-user": "a", "x-rec-meta": encodeURIComponent(JSON.stringify({ kind: "spec", part: "301-000100124" })) } }), {});
  assert.equal(r.status, 400);
});

/* ---------- D1（node:sqlite 模擬，套用正式 migrations） ---------- */
function makeD1() {
  const sqlite = new DatabaseSync(":memory:");
  for (const f of ["0002_free_plan_schema.sql", "0003_v110.sql", "0005_record_catalog_enhancement.sql", "0006_placement_and_snapshot.sql", "0007_controlled_coordinate_import.sql", "0008_shares_token_hash.sql"])
    sqlite.exec(readFileSync(new URL(`../cloudflare/migrations/${f}`, import.meta.url), "utf8"));
  const stmt = (sql, params) => ({
    async first() { return sqlite.prepare(sql).get(...params) || null; },
    async all() { return { results: sqlite.prepare(sql).all(...params) }; },
    async run() { const i = sqlite.prepare(sql).run(...params); return { success: true, meta: { changes: i.changes } }; },
  });
  return {
    sqlite,
    prepare: (sql) => ({ bind: (...p) => stmt(sql, p) }),
    // D1 batch 為單一交易：任一句失敗全部撤回
    async batch(list) { sqlite.exec("BEGIN"); try { const out = []; for (const s of list) out.push(await s.run()); sqlite.exec("COMMIT"); return out; } catch (e) { sqlite.exec("ROLLBACK"); throw e; } },
  };
}
const r2 = () => { const m = new Map(); return { m, put: async (k, v) => m.set(k, v), get: async (k) => (m.has(k) ? { body: m.get(k) } : null), head: async (k) => (m.has(k) ? { key: k } : null), delete: async (k) => m.delete(k) }; };
let seq = 0;
const newId = () => ("id" + String(++seq).padStart(20, "0")).slice(0, 22);
const specRec = (o, extra = {}) => { const b = body(o); return { rec: { id: newId(), kind: "spec", part: o.part, name: "料號規格.json", note: o.note, basedOn: "", makeDefault: false, bytes: b.length, sha256: sha(b), user: "a@x.tw", created: Date.now() + seq, ...extra }, gz: gzipSync(b) }; };
const defaults = (db, part) => db.sqlite.prepare("SELECT id FROM records WHERE kind='spec' AND part=? AND json_extract(meta,'$.isDefault')=1").all(part).map((r) => r.id);
const audits = (db, action) => db.sqlite.prepare("SELECT * FROM audit_log WHERE action=? ORDER BY seq").all(action).map((r) => ({ ...r, detail: JSON.parse(r.detail) }));

test("D1：版本號依同料號遞增；設為預設與建立同一交易，同料號只有一個預設，稽核記錄 from／to", async () => {
  const db = makeD1(), repo = new Repo(db, r2());
  const a = specRec(spec(), { makeDefault: true });
  const r1 = await repo.createRecord(a.rec, a.gz);
  assert.equal(r1.record.ver, 1); assert.equal(r1.record.isDefault, true); assert.equal(r1.record.makeDefault, undefined);
  const b = specRec(spec(undefined, { note: "第二版" }), { makeDefault: true });
  const r2v = await repo.createRecord(b.rec, b.gz);
  assert.equal(r2v.record.ver, 2);
  assert.deepEqual(defaults(db, "301-000100124"), [b.rec.id], "舊預設已清除");
  const sw = audits(db, "set_default_spec");
  assert.equal(sw.length, 2);
  assert.deepEqual(sw[1].detail.from, [a.rec.id]); assert.equal(sw[1].detail.to, b.rec.id); assert.equal(sw[1].by, "a@x.tw");
  // 不設為預設的新版本：版本號照樣遞增，預設不變
  const c = specRec(spec(undefined, { note: "第三版" }));
  assert.equal((await repo.createRecord(c.rec, c.gz)).record.ver, 3);
  assert.deepEqual(defaults(db, "301-000100124"), [b.rec.id]);
  // 其他料號各自從 v1 開始
  const o = specRec(spec("P-OTHER"));
  assert.equal((await repo.createRecord(o.rec, o.gz)).record.ver, 1);
  // 列表：新到舊、meta 攤平、只含該料號
  const list = await repo.getSpecsForPart("301-000100124");
  assert.deepEqual(list.map((x) => x.ver), [3, 2, 1]);
  assert.deepEqual(list.map((x) => x.isDefault), [false, true, false]);
  assert.equal(list[1].note, "第二版");
  assert.deepEqual(Object.keys(list[0]).sort(), ["basedOn", "bytes", "created", "id", "isDefault", "kind", "name", "note", "part", "sha256", "user", "ver"]);
});

test("D1：相同內容同料號回 409 並指出既有版本；刪除的版本 30 天內還救得回，版本號不重複使用", async () => {
  const db = makeD1(), repo = new Repo(db, r2());
  const a = specRec(spec());
  await repo.createRecord(a.rec, a.gz);
  const dup = specRec(spec());
  const r = await repo.createRecord(dup.rec, dup.gz);
  assert.equal(r.status, 409); assert.equal(r.existing, a.rec.id);
  const b = specRec(spec(undefined, { note: "v2" }));
  await repo.createRecord(b.rec, b.gz);
  await repo.deleteRecord(b.rec.id, "a@x.tw");
  const c = specRec(spec(undefined, { note: "v3" }));
  assert.equal((await repo.createRecord(c.rec, c.gz)).record.ver, 3, "v2 還救得回，新版本不可再用 2");
  assert.equal((await repo.restoreRecord(b.rec.id, "admin@x.tw")).ok, true);
  assert.deepEqual((await repo.getSpecsForPart(a.rec.part)).map((s) => s.ver).sort(), [1, 2, 3]);
});

test("D1：任何登入者都能設為預設；已是預設時不重複寫稽核；座標檔代碼不可當料號規格", async () => {
  const db = makeD1(), repo = new Repo(db, r2());
  const a = specRec(spec(), { makeDefault: true }), b = specRec(spec(undefined, { note: "v2" }));
  await repo.createRecord(a.rec, a.gz); await repo.createRecord(b.rec, b.gz);
  const res = await repo.setDefaultSpec(b.rec.id, "other@x.tw");
  assert.equal(res.success, true); assert.deepEqual(res.from, [a.rec.id]);
  assert.deepEqual(defaults(db, "301-000100124"), [b.rec.id]);
  const n = audits(db, "set_default_spec").length;
  assert.equal((await repo.setDefaultSpec(b.rec.id, "other@x.tw")).unchanged, true);
  assert.equal(audits(db, "set_default_spec").length, n);
  assert.equal(audits(db, "set_default_spec").at(-1).by, "other@x.tw");
  const place = { id: newId(), kind: "place", part: "301-000100124", rev: "V1", name: "座標檔.csv", isDefault: true, bytes: 3, sha256: sha("abc"), user: "a@x.tw", created: 1 };
  await repo.createRecord(place, gzipSync("abc"));
  assert.equal((await repo.setDefaultSpec(place.id, "a@x.tw")).status, 404);
  assert.equal((await repo.setDefaultSpec("bad", "a@x.tw")).status, 400);
  assert.equal(JSON.parse(db.sqlite.prepare("SELECT meta FROM records WHERE id=?").get(place.id).meta).isDefault, true, "座標檔預設不受影響");
});

test("D1 並行：建立新版設預設與切換預設同時發生（都以同一份舊狀態讀取），執行後同料號仍恰好一個預設", async () => {
  const db = makeD1(), repo = new Repo(db, r2());
  const a = specRec(spec(), { makeDefault: true }), b = specRec(spec(undefined, { note: "v2" }));
  await repo.createRecord(a.rec, a.gz); await repo.createRecord(b.rec, b.gz);
  // 兩個請求都讀完舊預設後才放行各自的 batch（D1 依序執行 batch）
  const batch = db.batch.bind(db), waiting = [];
  db.batch = (list) => new Promise((ok, no) => { waiting.push(() => batch(list).then(ok, no)); if (waiting.length === 2) waiting.reduce((p, f) => p.then(f), Promise.resolve()); });
  const c = specRec(spec(undefined, { note: "v3" }), { makeDefault: true });
  await Promise.all([repo.createRecord(c.rec, c.gz), repo.setDefaultSpec(b.rec.id, "other@x.tw")]);
  const sw = audits(db, "set_default_spec").slice(-2);
  assert.deepEqual(sw[0].detail.from, [a.rec.id]);
  assert.deepEqual(sw[1].detail.from, [sw[0].detail.to], "from 於 batch 執行當下取得：記錄實際被取代的版本，而非請求前讀到的舊狀態");
  assert.equal(defaults(db, "301-000100124").length, 1, "清除在交易執行當下選取資料列，不會留下兩個預設");
  assert.deepEqual(defaults(db, "301-000100124"), [sw[1].detail.to], "後執行者（稽核順序在後）勝出");
});

test("D1：版本列表依版本號排序（建立時間相同也不錯序）；料號規格不可修改中繼資料", async () => {
  const db = makeD1(), repo = new Repo(db, r2());
  const a = specRec(spec(), { id: "zzzzzzzzzzzzzzzzzzzzzz", created: 5 }), b = specRec(spec(undefined, { note: "v2" }), { id: "aaaaaaaaaaaaaaaaaaaaaa", created: 5 });
  await repo.createRecord(a.rec, a.gz); await repo.createRecord(b.rec, b.gz);
  assert.deepEqual((await repo.getSpecsForPart("301-000100124")).map((x) => [x.ver, x.id]), [[2, b.rec.id], [1, a.rec.id]]);
  const r = await repo.updateRecordMeta(a.rec.id, { note: "改備註" }, "a@x.tw");
  assert.equal(r.status, 400); assert.match(r.error, /不能修改/);
});

/* ---------- Worker 路由（含登入） ---------- */
test("Worker：POST 料號規格由伺服器驗證本體與指紋；specs_for 列出版本；PATCH set_default_spec 切換預設", async () => {
  const AUTH = { AUTH_USERS: JSON.stringify({ "local@example.com": "pepper-hmac-sha256$600000$" + "0".repeat(64) }), AUTH_PEPPER: "p".repeat(40), AUTH_SECRET: "s".repeat(40), AUTH_KDF_ITER: "600000" };
  const db = makeD1(), env = { ...AUTH, DB: db, BLOBS: r2(), ASSETS: { fetch: async () => new Response("") } };
  const cookie = `${COOKIE}=${await issueToken(env, "local@example.com")}`;
  // 設預設規格只限管理者（健檢 M1）
  db.sqlite.prepare("INSERT INTO admin_roles (user, granted_at, granted_by) VALUES (?, ?, ?)").run("local@example.com", 1, "test");
  const U = "https://spi.example.test/api/records";
  const post = (b, meta, shaHdr = sha(b)) => handleRequest(new Request(U, { method: "POST", body: gzipSync(b), headers: { cookie, origin: "https://spi.example.test", "content-type": "application/gzip", "x-raw-bytes": String(b.length), "x-raw-sha256": shaHdr, "x-rec-meta": encodeURIComponent(JSON.stringify(meta)) } }), env);
  const meta = { kind: "spec", part: "301-000100124", makeDefault: true };
  const ok = await post(body(spec()), meta);
  assert.equal(ok.status, 201, await ok.clone().text());
  const v1 = (await ok.json()).record;
  assert.equal(v1.ver, 1); assert.equal(v1.isDefault, true); assert.equal(v1.user, "local@example.com");
  assert.equal((await post(Buffer.from(JSON.stringify(spec(), null, 1)), meta)).status, 400, "非標準化");
  assert.equal((await post(body(spec("OTHER")), meta)).status, 400, "料號不符");
  assert.equal((await post(body(spec(undefined, { note: "v2" })), meta, "0".repeat(64))).status, 400, "指紋不符");
  const bad = spec(); bad.specs.volume = W(130, 100, 70);
  assert.match((await (await post(Buffer.from(JSON.stringify(bad)), meta)).json()).error, /LSL 必須小於 USL/);
  const v2 = (await (await post(body(spec(undefined, { note: "v2" })), { ...meta, makeDefault: false, note: "標頭的另一種說法" })).json()).record;
  assert.equal(v2.note, "v2", "索引的備註取自已驗證的規格檔本體，不採用標頭");
  const list = await (await handleRequest(new Request(U + "?specs_for=301-000100124", { headers: { cookie } }), env)).json();
  assert.deepEqual(list.specs.map((x) => [x.ver, x.isDefault]), [[2, false], [1, true]]);
  const sw = await handleRequest(new Request(U, { method: "PATCH", body: JSON.stringify({ action: "set_default_spec", id: v2.id }), headers: { cookie, origin: "https://spi.example.test", "content-type": "application/json" } }), env);
  assert.equal(sw.status, 200, await sw.clone().text());
  assert.deepEqual(defaults(db, "301-000100124"), [v2.id]);
  // 量測紀錄列表（預設 kind=spi）不會混入料號規格
  assert.equal((await (await handleRequest(new Request(U, { headers: { cookie } }), env)).json()).records.length, 0);
});

test("健檢 M1：一般使用者可新增規格版本，但不能設成料號預設（POST makeDefault、PATCH set_default_spec 都回 403）；管理者可以", async () => {
  const users = { "boss@example.com": "pepper-hmac-sha256$600000$" + "0".repeat(64), "user@example.com": "pepper-hmac-sha256$600000$" + "1".repeat(64) };
  const AUTH = { AUTH_USERS: JSON.stringify(users), AUTH_PEPPER: "p".repeat(40), AUTH_SECRET: "s".repeat(40), AUTH_KDF_ITER: "600000" };
  const db = makeD1(), env = { ...AUTH, DB: db, BLOBS: r2(), ASSETS: { fetch: async () => new Response("") } };
  db.sqlite.prepare("INSERT INTO admin_roles (user, granted_at, granted_by) VALUES (?, ?, ?)").run("boss@example.com", 1, "test");
  const boss = `${COOKIE}=${await issueToken(env, "boss@example.com")}`;
  const user = `${COOKIE}=${await issueToken(env, "user@example.com")}`;
  const U = "https://spi.example.test/api/records";
  const post = (cookie, b, meta) => handleRequest(new Request(U, { method: "POST", body: gzipSync(b), headers: { cookie, origin: "https://spi.example.test", "content-type": "application/gzip", "x-raw-bytes": String(b.length), "x-raw-sha256": sha(b), "x-rec-meta": encodeURIComponent(JSON.stringify(meta)) } }), env);
  const patch = (cookie, id) => handleRequest(new Request(U, { method: "PATCH", body: JSON.stringify({ action: "set_default_spec", id }), headers: { cookie, origin: "https://spi.example.test", "content-type": "application/json" } }), env);
  const part = "301-000100124";
  const v1 = (await (await post(boss, body(spec()), { kind: "spec", part, makeDefault: true })).json()).record;
  assert.equal(v1.isDefault, true, "管理者建立時可直接設為預設");

  const denied = await post(user, body(spec(undefined, { note: "u" })), { kind: "spec", part, makeDefault: true });
  assert.equal(denied.status, 403);
  assert.match((await denied.json()).error, /只有管理者/);
  const v2res = await post(user, body(spec(undefined, { note: "u" })), { kind: "spec", part, makeDefault: false });
  assert.equal(v2res.status, 201, "一般使用者仍可新增規格版本");
  const v2 = (await v2res.json()).record;
  assert.equal(v2.isDefault, false);
  assert.equal((await patch(user, v2.id)).status, 403, "一般使用者不能切換預設");
  assert.deepEqual(defaults(db, part), [v1.id], "預設版本沒有被一般使用者改動");

  const listUser = await (await handleRequest(new Request(U + "?specs_for=" + part, { headers: { cookie: user } }), env)).json();
  const listBoss = await (await handleRequest(new Request(U + "?specs_for=" + part, { headers: { cookie: boss } }), env)).json();
  assert.equal(listUser.isAdmin, false, "介面據此隱藏「設為預設」");
  assert.equal(listBoss.isAdmin, true);
  assert.equal((await patch(boss, v2.id)).status, 200, "管理者可把一般使用者新增的版本設為預設");
  assert.deepEqual(defaults(db, part), [v2.id]);
});

/* ---------- 本機模式（IndexedDB）與雲端行為對等 ---------- */
/* 本機模式頁面（IndexedDB 以 withIdb 模擬）；run 在頁面內執行並把結果轉成本 realm 的普通物件 */
async function localPage() {
  const html = readFileSync(HTML, "utf8").replace(/<script src=[^>]+><\/script>/g, ""), errs = [];
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", beforeParse(w) {
    w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => (k === "measureText" ? () => ({ width: 1 }) : t[k] ?? (() => {})), set: (t, k, v) => ((t[k] = v), true) });
    Object.defineProperty(w.HTMLElement.prototype, "offsetParent", { get() { let e = this; while (e) { if (e.hidden) return null; e = e.parentElement; } return w.document.body; } });
    w.Element.prototype.scrollIntoView = () => {}; w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.ResizeObserver = class { observe() {} }; w.scrollTo = () => {};
    w.Chart = class { constructor() {} destroy() {} static register() {} };
    Object.assign(w, { Response, DecompressionStream });
    withIdb(w);
    w.SPI_MODULES = { bootSample: true };
    w.addEventListener("error", (e) => errs.push(e.message));
  } });
  const w = dom.window;
  await settled(w);
  assert.deepEqual(errs, [], "頁面載入無錯誤");
  w.__spec = (o) => w.SPI_MODULES.partSpecEncode(o).bytes;
  w.__s1 = spec(); w.__s2 = spec(undefined, { note: "v2" }); w.__s3 = spec(undefined, { note: "v3" });
  // 結果轉成本 realm 的普通物件，避免跨 realm 陣列在嚴格比較時原型不同
  const run = (fn) => (async () => fn(w.SPI_MODULES))().then((v) => JSON.parse(JSON.stringify(v ?? null)));
  return { w, errs, run };
}

// 舊資料由 v10.3.0 前的版本寫入；現在的程式只讀，所以測試直接照當時的格式放進瀏覽器資料庫
async function putLegacy(w, rec, bytes) {
  const d = await w.SPI_MODULES.LocalRec.open();
  await new Promise((ok, no) => {
    const t = d.transaction(["files", "meta", "log"], "readwrite");
    t.objectStore("files").put(bytes, rec.id);
    t.objectStore("meta").put(rec);
    t.objectStore("log").add({ action: "create", at: rec.created, by: rec.user, id: rec.id, kind: rec.kind });
    t.oncomplete = ok;
    t.onerror = () => no(t.error);
  });
  return rec;
}
const dumpLegacy = async (w) => {
  const d = await w.SPI_MODULES.LocalRec.open();
  const all = (name) => new Promise((ok, no) => { const q = d.transaction([name]).objectStore(name).getAll(); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  return JSON.parse(JSON.stringify({ meta: await all("meta"), log: await all("log"), files: (await all("files")).map((f) => [...f]) }));
};
const LEGACY_ONLY = /需要登入雲端資料庫；這台瀏覽器的舊資料僅供查閱/;

test("沒有登入：舊料號規格讀得到，新增、改備註、切換預設、刪除都被拒絕且不改舊資料", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const { w, errs, run } = await localPage();
  const old = await putLegacy(w, { id: newId(), kind: "spec", part: "301-000100124", ver: 1, isDefault: true, name: "料號規格.json", user: "historical@example.test", created: 1, bytes: w.__spec(w.__s1).length, sha256: "x" }, w.__spec(w.__s1));
  assert.deepEqual((await run((M) => M.LocalRec.index())).map((x) => [x.part, x.ver, x.isDefault]), [["301-000100124", 1, true]]);
  const before = await dumpLegacy(w);
  await assert.rejects(run((M) => M.RecDB.create({ kind: "spec", part: "301-000100124", makeDefault: true }, w.__spec(w.__s2))), LEGACY_ONLY);
  await assert.rejects(run((M) => M.RecDB.manage(old.id, "set_default_spec")), LEGACY_ONLY);
  await assert.rejects(run((M) => M.RecDB.updateMeta(old.id, { note: "x" })), LEGACY_ONLY);
  await assert.rejects(run((M) => M.RecDB.del(old.id)), LEGACY_ONLY);
  await assert.rejects(run((M) => M.RecDB.batchDelete([old.id])), LEGACY_ONLY);
  assert.deepEqual(await dumpLegacy(w), before, "拒絕的操作不改舊資料");
  assert.deepEqual(errs, []);
});

/* ---------- 座標檔預設版：同料號同面別只留一個預設，切換稽核記錄 from／to（雲端與本機相同） ---------- */
const placeRec = (extra = {}) => { const id = newId(); return { id, kind: "place", part: "P-PL", rev: "V1", side: "TOP", name: "座標檔.csv", isDefault: false, bytes: 3, sha256: sha(id), user: "a@x.tw", created: Date.now() + seq, ...extra }; };
const placeDefaults = (db, part) => db.sqlite.prepare("SELECT id FROM records WHERE kind='place' AND part=? AND json_extract(meta,'$.isDefault')=1").all(part).map((r) => r.id).sort();

test("D1：座標檔上傳勾選預設與切換預設都在同一交易內清除同範圍舊預設，稽核記錄 from／to；已是預設時不重複寫稽核", async () => {
  const db = makeD1(), repo = new Repo(db, r2());
  const a = placeRec({ isDefault: true }), b = placeRec({ rev: "V2", isDefault: true }), c = placeRec({ rev: "V1", side: "BOT", isDefault: true });
  for (const r of [a, b, c]) await repo.createRecord(r, gzipSync("abc"));
  assert.deepEqual(placeDefaults(db, "P-PL"), [b.id, c.id].sort(), "TOP 只留後上傳的 V2；BOT 不受影響");
  let sw = audits(db, "set_default_place");
  assert.equal(sw.length, 3);
  assert.deepEqual(sw[1].detail.from, [a.id]); assert.equal(sw[1].detail.to, b.id);
  assert.equal(sw[1].detail.kind, "place"); assert.equal(sw[1].detail.name, "座標檔.csv"); assert.equal(sw[1].detail.side, "TOP");
  assert.deepEqual(sw[2].detail.from, [], "BOT 原本沒有預設");
  // 不分面別的座標檔設為預設：兩面的預設都被取代
  const d = placeRec({ rev: "V3", side: "" });
  await repo.createRecord(d, gzipSync("abc"));
  const res = await repo.setDefaultPlacement(d.id, "other@x.tw");
  assert.deepEqual([...res.from].sort(), [b.id, c.id].sort());
  assert.deepEqual(placeDefaults(db, "P-PL"), [d.id]);
  // 切回 TOP 的 V1：取代不分面別的 V3
  assert.deepEqual((await repo.setDefaultPlacement(a.id, "a@x.tw")).from, [d.id]);
  const n = audits(db, "set_default_place").length;
  assert.equal((await repo.setDefaultPlacement(a.id, "a@x.tw")).unchanged, true);
  assert.equal(audits(db, "set_default_place").length, n, "已是唯一預設：不再寫稽核");
  // 稽核 API 帶出 kind／from／to 給稽核頁
  const top = (await repo.listAuditLog())[0];
  assert.equal(top.action, "set_default_place"); assert.equal(top.kind, "place"); assert.deepEqual(top.from, [d.id]); assert.equal(top.to, a.id);
  assert.equal((await repo.setDefaultPlacement(newId(), "a@x.tw")).status, 404);
});

test("沒有登入：舊座標檔讀得到，新增與切換預設被拒絕且不改舊資料", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const { w, errs, run } = await localPage();
  const csv = (x) => new TextEncoder().encode(`RefDes,X,Y,Layer\nU1,${x},2,TOP\n`);
  const old = await putLegacy(w, { id: newId(), kind: "place", part: "P-PL", rev: "V1", side: "TOP", name: "座標檔.csv", unit: "mm", isDefault: true, user: "historical@example.test", created: 1, bytes: csv(1).length, sha256: "x" }, csv(1));
  assert.deepEqual([...(await run((M) => M.LocalRec.get(old.id).then((u8) => [...u8])))], [...csv(1)], "原始檔內容不變");
  const before = await dumpLegacy(w);
  await assert.rejects(run((M) => M.RecDB.create({ kind: "place", part: "P-PL", rev: "V2", side: "TOP", unit: "mm", name: "新版.csv" }, csv(3))), LEGACY_ONLY);
  await assert.rejects(run((M) => M.RecDB.manage(old.id, "set_default_place")), LEGACY_ONLY);
  assert.deepEqual(await dumpLegacy(w), before);
  assert.deepEqual(errs, []);
});

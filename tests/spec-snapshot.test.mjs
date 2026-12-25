// 規格歷史：新上傳的量測紀錄在存檔當下保存料號預設規格；之後改預設規格，重開仍用存檔時的界限，可另按鈕改看目前預設規格。
// 沒有保存規格的既有紀錄不改寫，重開時用目前預設規格並照實說明。用真的 Worker＋D1 測試台。
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import * as core from "../src/core/core.mjs";
import { build } from "vite";
import { aiProvidersMetaPlugin } from "../tools/ai-meta-plugin.mjs";
import { createCloudHarness, installBrowserCloud } from "./_cloud-harness.mjs";

// cloud.mts 依賴建置時的虛擬模組：用與首頁相同的外掛打包後在 Node 直接執行
const out = await build({ configFile: false, logLevel: "silent", plugins: [aiProvidersMetaPlugin],
  build: { write: false, minify: false, target: "es2022", lib: { entry: fileURLToPath(new URL("../src/next/cloud.mts", import.meta.url)), formats: ["es"], fileName: "cloud" } } });
const code = (Array.isArray(out) ? out[0] : out).output.find((o) => o.type === "chunk").code;
const stub = new JSDOM("<!doctype html><body></body>", { url: "https://example.test/" }).window; // 共用模組載入時會讀 window／document
Object.assign(globalThis, { window: stub, document: stub.document, localStorage: stub.localStorage, location: stub.location });
const { openRecord, pageMeasurements } = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));

const PLACE = "RefDes,X,Y,PartType,Layer\nC1,10,20,C0402,TOP\nU1,30,25,QFN16,TOP\n";
const csv = (seed = 0) => {
  const lines = ["Component ID,PAD ID," + [1, 2, 3, 4, 5, 6].map((b) => `Height(%)${b},Volume(%)${b},Area(%)${b},Result${b}`).join(",")];
  [["C1_1", 1], ["C1_1", 2], ["U1_1", 1], ["U1_1", 2]].forEach(([c, p], i) => lines.push([c, p, ...[1, 2, 3, 4, 5, 6].flatMap((b) => [(100 + Math.sin(i * 7 + b * 3 + seed) * 6).toFixed(1), (102 + Math.cos(i * 5 + b * 2 + seed) * 8).toFixed(1), "99.0", "PASS"])].join(",")));
  return lines.join("\n") + "\n";
};
function specBody(lsl, usl) {
  const specs = Object.fromEntries(core.PART_SPEC_METRICS.map((k) => [k, { ...core.DEF_SPECS[k] }]));
  specs.volume = { lsl, usl, tgt: 100 };
  return Buffer.from(core.partSpecEncode(core.stateToPartSpec("PW", { specs, groups: {} }, 120, `${lsl}`)).bytes);
}
const addSpec = (h, lsl, usl) => h.upload({ kind: "spec", part: "PW", name: "s.json", makeDefault: true }, specBody(lsl, usl));
const spiMeta = (place, wo, extra = {}) => ({ kind: "spi", part: "PW", rev: "V1", side: "TOP", placeId: place.id, workOrder: wo, name: "W_TOP.csv", vendor: "lirong", stencil: 120, ...extra });
async function setup() {
  const h = await createCloudHarness();
  return { h, place: await h.upload({ kind: "place", part: "PW", rev: "V1", side: "TOP", unit: "mm", name: "pl.csv" }, PLACE) };
}
const metaOf = (h, id) => JSON.parse(h.db.prepare("SELECT meta FROM records WHERE id = ?").get(id).meta);
const setMeta = (h, id, m) => h.db.prepare("UPDATE records SET meta = ? WHERE id = ?").run(JSON.stringify(m), id);
const recOf = async (h, id) => (await pageMeasurements(h.fetch)).records.find((r) => r.id === id);
const vol = (o) => ({ lsl: o.run.cfg.specs.volume.lsl, usl: o.run.cfg.specs.volume.usl });
const specNote = (o) => o.notes.find((n) => n.startsWith("規格："));

test("上傳時保存當時的預設規格，改預設後重開仍用保存的界限", async () => {
  const { h, place } = await setup();
  try {
    const v1 = await addSpec(h, 85, 115);
    const spi = await h.upload(spiMeta(place, "WO-1"), csv());
    const proof = metaOf(h, spi.id).specProof;
    assert.equal(proof.state, "captured");
    assert.deepEqual([proof.id, proof.ver, proof.sha256], [v1.id, 1, v1.sha256]);
    assert.equal(createHash("sha256").update(core.partSpecCanon(proof.snapshot)).digest("hex"), v1.sha256, "保存內容與規格檔同一指紋");
    await addSpec(h, 60, 140);
    const o = await openRecord(h.fetch, await recOf(h, spi.id));
    assert.deepEqual(vol(o), { lsl: 85, usl: 115 });
    assert.equal(o.run.cfg.partSpec.ver, 1);
    assert.equal(specNote(o), "規格：料號 PW 預設規格 v1（存檔時保存）");
  } finally { h.close(); }
});

test("上傳欄位自帶的 specProof 不採用，一律由伺服器取", async () => {
  const { h, place } = await setup();
  try {
    const v1 = await addSpec(h, 85, 115);
    const fake = { state: "captured", id: "x", ver: 9, snapshot: { part: "PW" } };
    const spi = await h.upload(spiMeta(place, "WO-1", { specProof: fake, meta: { specProof: fake } }), csv());
    assert.equal(metaOf(h, spi.id).specProof.id, v1.id);
  } finally { h.close(); }
});

test("存檔時沒有預設規格：記為 none，重開用目前預設並說明", async () => {
  const { h, place } = await setup();
  try {
    const spi = await h.upload(spiMeta(place, "WO-1"), csv());
    assert.equal(metaOf(h, spi.id).specProof.state, "none");
    await addSpec(h, 60, 140);
    const o = await openRecord(h.fetch, await recOf(h, spi.id));
    assert.deepEqual(vol(o), { lsl: 60, usl: 140 });
    assert.equal(specNote(o), "規格：料號 PW 預設規格 v1（目前版本）；存檔時這個料號沒有預設規格");
  } finally { h.close(); }
});

test("沒有保存規格的既有紀錄：用目前預設並說明，紀錄本身不改寫", async () => {
  const { h, place } = await setup();
  try {
    await addSpec(h, 85, 115);
    const spi = await h.upload(spiMeta(place, "WO-1"), csv());
    const m = metaOf(h, spi.id); delete m.specProof; setMeta(h, spi.id, m);
    await addSpec(h, 60, 140);
    const o = await openRecord(h.fetch, await recOf(h, spi.id));
    assert.deepEqual(vol(o), { lsl: 60, usl: 140 });
    assert.equal(specNote(o), "規格：料號 PW 預設規格 v2（目前版本）；這筆紀錄沒有保存存檔時的規格，無法確認當時的界限");
    assert.deepEqual(metaOf(h, spi.id), m);
  } finally { h.close(); }
});

test("保存的規格被改動：不套用，也不默默換成目前預設", async () => {
  const { h, place } = await setup();
  try {
    await addSpec(h, 85, 115);
    const spi = await h.upload(spiMeta(place, "WO-1"), csv());
    const m = metaOf(h, spi.id); m.specProof.snapshot.specs.volume.lsl = 10; setMeta(h, spi.id, m);
    const o = await openRecord(h.fetch, await recOf(h, spi.id));
    assert.equal(o.run.cfg.specSrc, "none");
    assert.match(specNote(o), /無法驗證/);
  } finally { h.close(); }
});

test("預設規格檔不可驗證時停止上傳，不留下沒有規格的紀錄", async () => {
  const { h, place } = await setup();
  try {
    const v1 = await addSpec(h, 85, 115);
    h.objects.set(`records/${v1.id}`, new Uint8Array([1, 2, 3]));
    const res = await h.post(spiMeta(place, "WO-1"), csv());
    assert.equal(res.status, 409);
    assert.equal((await res.json()).code, "default_spec_unverifiable");
    assert.equal(h.db.prepare("SELECT COUNT(*) AS c FROM records WHERE kind='spi'").get().c, 0);
  } finally { h.close(); }
});

test("清單不帶保存的規格內容，單筆查詢才帶；管理者改欄位後仍保留", async () => {
  const { h, place } = await setup();
  try {
    await addSpec(h, 85, 115);
    const spi = await h.upload(spiMeta(place, "WO-1"), csv());
    for (const u of ["/api/records?view=page&kind=spi", "/api/records?kind=spi", "/api/records?q=WO-1"]) {
      const { records } = await (await h.fetch(u)).json();
      const p = JSON.parse(records.find((r) => r.id === spi.id).meta).specProof;
      assert.equal(p.ver, 1, u);
      assert.equal(p.snapshot, undefined, u);
    }
    const res = await h.fetch("/api/records", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "update_meta", id: spi.id, note: "改備註" }) });
    assert.equal(res.status, 200, await res.clone().text());
    assert.ok(metaOf(h, spi.id).specProof.snapshot);
  } finally { h.close(); }
});

test("載入頁：按鈕改用目前預設規格，再改回存檔時的規格；追溯欄位保留", async () => {
  const { h, place } = await setup();
  await addSpec(h, 85, 115);
  await h.upload(spiMeta(place, "WO-1", { measuredDate: "2026-12-01" }), csv());
  await addSpec(h, 60, 140);
  const dom = new JSDOM(await renderNextHtml({ minify: false }), {
    runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true,
    beforeParse(w) {
      installBrowserCloud(w, h);
      Object.assign(w, { ReadableStream, TextDecoder });
      Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
    },
  });
  const d = dom.window.document;
  const until = async (fn, what) => {
    for (const t0 = Date.now(); ;) { const v = fn(); if (v) return v; if (Date.now() - t0 > 10000) throw new Error("等不到：" + what); await new Promise((r) => setTimeout(r, 20)); }
  };
  try {
    (await until(() => d.querySelector("[data-testid=cloud-open]"), "清單")).click();
    const b = await until(() => d.querySelector("[data-testid=spec-switch]"), "切換規格按鈕");
    assert.equal(b.textContent.trim(), "改用目前預設規格");
    assert.match(d.querySelector(".readout").textContent, /v1（存檔時保存）/);
    b.click();
    await until(() => /規格：料號 PW 預設規格 v2（目前版本）；存檔時是 v1/.test(d.querySelector(".readout").textContent), "改用目前預設");
    assert.equal(d.querySelectorAll("[data-testid=runs] li").length, 1, "同一回合，不另加一個");
    assert.ok([...d.querySelectorAll(".field input")].some((i) => i.value === "WO-1"), "追溯欄位保留");
    const back = d.querySelector("[data-testid=spec-switch]");
    assert.equal(back.textContent.trim(), "改回存檔時的規格 v1");
    back.click();
    await until(() => /v1（存檔時保存）/.test(d.querySelector(".readout").textContent), "改回");
  } finally { dom.window.close(); h.close(); }
});

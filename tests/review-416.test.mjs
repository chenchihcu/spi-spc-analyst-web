// #416 審查（v10.206.0）找到的 7 點：用真的 Worker＋SQLite 測試台與真正的首頁操作畫面，每一點都有一條修正前會失敗的測試。
// 第 7 點（原測試只比對程式文字）：載入更多競態、鋼板輸入、新批次備註、座標清單改用實際操作驗證。全部使用合成資料。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { checkMeta } from "../lib/records-core.mjs";
import { recCheck, recordView } from "../src/ui/records-db.mjs";
import { createPartCatalogCache } from "../src/next/part-catalog-cache.mjs";
import { renderNextHtml } from "./_next-html.mjs";
import { createCloudHarness, installBrowserCloud } from "./_cloud-harness.mjs";
import { settled } from "./_wait.mjs";

const ADMIN = "admin@example.test", ID = "a".repeat(22);
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await new Promise((r) => setTimeout(r, 10)); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
function setVal(w, el, v) {
  Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(el, v);
  el.dispatchEvent(new w.Event("input", { bubbles: true }));
}
const fieldIn = (root, label) => [...root.querySelectorAll(".field")].find((l) => l.querySelector("span").textContent.replace("＊", "") === label).querySelector("input,select");
function insert(h, id, over = {}) {
  const r = { kind: "spi", part: "P1", rev: "A", lot: "L1", side: "TOP", name: id + ".csv", created: 1, meta: "{}", wo: "W1", md: "2026-12-01", lifecycle: "active", src: "server_verified", ...over };
  h.db.prepare(`INSERT INTO records (id,kind,part,rev,lot,side,name,user,created,bytes,gz_bytes,sha256,meta,work_order,measured_date,lifecycle,validation_source,unmatched_refs)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, r.kind, r.part, r.rev, r.lot, r.side, r.name, ADMIN, r.created, 10, 10, id.padEnd(64, "0"), r.meta, r.wo, r.md, r.lifecycle, r.src, "[]");
}
const rowOf = (h, id) => h.db.prepare("SELECT name, work_order AS wo, measured_date AS md, meta, lifecycle FROM records WHERE id=?").get(id);
const audits = (h) => h.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action='update_meta'").get().n;

/** 開首頁並接上測試台；hook(url, options, send) 可攔截或延後個別請求 */
async function page(h, hook) {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    if (h) {
      installBrowserCloud(w, h);
      const send = w.fetch;
      if (hook) w.fetch = (u, o) => hook(String(u), o || {}, () => send(u, o));
    }
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
  } });
  return { dom, w: dom.window, d: dom.window.document };
}
/** 攔住符合條件的請求，直到 open() */
function gate() {
  let open;
  const p = new Promise((r) => { open = r; });
  return { p, open, hits: 0 };
}

/* ---------- 1 meta 逐欄寫入 ---------- */
test("1 兩人同時各清一欄：不得把製令工單和量測日期都清空；被擋的一方回 409、不留稽核", async () => {
  for (const [first, second, left] of [[{ workOrder: "" }, { measuredDate: "" }, "md"], [{ measuredDate: "" }, { workOrder: "" }, "wo"]]) {
    const h = await createCloudHarness();
    try {
      insert(h, ID);
      const rs = await Promise.all([h.repo.updateRecordMeta(ID, first, "a@x", true), h.repo.updateRecordMeta(ID, second, "b@x", true)]);
      assert.equal(rs[0].success, true);
      assert.equal(rs[1].status, 409);
      assert.match(rs[1].error, /至少填一項.*重新整理/);
      const row = rowOf(h, ID);
      assert.ok(row[left], "留下一欄");
      assert.equal(audits(h), 1, "沒寫入的一方不留稽核");
      assert.equal(JSON.parse(row.meta).modifiedBy, "a@x");
    } finally { h.close(); }
  }
});

test("1 一般修改照舊：換值、單清一欄、只改備註、歷史紀錄與座標檔不受限制；刪除後回 404", async () => {
  const h = await createCloudHarness();
  try {
    insert(h, ID);
    assert.equal((await h.repo.updateRecordMeta(ID, { workOrder: "", measuredDate: "2026-12-09" }, "a@x", true)).success, true);
    assert.deepEqual({ ...rowOf(h, ID), meta: 0 }, { name: ID + ".csv", wo: "", md: "2026-12-09", meta: 0, lifecycle: "active" });
    assert.equal((await h.repo.updateRecordMeta(ID, { workOrder: "W9", measuredDate: "" }, "a@x", true)).success, true);
    assert.equal((await h.repo.updateRecordMeta(ID, { workOrder: "" }, "a@x", true)).status, 422, "非同時的情況仍由原檢查擋下");
    assert.equal((await h.repo.updateRecordMeta(ID, { note: "n" }, "a@x", true)).success, true);
    const legacy = "b".repeat(22), place = "c".repeat(22);
    insert(h, legacy, { src: "legacy", lifecycle: "legacy" });
    insert(h, place, { kind: "place", wo: "", md: "" });
    assert.equal((await h.repo.updateRecordMeta(legacy, { workOrder: "", measuredDate: "" }, "a@x", true)).success, true);
    assert.equal((await h.repo.updateRecordMeta(place, { name: "p.csv" }, "a@x", true)).success, true);
    assert.equal(audits(h), 5);
    // 讀取後、寫入前被別人刪除
    const prepare = h.repo.db.prepare;
    h.repo.db.prepare = (sql) => { if (/^UPDATE records SET/.test(sql)) h.db.prepare("DELETE FROM records WHERE id=?").run(ID); return prepare(sql); };
    assert.equal((await h.repo.updateRecordMeta(ID, { measuredDate: "2026-12-10" }, "a@x", true)).status, 404);
    assert.equal(audits(h), 5);
  } finally { h.close(); }
});

test("1 meta 不是物件（null、純文字、陣列、損毀）時備註仍要真的存進去", async () => {
  for (const meta of ["null", '"x"', "[]", "{bad", ""]) {
    const h = await createCloudHarness();
    try {
      insert(h, ID, { meta });
      assert.equal((await h.repo.updateRecordMeta(ID, { note: "備註" }, "a@x", true)).success, true);
      assert.equal(JSON.parse(rowOf(h, ID).meta).note, "備註", meta);
    } finally { h.close(); }
  }
});

/* ---------- 2 鋼板輸入 ---------- */
test("2 鋼板輸入被拒絕：欄位還原成計算用的值、錯誤留在欄位旁；改別的欄位不會留下假數字", async () => {
  const { dom, w, d } = await page(null);
  try {
    (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
    (await until(() => d.querySelector("[data-testid=open-stencil]"), "鋼板設定")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-stencil-modal]"), "鋼板設定抽屜");
    modal.querySelector("[data-testid=zone-add]").click();
    const g = modal.querySelector("[data-testid=aperture-table] tbody th").textContent;
    const input = (label) => modal.querySelector(`input[aria-label="${label}"]`);
    const commit = async (label, v) => { const el = input(label); setVal(w, el, v); el.dispatchEvent(new w.FocusEvent("focusout", { bubbles: true })); await settled(w); };
    const alerts = () => [...modal.querySelectorAll("table [role=alert]")].map((e) => e.textContent).join("｜");
    const thk = (await until(() => input("區域 2 厚度"), "新增的區域")).value;

    await commit("區域 2 厚度", "9999");
    assert.equal(input("區域 2 厚度").value, thk, "欄位回到計算用的厚度");
    assert.match(alerts(), new RegExp(`30–300.*已還原為 ${thk}`));
    assert.doesNotMatch(modal.textContent, /區域 2 已更新/);
    await commit("區域 2 厚度", "");
    assert.equal(input("區域 2 厚度").value, thk, "清空也不接受");
    await commit(`${g} 線性縮減 %`, "200");
    assert.equal(input(`${g} 線性縮減 %`).value, "");
    assert.match(alerts(), /已還原為 未填/);

    await commit(`${g} 線性縮減 %`, "10");
    assert.equal(input(`${g} 線性縮減 %`).value, "10");
    assert.match(modal.textContent, new RegExp("開孔設定已更新"));
    assert.equal(input("區域 2 厚度").value, thk, "別的欄位成功後，被拒絕的數字也不會留著");
    // 重新輸入原值：錯誤要消失
    setVal(w, input("區域 2 厚度"), "88");
    setVal(w, input("區域 2 厚度"), thk);
    await settled(w);
    assert.equal(alerts(), "");
    await commit("區域 2 厚度", "90");
    assert.equal(input("區域 2 厚度").value, "90");
    assert.match(modal.textContent, /區域 2 已更新/);
  } finally { dom.window.close(); }
});

/* ---------- 3 新批次備註 ---------- */
test("3 新批次已標記但備註失敗：清單更新、說明保留在編輯框，按儲存可重試", async () => {
  const h = await createCloudHarness();
  insert(h, ID, { lifecycle: "pending_review", meta: JSON.stringify({ note: "原備註" }) });
  let fail = true;
  const { dom, w, d } = await page(h, (u, o, send) => (fail && o.method === "PATCH" && /update_meta/.test(String(o.body)) ? Promise.resolve(Response.json({ error: "暫時無法寫入" }, { status: 503 })) : send()));
  try {
    (await until(() => btn(d, "記錄庫"), "記錄庫")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-records-modal]"), "抽屜");
    (await until(() => btn(modal, "新一批"), "待判定紀錄")).click();
    const dlg = () => modal.querySelector("[data-testid=rec-dialog]");
    await until(dlg, "新批次表單");
    setVal(w, fieldIn(dlg(), "新批次說明（選填，會併入備註）"), "換線後重測");
    btn(dlg(), "確定標記為新批次").click();
    await until(() => /已標記為新批次，但備註說明儲存失敗：暫時無法寫入/.test(modal.textContent), "失敗揭露");
    await until(() => modal.querySelector("[data-testid=rec-list]") && !btn(modal, "新一批"), "清單已更新，不再顯示待判定按鈕");
    assert.match(modal.querySelector("[data-testid=rec-list]").textContent, /有效/);
    assert.equal(rowOf(h, ID).lifecycle, "active");
    assert.equal(fieldIn(await until(dlg, "編輯框"), "備註").value, "原備註｜新批次說明：換線後重測", "說明不必重打");
    btn(dlg(), "儲存").click();
    await until(() => /(^|[^但])備註說明儲存失敗：暫時無法寫入/.test(modal.textContent) && dlg(), "重試又失敗");
    assert.equal(fieldIn(dlg(), "備註").value, "原備註｜新批次說明：換線後重測", "再失敗說明仍保留");
    await until(() => modal.querySelector("[data-testid=rec-list]") && !btn(dlg(), "儲存").disabled, "清單讀完");
    fail = false;
    btn(dlg(), "儲存").click();
    await until(() => /已儲存修改/.test(modal.textContent), "重試成功");
    assert.equal(JSON.parse(rowOf(h, ID).meta).note, "原備註｜新批次說明：換線後重測");
  } finally { dom.window.close(); h.close(); }
});

/* ---------- 4 座標清單 ---------- */
test("4 上傳視窗：座標清單讀取中不說找不到；讀完才區分有、沒有與讀取失敗", async () => {
  const h = await createCloudHarness();
  const place2 = { id: "p".repeat(22), kind: "place", part: "P2", rev: "A", side: "TOP", lifecycle: "active", isDefault: true };
  let hold = null, fail = false;
  const { dom, w, d } = await page(h, async (u, o, send) => {
    if (!u.includes("places_for=")) return send();
    if (hold) { hold.hits++; await hold.p; }
    return fail ? Response.json({ error: "暫時無法讀取" }, { status: 503 }) : Response.json({ placements: u.includes("places_for=P2") ? [place2] : [] });
  });
  try {
    (await until(() => btn(d, "上傳至雲端"), "上傳按鈕")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-upload-modal]"), "上傳視窗");
    const part = fieldIn(modal, "產品料號"), place = () => fieldIn(modal, "受控座標檔").textContent;
    assert.match(place(), /請先填寫產品料號/);
    for (const [name, broken, want] of [["P1", false, /找不到有效座標檔/], ["P2", false, /^P2 A TOP/], ["P3", true, /座標檔清單讀取失敗/]]) {
      hold = gate(); fail = broken;
      setVal(w, part, name);
      await until(() => hold.hits, "查詢已送出");
      await settled(w);
      assert.match(place(), /座標檔清單讀取中/, name);
      assert.doesNotMatch(modal.textContent, /找不到有效座標檔|尚未登錄此料號/, name + " 讀取中不得誤報");
      hold.open();
      await until(() => want.test(place()), name + " 的結果");
      assert.equal(/尚未登錄此料號/.test(modal.textContent), name === "P1");
    }
    setVal(w, part, "");
    await until(() => /請先填寫產品料號/.test(place()), "清空料號");
  } finally { dom.window.close(); h.close(); }
});

/* ---------- 5 qualitySnapshot ---------- */
test("5 qualitySnapshot 為 null 視為沒有快照，前後端都接受；壞值照樣拒絕", () => {
  const base = { kind: "spi", part: "P1", lot: "L1", rev: "A", side: "TOP", workOrder: "W1", placeId: ID };
  const view = recordView({ id: "x", ...base, meta: {} });
  assert.equal(view.qualitySnapshot, null);
  for (const r of [checkMeta(view, { controlled: true }), recCheck(view)]) {
    assert.equal(r.error, undefined);
    assert.ok(!("qualitySnapshot" in r.meta), "不寫入空快照");
  }
  for (const bad of [0, "", false, {}, [], { yieldPct: 99, defects: 1, cpkMean: null, topDefect: "" }]) {
    assert.match(checkMeta({ ...base, qualitySnapshot: bad }).error, /品質快照/, JSON.stringify(bad));
    assert.match(recCheck({ ...base, qualitySnapshot: bad }).error, /品質快照/, JSON.stringify(bad));
  }
});

/* ---------- 6 料號快取 ---------- */
test("6 料號清單重查失敗時保留上一份，不用空清單蓋掉；之後會再查", async () => {
  let mode = "ok", calls = 0;
  const c = createPartCatalogCache(async () => { calls++; if (mode === "fail") throw new Error("x"); return mode === "empty" ? [] : [{ part: "P" + calls }]; });
  assert.deepEqual(await c.get(), [{ part: "P1" }]);
  mode = "fail"; c.refresh();
  assert.deepEqual(await c.get(), [{ part: "P1" }], "失敗保留舊清單");
  mode = "ok";
  assert.deepEqual(await c.get(), [{ part: "P3" }], "失敗不快取，下次重查");
  mode = "empty"; c.refresh();
  assert.deepEqual(await c.get(), [], "真的沒有料號時照實回空清單");
  mode = "fail"; c.refresh();
  assert.deepEqual(await c.get(), [], "上一份就是空的");
});

/* ---------- 7 載入更多競態 ---------- */
for (const [where, open, root] of [
  ["記錄庫", (d) => btn(d, "記錄庫"), "[aria-labelledby=h-records-modal]"],
  ["雲端紀錄區", null, "[data-testid=cloud-panel]"],
]) test(`7 ${where}：載入更多還沒回來就換搜尋條件，舊回應不得混進新清單，之後仍可載入更多`, async () => {
  const h = await createCloudHarness();
  for (let i = 1; i <= 120; i++) insert(h, String(i).padStart(22, "x"), { created: i, wo: i <= 60 ? `OLD-${i}` : `NEW-${i}` });
  let hold = null;
  const { dom, w, d } = await page(h, async (u, o, send) => {
    if (!u.includes("cursor=") || !hold) return send();
    const g = hold, r = await send();
    g.hits++;
    await g.p;
    return r;
  });
  try {
    if (open) (await until(() => open(d), where)).click();
    const box = await until(() => d.querySelector(root), where), lis = () => [...box.querySelectorAll(".recs li")];
    const more = () => btn(box, "載入更多");
    await until(() => lis().length === 50 && more(), "第一頁");
    hold = gate();
    more().click();
    await until(() => hold.hits, "舊的載入更多已送出");
    setVal(w, box.querySelector("input[type=search]"), "OLD-");
    await until(() => lis().length === 50 && lis().every((li) => /OLD-/.test(li.textContent)), "新條件的第一頁");
    hold.open(); hold = null;
    await until(more, "可以再載入");
    await settled(w);
    assert.equal(lis().length, 50, "舊回應丟棄");
    assert.ok(lis().every((li) => /OLD-/.test(li.textContent)), "沒有混入舊條件的紀錄");
    more().click();
    await until(() => lis().length === 60, "新條件的游標沒有被舊回應蓋掉");
    assert.ok(lis().every((li) => /OLD-/.test(li.textContent)));
  } finally { dom.window.close(); h.close(); }
});

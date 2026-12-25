// 新版面「記錄庫」與「料號規格設定」：用真的 Worker＋D1 測試台（_cloud-harness），確認與現行版同一個 RecDB 的操作都能在新版面完成：
// 列出各類紀錄、待判定紀錄「修正既有」、重新命名、登錄座標檔、登錄板面圖檔、稽核紀錄、批次刪除；不必回舊版畫面。
import { settled } from "./_wait.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import { createCloudHarness, installBrowserCloud, VIEWER } from "./_cloud-harness.mjs";
import * as core from "../src/core/core.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
function setVal(w, el, v) {
  const proto = el.tagName === "SELECT" ? w.HTMLSelectElement.prototype : w.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
  el.dispatchEvent(new w.Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
}
const fieldIn = (root, label) => [...root.querySelectorAll(".field")].find((l) => l.querySelector("span").textContent.replace("＊", "") === label).querySelector("input,select");
function pickFile(w, input, name, text) {
  const u8 = new TextEncoder().encode(text);
  Object.defineProperty(input, "files", { configurable: true, value: [{ name, size: u8.length, arrayBuffer: async () => u8.buffer.slice(0) }] });
  input.dispatchEvent(new w.Event("change", { bubbles: true }));
}

function wideCsv(bump = 0) {
  const nb = 4, pads = [["C1_1", "1"], ["C1_1", "2"], ["U1_1", "1"], ["U1_1", "2"]];
  const head = ["Component ID", "PAD ID"];
  for (let b = 1; b <= nb; b++) head.push(`Height(%)${b}`, `Volume(%)${b}`, `Area(%)${b}`, `Result${b}`);
  const lines = [head.join(",")];
  pads.forEach(([c, p], i) => { const cells = [c, p]; for (let b = 1; b <= nb; b++) cells.push((100 + i + b + bump).toFixed(1), (101 + i).toFixed(1), "99.0", "PASS"); lines.push(cells.join(",")); });
  return lines.join("\n") + "\n";
}
const PLACE = "RefDes,X,Y,PartType,Layer\nC1,10,20,C0402,TOP\nU1,30,25,QFN16,TOP\n";
const GERBER = "G04 synthetic*\n%FSLAX46Y46*%\n%MOMM*%\n%ADD10R,0.5X0.3*%\nD10*\nX10000000Y20000000D03*\nX30000000Y25000000D03*\nM02*\n";

async function listAll(h) {
  const out = [];
  for (const kind of ["spi", "place", "layout"]) out.push(...(await (await h.fetch(`/api/records?kind=${kind}&limit=100`)).json()).records);
  return out;
}

test("記錄庫：修正既有、重新命名、登錄座標檔與板面圖檔、稽核、批次刪除", async () => {
  const h = await createCloudHarness();
  const place = await h.upload({ kind: "place", part: "PR", rev: "V1", side: "TOP", unit: "mm", name: "pl.csv" }, PLACE);
  const base = { kind: "spi", part: "PR", rev: "V1", side: "TOP", placeId: place.id, workOrder: "WO-1", lot: "L-1", measuredDate: "2026-12-01", vendor: "lirong", stencil: 120 };
  const first = await h.upload({ ...base, name: "A.csv" }, wideCsv());
  const second = await h.upload({ ...base, name: "B.csv" }, wideCsv(3));
  assert.equal(second.lifecycle, "pending_review", "同工單的第二份等待判定");

  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    installBrowserCloud(w, h);
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
    w.confirm = () => true;
  } });
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "記錄庫"), "頁首記錄庫")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-records-modal]"), "記錄庫抽屜");
    const list = () => modal.querySelector("[data-testid=rec-list]");
    await until(() => list() && list().querySelectorAll("li").length === 2, "量測紀錄 2 筆");
    assert.match(btn(modal, "量測紀錄").textContent, /2/);
    assert.match(btn(modal, "座標檔").textContent, /1/);

    // 待判定紀錄：修正既有 → 取代第一份
    const pendingLi = [...list().querySelectorAll("li")].find((li) => /待判定/.test(li.textContent));
    btn(pendingLi, "修正既有").click();
    const dlg = await until(() => modal.querySelector("[data-testid=rec-dialog]"), "判定對話框");
    dlg.querySelector("input[type=radio]").click();
    btn(dlg, "確認取代並修正").click();
    await until(() => /已修正並取代舊檔/.test(modal.textContent), "修正完成");
    let all = await listAll(h);
    assert.equal(all.find((r) => r.id === second.id).lifecycle, "active");
    assert.equal(all.find((r) => r.id === first.id).lifecycle, "superseded");

    // 座標檔：重新命名、登錄新座標檔
    btn(modal, "座標檔").click();
    await until(() => list() && list().querySelectorAll("li").length === 1, "座標檔 1 筆");
    btn(list().querySelector("li"), "編輯").click();
    const rn = await until(() => modal.querySelector("[data-testid=rec-dialog]"), "編輯對話框");
    assert.equal([...rn.querySelectorAll(".field span")].map((x) => x.textContent).join("|"), "顯示檔名|備註", "座標檔只可改檔名與備註");
    setVal(w, fieldIn(rn, "顯示檔名"), "受控座標_PR.csv");
    btn(rn, "儲存").click();
    await until(() => /已儲存修改/.test(modal.textContent), "改名完成");
    all = await listAll(h);
    assert.equal(all.find((r) => r.id === place.id).name, "受控座標_PR.csv");

    const reg = await until(() => modal.querySelector("form[aria-label=登錄座標檔]"), "登錄座標檔表單");
    pickFile(w, reg.querySelector("input[type=file]"), "new.csv", PLACE.replace("10,20", "11,21"));
    setVal(w, fieldIn(reg, "產品料號"), "PR");
    setVal(w, fieldIn(reg, "版次"), "V2");
    setVal(w, fieldIn(reg, "面別"), "TOP");
    setVal(w, fieldIn(reg, "座標單位"), "mm");
    await settled(w);
    btn(reg, "存入資料庫").click();
    await until(() => /已存入座標檔 PR V2/.test(modal.textContent), "座標檔存入");
    all = await listAll(h);
    assert.ok(all.some((r) => r.kind === "place" && r.rev === "V2"), "伺服器有新座標檔");

    // 板面圖檔：錫膏層（依副檔名預選）
    btn(modal, "板面圖檔").click();
    const lay = await until(() => modal.querySelector("form[aria-label=登錄板面圖檔]"), "登錄板面圖檔表單");
    pickFile(w, lay.querySelector("input[type=file]"), "PR_V1.gtp", GERBER);
    await until(() => lay.querySelector("select[aria-label='PR_V1.gtp 圖層']"), "解析完成");
    assert.ok(lay.querySelector("select[aria-label='PR_V1.gtp 圖層']").value, "依檔案預選圖層");
    setVal(w, fieldIn(lay, "產品料號"), "PR");
    setVal(w, fieldIn(lay, "版次"), "V1");
    setVal(w, fieldIn(lay, "面別"), "TOP");
    await settled(w);
    btn(lay, "存入資料庫").click();
    await until(() => /已存入 1 份板面圖檔/.test(modal.textContent), "板面圖檔存入");
    all = await listAll(h);
    assert.ok(all.some((r) => r.kind === "layout" && r.part === "PR"), "伺服器有板面圖檔");

    // 稽核紀錄
    btn(modal, "稽核紀錄").click();
    const audit = await until(() => { const a = modal.querySelector("[data-testid=audit] tbody"); return a && a.querySelectorAll("tr").length >= 5 && a; }, "稽核紀錄");
    assert.match(audit.textContent, /修改|修正取代|新增/);

    // 批次刪除被取代的第一份量測紀錄
    btn(modal, "量測紀錄").click();
    await until(() => list() && list().querySelectorAll("li").length === 2, "量測紀錄 2 筆");
    const oldLi = [...list().querySelectorAll("li")].find((li) => /已修正/.test(li.textContent));
    oldLi.querySelector("input[type=checkbox]").click();
    btn(modal, "刪除選取").click();
    await until(() => /已處理刪除 1 筆/.test(modal.textContent), "刪除完成");
    all = await listAll(h);
    assert.ok(!all.some((r) => r.id === first.id), "伺服器已刪除");

    // 已刪除：列出剛刪的那一筆，按「救回」後回到清單
    btn(modal, "已刪除").click();
    const trash = await until(() => modal.querySelector("[data-testid=trash-list]"), "已刪除清單");
    assert.equal(trash.querySelectorAll("li").length, 1);
    assert.match(trash.textContent, /A\.csv/);
    btn(trash, "救回").click();
    await until(() => /已救回 A\.csv/.test(modal.textContent) && /沒有可以救回的紀錄/.test(modal.textContent), "救回完成");
    all = await listAll(h);
    assert.equal(all.find((r) => r.id === first.id).lifecycle, "superseded", "救回後保留原本的狀態");
    btn(modal, "量測紀錄").click();
    await until(() => list() && list().querySelectorAll("li").length === 2, "救回後回到 2 筆");
    [...list().querySelectorAll("li")].find((li) => /已修正/.test(li.textContent)).querySelector("input[type=checkbox]").click();
    btn(modal, "刪除選取").click();
    await until(() => /已處理刪除 1 筆/.test(modal.textContent) && list() && list().querySelectorAll("li").length === 1, "再次刪除");

    // 座標檔：沒有失效的「設為預設」；刪除仍被量測使用的座標檔，先列出引用、取消不刪、按「仍要刪除」才刪
    btn(modal, "座標檔").click();
    await until(() => list() && list().querySelectorAll("li").length === 2, "座標檔 2 筆");
    assert.ok(!btn(modal, "設為預設"), "受控座標不能設為預設，按鈕不顯示");
    const usedLi = () => [...list().querySelectorAll("li")].find((li) => /PR V1/.test(li.textContent));
    const freeLi = () => [...list().querySelectorAll("li")].find((li) => /PR V2/.test(li.textContent));
    usedLi().querySelector("input[type=checkbox]").click();
    btn(modal, "刪除選取").click();
    const warn = await until(() => modal.querySelector("[data-testid=place-refs-warn]"), "引用提醒");
    assert.match(warn.textContent, /PR V1 TOP：1 筆量測/);
    assert.match(warn.textContent, /工單 WO-1/);
    btn(warn, "取消").click();
    await until(() => !modal.querySelector("[data-testid=place-refs-warn]"), "取消後提醒關閉");
    assert.ok((await listAll(h)).some((r) => r.id === place.id), "取消不刪除");
    btn(modal, "刪除選取").click();
    btn(await until(() => modal.querySelector("[data-testid=place-refs-warn]"), "再次提醒"), "仍要刪除").click();
    await until(() => /已處理刪除 1 筆/.test(modal.textContent) && list() && list().querySelectorAll("li").length === 1, "座標檔刪除");
    all = await listAll(h);
    assert.ok(!all.some((r) => r.id === place.id), "伺服器已刪除座標檔");
    assert.equal(all.find((r) => r.id === second.id).place_id, place.id, "量測的 place_id 保留");

    // 沒有引用的座標檔：一次確認即刪除，不出現引用提醒
    freeLi().querySelector("input[type=checkbox]").click();
    btn(modal, "刪除選取").click();
    await until(() => list() && list().querySelectorAll("li").length === 0 || /沒有符合的紀錄/.test(modal.textContent), "無引用座標檔刪除");
    assert.ok(!modal.querySelector("[data-testid=place-refs-warn]"), "無引用不提醒");
  } finally {
    dom.window.close();
    h.close();
  }
});

function specBody(part, groups) {
  const specs = {};
  for (const k of core.PART_SPEC_METRICS) specs[k] = { ...core.DEF_SPECS[k] };
  const enc = core.partSpecEncode(core.stateToPartSpec(part, { specs, groups }, 150, "第一版"));
  assert.ok(!enc.error, enc.error);
  return Buffer.from(enc.bytes);
}

async function openPage(h) {
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    installBrowserCloud(w, h);
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
    w.confirm = () => true;
  } });
  return dom;
}

test("料號規格：以預設版為底稿，群組覆寫帶入、可新增與移除，存新版保留 basedOn", async () => {
  const h = await createCloudHarness();
  const v1 = await h.upload({ kind: "spec", part: "PG", name: "規格_PG.json", makeDefault: true }, specBody("PG", { QFN16: { volume: { lsl: 80, tgt: 100, usl: 120 } } }));
  const dom = await openPage(h);
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "料號規格設定"), "料號規格設定按鈕")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-spec-modal]"), "規格抽屜");
    setVal(w, fieldIn(modal, "產品料號"), "PG");
    const grp = await until(() => modal.querySelector("[aria-label='QFN16 體積 % LSL']"), "帶入群組覆寫");
    assert.equal(grp.value, "80");
    assert.equal(fieldIn(modal, "參考鋼板厚度（µm）").value, "150", "帶入鋼板參考厚度");
    assert.match(modal.textContent, /以 v1 為底稿/);

    // 改既有覆寫、加一個新的、再移除既有的面積（新增後移除）
    setVal(w, grp, "82");
    setVal(w, modal.querySelector("[aria-label=覆寫的元件群組]"), "C0402");
    setVal(w, modal.querySelector("[aria-label=覆寫的量測項目]"), "area");
    btn(modal, "加入覆寫").click();
    await until(() => modal.querySelector("[aria-label='C0402 面積 % LSL']"), "新覆寫");
    setVal(w, modal.querySelector("[aria-label='C0402 面積 % USL']"), "140");
    setVal(w, modal.querySelector("[aria-label=覆寫的量測項目]"), "offx");
    btn(modal, "加入覆寫").click();
    (await until(() => modal.querySelector("[aria-label='移除 C0402 X 偏移 µm 覆寫']"), "第二個覆寫")).click();
    await until(() => !modal.querySelector("[aria-label='C0402 X 偏移 µm LSL']"), "已移除");
    setVal(w, fieldIn(modal, "版本備註"), "第二版");
    await settled(w);
    btn(modal, "儲存並設為預設").click();
    await until(() => /已建立規格 v2/.test(modal.textContent), "存成 v2");

    const list = (await (await h.fetch("/api/records?specs_for=PG")).json()).specs;
    const v2 = list.find((r) => r.ver === 2);
    assert.ok(v2 && v2.isDefault, "v2 為預設");
    assert.equal(v2.basedOn, v1.id, "記下底稿版本");
    const gz = new Uint8Array(await (await h.fetch("/api/records?id=" + v2.id)).arrayBuffer());
    const raw = new Uint8Array(await new Response(new Response(gz).body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    const body = core.partSpecBodyCheck(raw, { part: "PG" });
    assert.ok(!body.error, body.error);
    assert.deepEqual(body.spec.groups, { QFN16: { volume: { lsl: 82, tgt: 100, usl: 120 } }, C0402: { area: { ...core.DEF_SPECS.area, usl: 140 } } });
    assert.equal(body.spec.stencilRef, 150);
    assert.equal(body.spec.note, "第二版");
  } finally {
    dom.window.close();
    h.close();
  }
});

test("健檢 M1：一般使用者在料號規格設定看不到「設為預設」，存新版本後預設不變", async () => {
  const h = await createCloudHarness();
  const v1 = await h.upload({ kind: "spec", part: "PG", name: "規格_PG.json", makeDefault: true }, specBody("PG", {}));
  await h.upload({ kind: "spec", part: "PG", name: "規格_PG.json", makeDefault: false }, specBody("PG", { QFN16: { volume: { lsl: 80, tgt: 100, usl: 120 } } }));
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    installBrowserCloud(w, h);
    w.fetch = (input, options) => h.fetch(input, options, true);
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
    w.confirm = () => true;
  } });
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "料號規格設定"), "料號規格設定按鈕")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-spec-modal]"), "規格抽屜");
    setVal(w, fieldIn(modal, "產品料號"), "PG");
    await until(() => /v2/.test(modal.textContent) && btn(modal, "儲存新版本"), "版本清單與一般使用者的儲存按鈕");
    assert.ok(!btn(modal, "設為預設"), "一般使用者看不到「設為預設」");
    assert.ok(!btn(modal, "儲存並設為預設"));
    assert.match(modal.textContent, /預設版本由管理者指定/);
    setVal(w, fieldIn(modal, "版本備註"), "一般使用者的版本");
    await settled(w);
    btn(modal, "儲存新版本").click();
    await until(() => /已建立規格 v3；預設版本由管理者指定/.test(modal.textContent), "存成 v3");
    const list = (await (await h.fetch("/api/records?specs_for=PG")).json()).specs;
    assert.deepEqual(list.filter((r) => r.isDefault).map((r) => r.id), [v1.id], "預設仍是 v1");
  } finally {
    dom.window.close();
    h.close();
  }
});

// 2026-12-22 使用者：「記錄庫有帳號權限的設定頁面，帳號權限應屬於『設定』」→ 帳號權限移到「系統與 AI 設定」，記錄庫不再有這個分頁
test("設定：管理者在「帳號權限」授予與撤銷管理者；記錄庫不再有帳號權限分頁", async () => {
  const h = await createCloudHarness();
  const dom = await openPage(h);
  const w = dom.window, d = w.document;
  const roleOf = async (u) => (await (await h.fetch("/api/admin/users")).json()).users.find((x) => x.user === u).isAdmin;
  try {
    (await until(() => btn(d, "記錄庫"), "頁首記錄庫")).click();
    const rec = await until(() => d.querySelector("[aria-labelledby=h-records-modal]"), "記錄庫抽屜");
    // 這個測試台沒有任何紀錄，清單不會出現；分頁標上筆數代表記錄庫已讀完
    await until(() => /量測紀錄\s*\d/.test(btn(rec, "量測紀錄").textContent), "記錄庫讀取完成");
    assert.equal(btn(rec, "帳號權限"), undefined, "記錄庫不再有帳號權限分頁");
    assert.equal(rec.querySelector("[data-testid=admin-users]"), null);
    btn(rec, "關閉").click();

    (await until(() => [...d.querySelectorAll("nav.site button")].find((b) => b.textContent.trim() === "設定"), "頁首設定")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-settings-modal]"), "設定抽屜");
    const pane = await until(() => { const p = modal.querySelector("[data-testid=admin-users]"); return p && p.querySelector("tbody tr") && p; }, "設定裡的帳號清單");
    assert.match(pane.querySelector("h3").textContent, /帳號權限/);
    const row = () => [...pane.querySelectorAll("tbody tr")].find((tr) => tr.textContent.includes(VIEWER));
    assert.match(row().textContent, /一般使用者/);
    btn(row(), "授予管理者").click();
    await until(() => /管理者撤銷管理者/.test(row().textContent.replace(/\s/g, "")), "已授予");
    assert.equal(await roleOf(VIEWER), true);
    btn(row(), "撤銷管理者").click();
    await until(() => /一般使用者/.test(row().textContent), "已撤銷");
    assert.equal(await roleOf(VIEWER), false);
  } finally {
    dom.window.close();
    h.close();
  }
});

test("設定：一般使用者看不到帳號權限區", async () => {
  const h = await createCloudHarness();
  const html = await renderNextHtml({ minify: false });
  let asked = 0;
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    installBrowserCloud(w, h);
    w.fetch = (input, options) => { if (String(input).includes("/api/admin/users")) asked++; return h.fetch(input, options, true); };
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
    w.confirm = () => true;
  } });
  const w = dom.window, d = w.document;
  try {
    (await until(() => [...d.querySelectorAll("nav.site button")].find((b) => b.textContent.trim() === "設定"), "頁首設定")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-settings-modal]"), "設定抽屜");
    await until(() => asked > 0, "向伺服器確認角色");
    await settled(d.defaultView);
    assert.equal(modal.querySelector("[data-testid=admin-users]"), null, "非管理者不顯示帳號權限");
    assert.doesNotMatch(modal.textContent, /帳號權限/);
  } finally {
    dom.window.close();
    h.close();
  }
});

test("記錄庫：伺服器分頁（每頁 50 筆、載入更多）、伺服器搜尋與分頁筆數", async () => {
  const h = await createCloudHarness();
  const place = await h.upload({ kind: "place", part: "PG", rev: "V1", side: "TOP", unit: "mm", name: "pl.csv" }, PLACE);
  for (let i = 1; i <= 52; i++) await h.upload({ kind: "spi", part: "PG", rev: "V1", side: "TOP", placeId: place.id, workOrder: `WO-${String(i).padStart(2, "0")}`, lot: "LG", measuredDate: "2026-12-02", stencil: 120, name: `G${i}.csv` }, wideCsv(i));
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    installBrowserCloud(w, h);
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
  } });
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "記錄庫"), "頁首記錄庫")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-records-modal]"), "記錄庫抽屜");
    const lis = () => (modal.querySelector("[data-testid=rec-list]") || { querySelectorAll: () => [] }).querySelectorAll("li");
    await until(() => lis().length === 50, "第一頁 50 筆");
    await until(() => /量測紀錄 52/.test(btn(modal, "量測紀錄").textContent), "分頁筆數 52");
    assert.match(btn(modal, "座標檔").textContent, /1/);
    assert.match(modal.querySelector("[data-testid=rec-count]").textContent, /共 52 筆，已顯示最新 50 筆/);
    modal.querySelector("[data-testid=rec-more]").click();
    await until(() => lis().length === 52, "載入更多後 52 筆");
    assert.ok(!modal.querySelector("[data-testid=rec-more]"), "沒有更多時不顯示載入更多");
    setVal(w, modal.querySelector("input[type=search]"), "wo-07");
    await until(() => lis().length === 1, "伺服器搜尋到 1 筆");
    assert.match(lis()[0].textContent, /工單 WO-07/);
    assert.match(modal.querySelector("[data-testid=rec-count]").textContent, /符合 1 筆/);
  } finally {
    dom.window.close();
    h.close();
  }
});

test("記錄庫：欄位編輯、量測與座標檔對應、伺服器排序、料號近似提示", async () => {
  const h = await createCloudHarness();
  const v1 = await h.upload({ kind: "place", part: "PR", rev: "V1", side: "TOP", unit: "mm", name: "v1.csv" }, PLACE);
  const v2 = await h.upload({ kind: "place", part: "PR", rev: "V2", side: "TOP", unit: "mm", name: "v2.csv" }, PLACE.replace("10,20", "12,22"));
  const base = { kind: "spi", part: "PR", rev: "V1", side: "TOP", placeId: v1.id, lot: "L-1", vendor: "lirong", stencil: 120 };
  const a = await h.upload({ ...base, workOrder: "WO-A", measuredDate: "2026-12-05", name: "A.csv" }, wideCsv());
  await h.upload({ ...base, workOrder: "WO-B", measuredDate: "2026-12-01", name: "B.csv" }, wideCsv(5));
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    installBrowserCloud(w, h);
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
    w.confirm = () => true;
  } });
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "記錄庫"), "頁首記錄庫")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-records-modal]"), "記錄庫抽屜");
    const lis = () => [...((modal.querySelector("[data-testid=rec-list]") || { querySelectorAll: () => [] }).querySelectorAll("li"))];
    await until(() => lis().length === 2, "量測 2 筆");
    assert.ok(lis().every((li) => /座標檔 PR V1 TOP/.test(li.querySelector("[data-testid=rec-place]").textContent)), "量測列標出所用座標檔");
    assert.match(lis()[0].textContent, /工單 WO-B/, "預設依上傳時間新到舊");

    // 伺服器排序：量測日期新到舊
    setVal(w, modal.querySelector("select[aria-label=排序]"), "measured");
    await until(() => lis().length === 2 && /工單 WO-A/.test(lis()[0].textContent), "依量測日期排序");

    // 編輯量測欄位：工單、量測日期、批號、備註；兩項都清空時擋下
    btn(lis().find((li) => /WO-A/.test(li.textContent)), "編輯").click();
    let dlg = await until(() => modal.querySelector("[data-testid=rec-dialog]"), "編輯對話框");
    setVal(w, fieldIn(dlg, "製令工單"), "");
    setVal(w, fieldIn(dlg, "量測日期"), "");
    btn(dlg, "儲存").click();
    await until(() => /製令工單與量測日期至少填一項/.test(dlg.textContent), "至少一項");
    setVal(w, fieldIn(dlg, "製令工單"), "WO-A2");
    setVal(w, fieldIn(dlg, "量測日期"), "2026-12-06");
    setVal(w, fieldIn(dlg, "批號"), "L-9");
    setVal(w, fieldIn(dlg, "備註"), "重測");
    btn(dlg, "儲存").click();
    await until(() => /已儲存修改/.test(modal.textContent), "儲存完成");
    const saved = (await (await h.fetch(`/api/records?id=${a.id}&meta=1`)).json()).record;
    assert.deepEqual([saved.work_order, saved.measured_date, saved.lot, JSON.parse(saved.meta).note], ["WO-A2", "2026-12-06", "L-9", "重測"]);

    // 座標檔：被幾筆量測使用，點下去只看那些量測；依料號排序
    btn(modal, "座標檔").click();
    await until(() => lis().length === 2 && lis().every((li) => li.querySelector("[data-testid=place-used]")), "座標檔 2 筆");
    assert.match(lis()[0].textContent, /PR V2/, "預設新到舊");
    assert.match(lis()[0].querySelector("[data-testid=place-used]").textContent, /沒有量測使用/);
    setVal(w, modal.querySelector("select[aria-label=排序]"), "part");
    await until(() => lis().length === 2 && /PR V1/.test(lis()[0].textContent), "依料號版次排序");
    const used = lis()[0].querySelector("[data-testid=place-used]");
    assert.match(used.textContent, /被 2 筆量測使用/);
    used.click();
    await until(() => modal.querySelector("[data-testid=place-filter]") && lis().length === 2 && lis().every((li) => li.querySelector("[data-testid=rec-place]")), "只看使用 V1 的量測");
    assert.match(modal.querySelector("[data-testid=place-filter]").textContent, /PR V1 TOP/);
    btn(modal.querySelector("[data-testid=place-filter]"), "看全部量測").click();
    await until(() => !modal.querySelector("[data-testid=place-filter]"), "取消篩選");

    // 登錄座標檔：料號只差大小寫時提示改用既有料號
    btn(modal, "座標檔").click();
    const reg = await until(() => modal.querySelector("form[aria-label=登錄座標檔]"), "登錄座標檔表單");
    setVal(w, fieldIn(reg, "產品料號"), "pr ");
    const near = await until(() => reg.querySelector("[data-testid=near-part]"), "近似料號提示");
    btn(near, "改用 PR").click();
    await until(() => fieldIn(reg, "產品料號").value === "PR" && !reg.querySelector("[data-testid=near-part]"), "改用既有料號");
    assert.ok([...reg.querySelectorAll("datalist option")].some((o) => o.value === "PR"), "料號選單有既有料號");
    setVal(w, fieldIn(reg, "版次"), "v1");
    await until(() => reg.querySelector("[data-testid=near-rev]"), "近似版次提示");

    // 座標檔刪除後，量測列標出座標檔已刪除
    assert.equal((await h.fetch(`/api/records?id=${v2.id}`, { method: "DELETE" })).status, 200);
    assert.equal((await h.fetch(`/api/records?id=${v1.id}`, { method: "DELETE" })).status, 200);
    btn(modal, "量測紀錄").click();
    await until(() => lis().length === 2 && lis().every((li) => /座標檔已刪除/.test(li.textContent)), "座標檔已刪除");
  } finally {
    dom.window.close();
    h.close();
  }
});

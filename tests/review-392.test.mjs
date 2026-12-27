// #392 審查的 3 點：Esc 不得丟掉未儲存內容、單邊規格不得誤報 Johnson 截斷、3D 圖例要列出面積不足。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import { createCloudHarness, installBrowserCloud } from "./_cloud-harness.mjs";
import { calcNonNormalCapability } from "../src/core/nonnormal.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
const fieldIn = (root, label) => [...root.querySelectorAll(".field")].find((l) => l.querySelector("span").textContent.replace("＊", "") === label).querySelector("input,select");
function setVal(w, el, v) {
  Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(el, v);
  el.dispatchEvent(new w.Event("input", { bubbles: true }));
}
const esc = (w, extra = {}) => (w.document.activeElement || w.document.body).dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, ...extra }));

async function openApp() {
  const h = await createCloudHarness();
  await h.upload({ kind: "place", part: "PR", rev: "V1", side: "TOP", unit: "mm", name: "pl.csv" }, "RefDes,X,Y,PartType,Layer\nC1,10,20,C0402,TOP\n");
  const html = await renderNextHtml({ minify: false });
  const asked = [], say = { yes: false };
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    installBrowserCloud(w, h);
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
    w.confirm = (m) => { asked.push(m); return say.yes; };
  } });
  return { h, w: dom.window, d: dom.window.document, asked, say };
}

test("Esc：未儲存的內容先詢問，內層編輯框只關自己，選字中的 Esc 不關視窗", async () => {
  const { h, w, d, asked, say } = await openApp();
  try {
    // 料號規格
    const spec = () => d.querySelector("[aria-labelledby=h-spec-modal]");
    const openSpec = async () => { (await until(() => btn(d, "料號規格設定"), "規格按鈕")).click(); return until(spec, "規格視窗"); };
    let m = await openSpec();
    esc(w);
    await until(() => !spec(), "沒有修改時 Esc 直接關閉");
    assert.equal(asked.length, 0, "沒有修改不詢問");

    m = await openSpec();
    const lsl = () => spec().querySelector('input[aria-label="體積 % LSL"], input[aria-label^="體積"][aria-label$="LSL"]');
    setVal(w, lsl(), "61");
    esc(w, { isComposing: true });
    await sleep(50);
    assert.ok(spec(), "輸入法選字中按 Esc 不關視窗");
    assert.equal(asked.length, 0, "輸入法選字中按 Esc 不詢問");
    esc(w);
    await sleep(50);
    assert.equal(asked.length, 1, "有修改時要詢問");
    assert.ok(spec(), "選取消時視窗保留");
    assert.equal(lsl().value, "61", "修改內容還在");
    say.yes = true;
    esc(w);
    await until(() => !spec(), "確認後才關閉");

    // 群組覆寫也算未儲存
    say.yes = false; asked.length = 0;
    m = await openSpec();
    setVal(w, m.querySelector('[aria-label="覆寫的元件群組"]'), "U1 QFN");
    btn(m, "加入覆寫").click();
    await until(() => m.querySelector('[aria-label^="U1 QFN"]'), "覆寫已加入");
    esc(w);
    await sleep(50);
    assert.equal(asked.length, 1, "只加覆寫也要詢問");
    assert.ok(spec());
    say.yes = true; esc(w);
    await until(() => !spec(), "關閉規格");

    // 記錄庫：編輯框開著時 Esc 只處理編輯框
    say.yes = false; asked.length = 0;
    (await until(() => btn(d, "記錄庫"), "記錄庫按鈕")).click();
    const rec = () => d.querySelector("[aria-labelledby=h-records-modal]"), dlg = () => d.querySelector("[data-testid=rec-dialog]");
    await until(rec, "記錄庫");
    btn(rec(), "座標檔").click();
    const li = await until(() => rec().querySelector("[data-testid=rec-list] li"), "座標檔列");
    btn(li, "編輯").click();
    await until(dlg, "編輯框");
    esc(w);
    await until(() => !dlg(), "Esc 關閉編輯框");
    assert.ok(rec(), "記錄庫保留");
    assert.equal(asked.length, 0, "沒有修改不詢問");
    btn(rec().querySelector("[data-testid=rec-list] li"), "編輯").click();
    setVal(w, fieldIn(await until(dlg, "編輯框"), "備註"), "改到一半");
    esc(w);
    await sleep(50);
    assert.equal(asked.length, 1, "編輯框有修改時要詢問");
    assert.ok(dlg() && rec(), "選取消時兩層都保留");
    say.yes = true;
    esc(w);
    await until(() => !dlg(), "確認後關閉編輯框");
    assert.ok(rec(), "記錄庫仍保留");
    asked.length = 0;
    // 焦點不在視窗內時，Tab 要回到視窗裡
    d.activeElement.blur();
    d.body.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    assert.ok(rec().contains(d.activeElement), "Tab 回到視窗內");
    esc(w);
    await until(() => !rec(), "第二次 Esc 關閉記錄庫");
    assert.equal(asked.length, 0, "已放棄的修改不再詢問");
  } finally { w.close(); if (h.close) await h.close(); }
});

test("單邊規格不誤報 Johnson 截斷；真的截斷仍揭露", () => {
  let s = 7;
  const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const vals = Array.from({ length: 500 }, () => Math.exp(3 + 0.4 * Math.sqrt(-2 * Math.log(R())) * Math.cos(2 * Math.PI * R())));
  const upper = calcNonNormalCapability(vals, null, 60, "johnson"), both = calcNonNormalCapability(vals, -5, 60, "johnson");
  assert.equal(upper.method, "Johnson");
  assert.ok(Math.abs(upper.tUsl) < 8, "測試前提：上限在可轉換範圍內");
  assert.equal(upper.note, undefined, "只設上限、上限可轉換時不得說截斷");
  assert.equal(upper.ppk, both.ppk, "Ppk 不變");
  const far = calcNonNormalCapability(vals.map((v) => 200 - v), null, 1e6, "johnson");
  if (far.method === "Johnson" && far.tUsl >= 8) assert.match(far.note, /截斷/);
  const off = Array.from({ length: 500 }, () => 5 * Math.sqrt(-2 * Math.log(R())) * Math.cos(2 * Math.PI * R()));
  const wide = calcNonNormalCapability(off, -75, 75, "johnson");
  assert.ok(wide.tLsl <= -8 || wide.tUsl >= 8, "測試前提：規格遠在分布外");
  assert.match(wide.note, /截斷/);
});

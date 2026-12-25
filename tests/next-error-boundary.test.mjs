// 驗收第 1 項：稽核明細的欄位可能是「修改前／修改後」物件，直接顯示會讓整站空白。
// 1) 物件一律轉成文字；2) 任何一塊畫面出錯時只換掉那一塊，頁首與已載入的分析都保留。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM, VirtualConsole } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import { createCloudHarness, installBrowserCloud } from "./_cloud-harness.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));

async function open(h, fetch = h.fetch) {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, virtualConsole: new VirtualConsole(), beforeParse(w) {
    installBrowserCloud(w, h);
    w.fetch = fetch;
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
  } });
  const d = dom.window.document;
  (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
  (await until(() => btn(d, "填入範例值"), "範例")).click();
  await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
  btn(d, "③ 開始分析").click();
  await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
  return { dom, d };
}

test("稽核欄位是「修改前／修改後」物件：顯示成文字，畫面不消失", async () => {
  const h = await createCloudHarness();
  const detail = { kind: "spi", part: { from: "PN-OLD", to: "PN-NEW" }, name: { from: "", to: "b.csv" }, lot: ["L1", "L2"], sha256: { x: 1 } };
  h.db.prepare("INSERT INTO audit_log (at, by, action, target_type, target_id, detail) VALUES (?, 'u', 'update_meta', 'record', 'rec_1', ?)").run(1700000000001, JSON.stringify(detail));
  const { dom, d } = await open(h);
  try {
    btn(d, "記錄庫").click();
    (await until(() => btn(d, "稽核紀錄"), "稽核分頁")).click();
    const row = await until(() => d.querySelector("[data-testid=audit] tbody tr"), "稽核列");
    const cells = [...row.cells].map((c) => c.textContent);
    assert.equal(cells[4], "PN-OLD → PN-NEW");
    assert.equal(cells[5], "（空白） → b.csv");
    assert.equal(cells[3], "L1、L2");
    assert.ok(!/\[object/.test(row.textContent), row.textContent);
    assert.ok(d.querySelector("[data-testid=headline]"), "分析內容仍在");
  } finally {
    dom.window.close();
    h.close();
  }
});

test("記錄庫畫面出錯：只換掉抽屜，可重試或關閉，分析內容保留", async () => {
  const h = await createCloudHarness();
  let bad = true;
  // 伺服器回傳前端無法顯示的資料，讓清單在畫圖時丟錯
  const fetch = async (u, o) => {
    if (!bad || !/view=page/.test(String(u)) || !/kind=place/.test(String(u))) return h.fetch(u, o);
    return Response.json({ records: [{ id: "x1", kind: "place", part: "P", rev: "A", side: "TOP", name: "n", lifecycle: "active", used_by: 0 }].map((r) => ({ ...r, side: { toString: 1 } })), next: "", total: 1 });
  };
  const { dom, d } = await open(h, fetch);
  try {
    const toPlace = async () => {
      btn(d, "記錄庫").click();
      const modal = await until(() => d.querySelector("[aria-labelledby=h-records-modal]"), "記錄庫");
      btn(modal, "座標檔").click();
    };
    await toPlace();
    const box = await until(() => d.querySelector("[data-testid=error-boundary]"), "錯誤說明");
    assert.equal(box.getAttribute("role"), "alert");
    assert.match(box.textContent, /記錄庫/);
    assert.ok(d.querySelector("[data-testid=headline]"), "分析內容仍在");
    bad = false;
    btn(box, "重試").click();
    await until(() => d.querySelector("[aria-labelledby=h-records-modal]") && !d.querySelector("[data-testid=error-boundary]"), "重試後恢復");
    btn(d.querySelector("[aria-labelledby=h-records-modal]"), "關閉").click();
    bad = true;
    await toPlace();
    await until(() => d.querySelector("[data-testid=error-boundary]"), "再次出錯");
    btn(d.querySelector("[aria-labelledby=h-error-modal]"), "關閉").click();
    await until(() => !d.querySelector("[data-testid=error-boundary]"), "可關閉");
    assert.ok(d.querySelector("[data-testid=headline]"), "分析內容仍在");
  } finally {
    dom.window.close();
    h.close();
  }
});

test("分析頁出錯：頁首與其他頁仍可用，換頁後恢復", async () => {
  const h = await createCloudHarness();
  const { dom, d } = await open(h);
  try {
    const w = dom.window, toL = w.Number.prototype.toLocaleString;
    // 只讓第 2 頁畫圖時丟錯：該頁的數字格式化失敗
    w.Number.prototype.toLocaleString = function () { throw new Error("畫面錯誤（測試）"); };
    btn(d, "2 單項分析").click();
    const box = await until(() => d.querySelector("[data-testid=error-boundary]"), "錯誤說明");
    assert.match(box.textContent, /畫面錯誤（測試）/);
    assert.ok(btn(d, "1 總覽"), "頁首仍在");
    w.Number.prototype.toLocaleString = toL;
    btn(d, "1 總覽").click();
    await until(() => d.querySelector("[data-testid=headline]"), "換頁後恢復，不必重新載入檔案");
    assert.ok(!d.querySelector("[data-testid=error-boundary]"));
  } finally {
    dom.window.close();
    h.close();
  }
});

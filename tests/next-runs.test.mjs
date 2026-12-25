// 新版面「載入」的回合清單與瀏覽器舊資料：回合改名與現行版「回合管理」相同（safeId），清單列出板數、筆數與鋼板厚度；
// 這台瀏覽器的舊資料（IndexedDB spi-records，與現行版 LocalRec 同一份）可下載原始檔，量測檔可直接開啟分析；沒有舊資料時不顯示、也不新建資料庫。
import { settled } from "./_wait.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import * as core from "../src/core/core.mjs";
const require = createRequire(import.meta.url);
const { withIdb } = require("./_load.js");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
function setVal(w, input, v) {
  Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(input, v);
  input.dispatchEvent(new w.Event("input", { bubbles: true }));
}

async function page(factory) {
  const html = await renderNextHtml({ minify: false });
  let idb;
  const dom = new JSDOM(html, {
    runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true,
    beforeParse(w) {
      withIdb(w);
      if (factory) w.indexedDB = factory;
      idb = w.indexedDB;
      Object.assign(w, { TextDecoder });
      Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
    },
  });
  return { dom, idb: () => idb };
}

test("回合清單：列出板數、筆數與鋼板厚度；改名與現行版相同（safeId）", async () => {
  const { dom } = await page();
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
    const box = await until(() => d.querySelector("[data-testid=runs]"), "回合清單");
    assert.match(box.textContent, /已載入 2 個回合/);
    const first = box.querySelector("li");
    const rows = core.sampleData();
    assert.match(first.textContent, new RegExp(`${new Set(rows.map((r) => r.board)).size} 片板 · ${rows.length.toLocaleString("zh-Hant")} 筆 · 鋼板 120 µm`));
    btn(first, "改名").click();
    const inp = await until(() => first.querySelector("input[type=text]"), "改名欄");
    const raw = "  試產<A>／第 1 批  ";
    setVal(w, inp, raw);
    inp.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await until(() => first.querySelector(".link"), "改名完成");
    assert.equal(first.querySelector(".link").textContent, core.safeId(raw), "名稱清理規則＝現行版 safeId");
    assert.equal(d.querySelector("[data-testid=legacy]"), null, "沒有舊資料時不顯示");
  } finally {
    dom.window.close();
  }
});

test("瀏覽器舊資料：沒有 spi-records 時不新建；有舊量測檔時可下載與開啟分析", async () => {
  // 1. 沒有舊資料庫：面板不出現，也沒有建立資料庫
  {
    const { dom, idb } = await page();
    try {
      await until(() => btn(dom.window.document, "載入範例資料"), "載入頁");
      await settled(dom.window);
      assert.equal(dom.window.document.querySelector("[data-testid=legacy]"), null);
      const names = (await idb().databases()).map((x) => x.name);
      assert.ok(!names.includes("spi-records"), "不新建舊資料庫");
    } finally {
      dom.window.close();
    }
  }
  // 2. 有一筆舊量測檔（現行版 LocalRec 的格式：files／meta／log 三個 store）
  const csv = fs.readFileSync(new URL("./fixtures/stable-25.csv", import.meta.url));
  const u8 = new Uint8Array(csv);
  const sha = createHash("sha256").update(u8).digest("hex");
  const { IDBFactory } = require("fake-indexeddb");
  const factory = new IDBFactory();
  await new Promise((ok, no) => {
    const q = factory.open("spi-records", 1);
    q.onupgradeneeded = () => { const db = q.result; db.createObjectStore("files"); db.createObjectStore("meta", { keyPath: "id" }); db.createObjectStore("log", { autoIncrement: true }); };
    q.onerror = () => no(q.error);
    q.onsuccess = () => {
      const t = q.result.transaction(["files", "meta"], "readwrite");
      t.objectStore("files").put(u8, "old1");
      t.objectStore("meta").put({ id: "old1", kind: "spi", name: "舊批.csv", part: "PX", rev: "A", side: "TOP", lot: "L-9", sha256: sha, bytes: u8.length, created: Date.UTC(2026, 8, 1), user: "本機" });
      t.oncomplete = () => { q.result.close(); ok(); };
      t.onerror = () => no(t.error);
    };
  });
  const { dom } = await page(factory);
  const w = dom.window, d = w.document;
  try {
    const panel = await until(() => d.querySelector("[data-testid=legacy]"), "舊資料面板");
    assert.match(panel.textContent, /這台瀏覽器的舊資料 1 筆/);
    assert.match(panel.textContent, /PX A TOP/);
    assert.match(panel.textContent, /批號 L-9/);
    assert.ok(btn(panel, "下載原始檔"), "有下載原始檔按鈕");
    btn(panel, "開啟分析").click();
    // 檔案的高度欄沒標單位：與本機檔同一個問法，選完才載入
    const ask = await until(() => d.querySelector("[data-testid=file-ask]"), "問高度單位");
    btn(ask, "µm").click();
    const readout = await until(() => d.querySelector(".readout"), "開啟後讀取結果");
    assert.match(readout.textContent, /讀到 25 片板/);
    assert.match(d.querySelector("[data-testid=runs] .link").textContent, /舊批/);
  } finally {
    dom.window.close();
  }
});

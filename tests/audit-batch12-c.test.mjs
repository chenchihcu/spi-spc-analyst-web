// 稽核批次12 C路：meta覆寫、layout競態、qualitySnapshot驗證。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { JSDOM } from "jsdom";
import { checkMeta } from "../lib/records-core.mjs";
import { recordView } from "../src/ui/records-db.mjs";
import { createCloudHarness } from "./_cloud-harness.mjs";
import { renderNextHtml } from "../tools/build-next.mjs";

const src = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("C1 meta覆寫：只改備註不得覆寫同時寫入的檔名與 meta 其他欄位", async () => {
  const h = await createCloudHarness();
  try {
    const id = "a".repeat(22);
    h.db.prepare(`INSERT INTO records (id,kind,part,rev,lot,side,name,user,created,bytes,gz_bytes,sha256,meta,work_order,measured_date,lifecycle,validation_source,unmatched_refs)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, "spi", "P1", "A", "L1", "TOP", "old.csv", "u@x.tw", 1, 10, 10, "h".repeat(64),
        JSON.stringify({ supplierWo: "S0", qualitySnapshot: { yieldPct: 99, defects: 1, cpkMean: 1.5, topDefect: "HIGH" } }),
        "W1", "", "active", "server_verified", "[]");
    // 模擬另一位管理者在本次讀取後、寫入前已改名並更新 supplierWo
    const origPrepare = h.repo.db.prepare;
    let injected = false;
    h.repo.db.prepare = (sql) => {
      if (!injected && /^UPDATE records SET/.test(sql)) {
        injected = true;
        h.db.prepare(`UPDATE records SET name='concurrent.csv', meta=json_set(meta,'$.supplierWo','S-concurrent') WHERE id=?`).run(id);
      }
      return origPrepare(sql);
    };
    const res = await h.repo.updateRecordMeta(id, { note: "新備註" }, "admin@x.tw", true);
    assert.equal(res.success, true);
    const row = h.db.prepare("SELECT name, meta FROM records WHERE id=?").get(id);
    const meta = JSON.parse(row.meta);
    assert.equal(row.name, "concurrent.csv", "未修改的檔名不得被舊值覆寫");
    assert.equal(meta.supplierWo, "S-concurrent", "未修改的 meta 欄位不得被舊值覆寫");
    assert.equal(meta.note, "新備註");
    assert.equal(meta.qualitySnapshot.yieldPct, 99, "既有 qualitySnapshot 不得遺失");
  } finally { h.close(); }
});

test("C3 qualitySnapshot驗證：壞資料 fail-closed，不零填假快照；舊壞資料讀取時丟棄", () => {
  const base = { kind: "spi", part: "P1", lot: "L1", rev: "A", side: "TOP", workOrder: "W1", placeId: "a".repeat(22) };
  const good = checkMeta({ ...base, qualitySnapshot: { yieldPct: 98.26, defects: 3, cpkMean: 1.234, topDefect: "HIGH" } });
  assert.deepEqual(good.meta.qualitySnapshot, { yieldPct: 98.3, defects: 3, cpkMean: 1.23, topDefect: "HIGH" });
  for (const bad of [
    { yieldPct: 150, defects: 0, cpkMean: 1, topDefect: "" },
    { yieldPct: -1, defects: 0, cpkMean: 1, topDefect: "" },
    { yieldPct: 99, defects: -2, cpkMean: 1, topDefect: "" },
    { yieldPct: 99, defects: 1.5, cpkMean: 1, topDefect: "" },
    { yieldPct: 99, defects: 0, cpkMean: Infinity, topDefect: "" },
    { yieldPct: "99", defects: 0, cpkMean: 1, topDefect: "" },
    { n: 20 },
    [99, 0, 1],
    "98%",
  ]) {
    assert.match(checkMeta({ ...base, qualitySnapshot: bad }).error || "", /qualitySnapshot|品質快照/, JSON.stringify(bad));
  }
  // 讀取端：資料庫既有壞快照不得原樣交給顯示層
  assert.equal(recordView({ id: "x", meta: { qualitySnapshot: { yieldPct: 999, defects: 0, cpkMean: 1, topDefect: "" } } }).qualitySnapshot, null);
  assert.equal(recordView({ id: "x", meta: { qualitySnapshot: { n: 20 } } }).qualitySnapshot, null);
  assert.deepEqual(
    recordView({ id: "x", meta: { qualitySnapshot: { yieldPct: 98.3, defects: 3, cpkMean: 1.23, topDefect: "HIGH" } } }).qualitySnapshot,
    { yieldPct: 98.3, defects: 3, cpkMean: 1.23, topDefect: "HIGH" });
});

// C2 layout競態：先選慢檔、再選快檔，慢檔晚到不得覆寫新選擇（Gerber 卡與登錄表單共用同一競態形狀，先驗 Gerber 卡）
const until = async (fn, what, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await new Promise((r) => setTimeout(r, 20)); } };
const enc = (s) => new TextEncoder().encode(s);
const PARTS = Array.from({ length: 24 }, (_, i) => ({ ref: `R${i + 1}`, x: 5 + (i % 6) * 6.3 + (i >> 2) * 0.3, y: 4 + Math.floor(i / 6) * 5.7 }));
const csv = () => { const L = ["Board,Component,PAD ID,X(mm),Y(mm),Volume(%),Height(um),Area(%)"]; for (let b = 1; b <= 6; b++) for (const p of PARTS) for (const k of [0, 1]) L.push(`B${b},${p.ref},${p.ref}-${k + 1},${(p.x + (k ? 0.5 : -0.5)).toFixed(3)},${p.y.toFixed(3)},${(100 + 8 * Math.sin(b * 3 + k * 5 + p.x)).toFixed(2)},${(120 + b).toFixed(1)},99`); return enc(L.join("\n") + "\n"); };
const gerber = () => { const n = (v) => String(Math.round(v * 1e6)); return enc(["%TF.FileFunction,Paste,Top*%", "%FSLAX46Y46*%", "%MOMM*%", "%ADD10R,0.5X0.6*%", "G01*", "D10*", ...PARTS.flatMap((p) => [-0.5, 0.5].map((dx) => `X${n(p.x + dx)}Y${n(p.y)}D03*`)), "M02*"].join("\n")); };

test("C2 layout競態：舊檔案選擇晚到不得覆寫新選擇", async () => {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), {
    runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true,
    beforeParse(w) { Object.assign(w, { TextDecoder, Response, DecompressionStream, Blob }); Object.defineProperty(w, "crypto", { configurable: true, value: webcrypto }); },
  });
  const w = dom.window, d = w.document;
  try {
    const chooseDeferred = (input, name, u8) => {
      let release;
      const pending = new Promise((r) => { release = () => r(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length)); });
      Object.defineProperty(input, "files", { configurable: true, value: [{ name, arrayBuffer: () => pending }] });
      input.dispatchEvent(new w.Event("change", { bubbles: true }));
      return release;
    };
    const choose = (input, name, u8) => { Object.defineProperty(input, "files", { configurable: true, value: [{ name, arrayBuffer: async () => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length) }] }); input.dispatchEvent(new w.Event("change", { bubbles: true })); };
    const field = (label) => [...d.querySelectorAll(".form .field")].find((l) => l.querySelector("span").textContent.startsWith(label)).querySelector("input");
    const setVal = (input, v) => { input.focus(); Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(input, v); input.dispatchEvent(new w.Event("input", { bubbles: true })); input.blur(); };
    choose(await until(() => d.querySelector("input[aria-label='選擇 SPI 量測檔']"), "檔案欄"), "a_TOP.csv", csv());
    await until(() => d.querySelector(".readout"), "讀取結果");
    for (const [k, v] of [["產品料號", "P1"], ["版次", "A"], ["面別", "TOP"], ["自訂工單號碼", "W1"], ["鋼板厚度", "120"]]) setVal(field(k), v);
    (await until(() => d.querySelector("[data-testid=open-stencil]"), "鋼板設定")).click();
    const card = await until(() => d.querySelector("[data-testid=gerber-card]"), "板面圖檔卡");
    const input = card.querySelector("input[type=file]");
    const releaseSlow = chooseDeferred(input, "slow-old.gtp", gerber());
    choose(input, "fast-new.gtp", gerber());
    await until(() => card.textContent.includes("fast-new.gtp"), "新選擇先顯示");
    releaseSlow();
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(card.textContent.includes("fast-new.gtp"), "新選擇不得被舊回應覆寫");
    assert.ok(!card.textContent.includes("slow-old.gtp"), "舊選擇晚到應丟棄");
  } finally { dom.window.close(); }
});

test("座標清單重查成功後，上一次的讀取失敗訊息要消失；清空料號時也一樣", async () => {
  let fail = true;
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  const place = { id: "p".repeat(22), kind: "placement", part: "P2", rev: "A", side: "TOP", lifecycle: "active", isDefault: true };
  const dom = new JSDOM(await renderNextHtml({ minify: false }), {
    runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true,
    beforeParse(w) {
      Object.assign(w, { TextDecoder, Response, DecompressionStream, Blob });
      Object.defineProperty(w, "crypto", { configurable: true, value: webcrypto });
      w.fetch = async (u) => {
        if (!String(u).includes("places_for=")) return json({ records: [], parts: [], me: "a@x.tw", isAdmin: false });
        return fail ? json({ error: "暫時無法讀取" }, 503) : json({ placements: [place] });
      };
    },
  });
  const w = dom.window, d = w.document;
  try {
    (await until(() => [...d.querySelectorAll("button")].find((b) => b.textContent.trim() === "上傳至雲端"), "上傳按鈕")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-upload-modal]"), "上傳視窗");
    const part = [...modal.querySelectorAll(".field")].find((l) => l.textContent.startsWith("產品料號")).querySelector("input");
    const setPart = (v) => { Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(part, v); part.dispatchEvent(new w.Event("input", { bubbles: true })); };
    const errText = () => modal.querySelector("p.err")?.textContent || "";
    setPart("P1");
    await until(() => errText().includes("座標檔清單讀取失敗"), "讀取失敗訊息");
    fail = false;
    setPart("P2");
    await until(() => modal.querySelector(`option[value="${place.id}"]`), "重查成功的座標檔");
    assert.equal(errText(), "", "重查成功後不留舊錯誤");
    fail = true;
    setPart("P3");
    await until(() => errText().includes("座標檔清單讀取失敗"), "再次讀取失敗");
    setPart("");
    await until(() => modal.textContent.includes("請先填寫產品料號"), "清空料號後的提示");
    assert.equal(errText(), "", "清空料號後不留舊錯誤");
  } finally { dom.window.close(); }
});

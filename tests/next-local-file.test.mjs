// 新版面「載入」：本機 Excel（.xlsx）與加工廠橫排 CSV 不必回舊版畫面。
// .xlsx 讀到的板數、筆數與現行版匯入同一個檔案相同；橫排缺鋼板厚度時在新版面補填，換算結果與統計核心同一條換算相同；
// 高度欄沒標單位時讓使用者選（.xlsx 與直排 CSV 相同）；有標單位就直接載入。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import * as core from "../src/core/core.mjs";
import { unpivotWide } from "../src/domain/measure-file.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));

// 立榮橫排（% 格式）：8 個焊墊 × 8 片板
function wideCsv() {
  const nb = 8, pads = [["C1_1", "1"], ["C1_1", "2"], ["C2_1", "1"], ["C2_1", "2"], ["U1_1", "1"], ["U1_1", "2"], ["U1_1", "3"], ["U1_1", "4"]];
  const head = ["Component ID", "PAD ID"];
  for (let b = 1; b <= nb; b++) head.push(`Height(%)${b}`, `Volume(%)${b}`, `Area(%)${b}`, `Result${b}`);
  const lines = [head.join(",")];
  pads.forEach(([c, p], i) => {
    const cells = [c, p];
    for (let b = 1; b <= nb; b++) cells.push((100 + Math.sin(i * 7 + b * 3) * 6).toFixed(1), (102 + Math.cos(i * 5 + b * 2) * 8).toFixed(1), (99 + Math.sin(i + b)).toFixed(1), "PASS");
    lines.push(cells.join(","));
  });
  return lines.join("\n") + "\n";
}

async function page() {
  const html = await renderNextHtml({ minify: false });
  return new JSDOM(html, { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(w) { Object.assign(w, { TextDecoder, Response, DecompressionStream }); } });
}
async function pick(d, w, name, bytes) {
  const inp = await until(() => d.querySelector("input[type=file]"), "檔案欄");
  const buf = bytes instanceof Uint8Array ? bytes : new TextEncoder().encode(bytes);
  Object.defineProperty(inp, "files", { configurable: true, value: [{ name, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) }] });
  inp.dispatchEvent(new w.Event("change", { bubbles: true }));
}
function setVal(w, input, v) {
  Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(input, v);
  input.dispatchEvent(new w.Event("input", { bubbles: true }));
}

test("本機 .xlsx：板數與筆數和現行版匯入同一個檔案相同（12 片板、240 筆）", async () => {
  const dom = await page();
  const w = dom.window, d = w.document;
  try {
    assert.match((await until(() => d.querySelector("input[type=file]"), "檔案欄")).getAttribute("accept"), /\.xlsx/);
    await pick(d, w, "spi-sample.xlsx", new Uint8Array(fs.readFileSync(new URL("./fixtures/spi-sample.xlsx", import.meta.url))));
    // 這個檔案的高度欄沒有標單位：與雲端紀錄相同，先讓使用者選
    const ask = await until(() => d.querySelector("[data-testid=file-ask]"), "問高度單位");
    assert.match(ask.textContent, /spi-sample\.xlsx 的高度欄沒有標單位/);
    btn(ask, "µm").click();
    const readout = await until(() => d.querySelector(".readout"), "讀取結果");
    assert.match(readout.textContent, /讀到 12 片板、240 筆焊墊量測/);
    assert.equal(d.querySelector("[data-testid=file-ask]"), null, "選完收起");
  } finally {
    dom.window.close();
  }
});

test("本機加工廠橫排：先問鋼板厚度，填入後換算與統計核心相同", async () => {
  const csv = wideCsv();
  const dom = await page();
  const w = dom.window, d = w.document;
  try {
    await pick(d, w, "W_TOP.csv", csv);
    const ask = await until(() => d.querySelector("[data-testid=file-ask]"), "問鋼板厚度");
    assert.match(ask.textContent, /鋼板厚度/);
    assert.equal(d.querySelector(".readout"), null, "沒填厚度前不建立回合");
    const submit = [...ask.querySelectorAll("button")].find((b) => b.type === "submit");
    setVal(w, ask.querySelector("input"), "20");
    assert.ok(submit.disabled, "超出 30–300 不能送出");
    setVal(w, ask.querySelector("input"), "120");
    await until(() => !submit.disabled, "可送出");
    submit.click();
    const readout = await until(() => d.querySelector(".readout"), "換算後讀取結果");
    // 期望值：與現行版匯入相同的換算（unpivotWide → autoMap → buildRows）
    const raw = core.csvTable(csv);
    const conv = unpivotWide(raw, { side: "TOP", sideSrc: "file", place: null, stencil: 120 });
    const map = core.autoMap(conv.tab.head);
    const res = core.buildRows(conv.tab, map, { ...core.guessOpts(conv.tab.head, map), dateFormat: "auto", dupMode: "last", groupFallback: "comp", side: conv.info.side || "TOP", place: null }, 5);
    const boards = new Set(res.rows.map((r) => r.board)).size;
    assert.ok(res.rows.length > 0);
    assert.match(readout.textContent, new RegExp(`讀到 ${boards} 片板、${res.rows.length} 筆焊墊量測`));
    assert.equal(d.querySelector("[data-testid=file-ask]"), null, "補填後收起");
  } finally {
    dom.window.close();
  }
});

test("本機直排 CSV：高度欄有標單位就直接載入；沒標單位先問，不當成 µm", async () => {
  const head = ["板號", "位號", "焊墊", "體積", "高度", "面積"];
  const lines = [head.join(",")];
  for (let b = 1; b <= 3; b++) for (let p = 1; p <= 4; p++) lines.push([`B${b}`, "U1", String(p), (100 + b + p).toFixed(1), (0.12 + p / 1000).toFixed(3), "98.5"].join(","));
  const xbytes = new TextEncoder().encode(lines.join("\n") + "\n");
  const dom = await page();
  const w = dom.window, d = w.document;
  try {
    // 高度 0.12 沒標單位：當成 µm 會整批判成高度不足，先問（驗收第 6 項）
    await pick(d, w, "plain.csv", xbytes);
    const ask = await until(() => d.querySelector("[data-testid=file-ask]"), "問高度單位");
    assert.match(ask.textContent, /高度欄沒有標單位/);
    btn(ask, "mm").click();
    await until(() => d.querySelector(".readout"), "選完載入");
    await pick(d, w, "unit.csv", new TextEncoder().encode(lines.join("\n").replace("高度", "高度(mm)") + "\n"));
    await until(() => [...d.querySelectorAll("[data-testid=runs] li")].some((x) => /unit/.test(x.textContent)), "有標單位直接載入");
    assert.equal(d.querySelector("[data-testid=file-ask]"), null);
  } finally {
    dom.window.close();
  }
});

test("雲端紀錄缺鋼板厚度（橫排）：在新版面補填後開啟，不必回舊版", async () => {
  const { createCloudHarness, installBrowserCloud } = await import("./_cloud-harness.mjs");
  const h = await createCloudHarness();
  const place = await h.upload({ kind: "place", part: "PT", rev: "V1", side: "TOP", unit: "mm", name: "pl.csv" }, "RefDes,X,Y,PartType,Layer\nC1,10,20,C0402,TOP\nC2,14,20,C0402,TOP\nU1,30,25,QFN16,TOP\n");
  await h.upload({ kind: "spi", part: "PT", rev: "V1", side: "TOP", placeId: place.id, workOrder: "WO-1", lot: "L-1", measuredDate: "2026-12-01", name: "T_TOP.csv", vendor: "lirong" }, wideCsv());
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    installBrowserCloud(w, h);
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
  } });
  const w = dom.window, d = w.document;
  try {
    const panel = await until(() => d.querySelector("[data-testid=cloud-panel]"), "雲端紀錄區");
    await until(() => panel.querySelectorAll(".recs li").length === 1, "清單 1 筆");
    panel.querySelector("[data-testid=cloud-open]").click();
    const ask = await until(() => panel.querySelector("[data-testid=file-ask]"), "問鋼板厚度");
    assert.match(ask.textContent, /PT V1 TOP 是加工廠橫排格式/);
    setVal(w, ask.querySelector("input"), "110");
    const submit = [...ask.querySelectorAll("button")].find((b) => b.type === "submit");
    await until(() => !submit.disabled, "可送出");
    submit.click();
    const readout = await until(() => d.querySelector(".readout"), "開啟後讀取結果");
    assert.match(readout.textContent, /鋼板厚度：依您填的 110 µm/);
    assert.equal(panel.querySelector("[data-testid=file-ask]"), null);
  } finally {
    dom.window.close();
    h.close();
  }
});

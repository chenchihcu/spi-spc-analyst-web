// 新版面「載入」：本機量測檔可選受控座標檔（與現行版匯入的「受控座標檔」相同，只能選雲端已驗證的座標檔）。
// 選了座標檔後，元件群組與位置和現行版匯入同一條換算（buildRows 帶 place）相同；
// 已載入的本機回合會用新座標檔重新讀取並取代原回合，不會多一個回合；「登錄座標檔」打開記錄庫的座標檔分頁。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import { createCloudHarness, installBrowserCloud } from "./_cloud-harness.mjs";
import * as core from "../src/core/core.mjs";
import { parsePlacement } from "../src/domain/measure-file.mjs";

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
async function pick(d, w, name, text) {
  const inp = await until(() => d.querySelector("input[aria-label='選擇 SPI 量測檔']"), "檔案欄");
  const buf = new TextEncoder().encode(text);
  Object.defineProperty(inp, "files", { configurable: true, value: [{ name, arrayBuffer: async () => buf.buffer.slice(0) }] });
  inp.dispatchEvent(new w.Event("change", { bubbles: true }));
}

const PLACE = "RefDes,X,Y,PartType,Layer\nC1,10,20,C0402,TOP\nC2,14,20,C0402,TOP\nU1,30,25,QFN16,TOP\n";
function longCsv() {
  const lines = ["Board,Component,Pad,Volume,Height(um),Area"];
  for (let b = 1; b <= 6; b++) {
    for (const [c, n] of [["C1", 2], ["C2", 2], ["U1", 4]]) {
      for (let p = 1; p <= n; p++) lines.push(`B${b},${c},${c}-${p},${(100 + ((b * 7 + p * 3) % 9) - 4).toFixed(1)},${118 + ((b + p) % 4)},${100 + (p % 3)}`);
    }
  }
  return lines.join("\n") + "\n";
}

/** 現行版匯入同一份檔案、帶同一份受控座標檔的元件群組（buildRows 的 place） */
function classicGroups() {
  const tab = core.csvTable(longCsv());
  const map = core.autoMap(tab.head);
  const place = parsePlacement(core.csvTable(PLACE), "mm", "TOP");
  const res = core.buildRows(tab, map, { ...core.guessOpts(tab.head, map), dateFormat: "auto", dupMode: "last", groupFallback: "comp", side: "TOP", place }, 5);
  return [...new Set(res.rows.map((r) => r.group))].sort();
}

test("本機量測檔選受控座標檔：群組與現行版匯入相同；換座標檔時重新讀取同一個回合", async () => {
  const h = await createCloudHarness();
  await h.upload({ kind: "place", part: "LP", rev: "V1", side: "TOP", unit: "mm", name: "LP_TOP.csv" }, PLACE);
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    installBrowserCloud(w, h);
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
  } });
  const w = dom.window, d = w.document;
  try {
    const panel = await until(() => d.querySelector("[data-testid=local-place]"), "受控座標檔區塊");
    assert.match(panel.textContent, /受控座標檔（本機量測檔用）/);

    // 先開本機檔（沒有座標檔）
    await pick(d, w, "line.csv", longCsv());
    const readout = await until(() => d.querySelector(".readout"), "讀取結果");
    assert.match(readout.textContent, /讀到 6 片板、48 筆焊墊量測/);
    assert.doesNotMatch(readout.textContent, /座標檔：/);

    // 選座標檔 → 同一個本機回合重新讀取
    setVal(w, panel.querySelector("[aria-label=座標檔料號]"), "LP");
    const use = await until(() => [...panel.querySelectorAll("li")].find((li) => /LP V1 TOP/.test(li.textContent)), "列出座標檔");
    btn(use, "使用").click();
    await until(() => /使用中：LP V1 TOP/.test(panel.textContent), "使用中");
    const r2 = await until(() => { const r = d.querySelector(".readout"); return r && /座標檔：LP V1 TOP/.test(r.textContent) && r; }, "重新讀取");
    assert.match(d.querySelector("[data-testid=runs]").textContent, /已載入 1 個回合/, "取代原回合，不多一個");
    // 系統自動比對座標檔與量測紀錄：全部位號對得上 → 綠燈
    const lamp = await until(() => d.querySelector("[data-testid=runs] [data-testid=place-lamp]"), "對應燈號");
    assert.equal(lamp.className, "lamp ok");
    assert.equal(lamp.textContent, "綠燈：座標檔已對應（3 個位號）");
    const groups = classicGroups();
    assert.deepEqual(groups, ["C0402", "QFN16"], "現行版依座標檔的封裝分群");
    assert.match(r2.textContent, new RegExp(`${groups.length} 個元件群組`), "群組數與現行版相同");

    // 不用座標檔 → 回到沒有座標檔的讀法
    btn(panel, "不用座標檔").click();
    await until(() => { const r = d.querySelector(".readout"); return r && !/座標檔：/.test(r.textContent); }, "取消座標檔");
    assert.match(d.querySelector("[data-testid=runs]").textContent, /已載入 1 個回合/);
    assert.equal(d.querySelector("[data-testid=place-lamp]"), null, "沒用座標檔就不顯示燈號");

    // 登錄座標檔 → 記錄庫的座標檔分頁
    btn(panel, "登錄座標檔").click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-records-modal]"), "記錄庫");
    await until(() => modal.querySelector("[role=tab][aria-selected=true]")?.textContent.startsWith("座標檔"), "座標檔分頁");
  } finally {
    dom.window.close();
    h.close();
  }
});

test("上傳至雲端：「受控座標檔」選單列出伺服器上的有效座標檔（伺服器以 placements 回傳）", async () => {
  const h = await createCloudHarness();
  await h.upload({ kind: "place", part: "LP", rev: "V1", side: "TOP", unit: "mm", name: "LP_TOP.csv" }, PLACE);
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    installBrowserCloud(w, h);
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
  } });
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "上傳至雲端"), "上傳按鈕")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-upload-modal]"), "上傳對話框");
    const partIn = [...modal.querySelectorAll(".field")].find((l) => l.querySelector("span").textContent === "產品料號＊").querySelector("input");
    setVal(w, partIn, "LP");
    const sel = [...modal.querySelectorAll(".field")].find((l) => l.querySelector("span").textContent === "受控座標檔＊").querySelector("select");
    await until(() => [...sel.options].some((o) => /LP V1 TOP/.test(o.textContent)), "選單列出座標檔");
    assert.doesNotMatch(modal.textContent, /請由管理者在頁首「記錄庫 → 座標檔」登錄座標檔/, "有座標檔時不顯示登錄提示");
  } finally {
    dom.window.close();
    h.close();
  }
});

test("座標檔與量測紀錄對不上：有位號不在座標檔時亮紅燈，說明幾個對不上", async () => {
  const h = await createCloudHarness();
  await h.upload({ kind: "place", part: "LP", rev: "V1", side: "TOP", unit: "mm", name: "LP_TOP.csv" }, PLACE);
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    installBrowserCloud(w, h);
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
  } });
  const w = dom.window, d = w.document;
  try {
    const panel = await until(() => d.querySelector("[data-testid=local-place]"), "受控座標檔區塊");
    setVal(w, panel.querySelector("[aria-label=座標檔料號]"), "LP");
    const use = await until(() => [...panel.querySelectorAll("li")].find((li) => /LP V1 TOP/.test(li.textContent)), "列出座標檔");
    btn(use, "使用").click();
    await until(() => /使用中：LP V1 TOP/.test(panel.textContent), "使用中");
    // 量測檔多了座標檔沒有的 R9
    await pick(d, w, "line.csv", longCsv() + "B1,R9,R9-1,99.0,119,100\n");
    const lamp = await until(() => d.querySelector("[data-testid=runs] [data-testid=place-lamp]"), "對應燈號");
    assert.equal(lamp.className, "lamp ng");
    assert.equal(lamp.textContent, "紅燈：1／4 個位號對不上座標檔");
    assert.match(lamp.getAttribute("title"), /找不到：R9/);
  } finally {
    dom.window.close();
    h.close();
  }
});

test("雙面座標檔：選了 TOP 後切到 BOT，同一份檔案還能再選換面別", async () => {
  const h = await createCloudHarness();
  const both = "RefDes,X,Y,PartType,Layer\nC1,10,20,C0402,TOP\nC2,14,20,C0402,TOP\nU1,30,25,QFN16,TOP\nC1,10,20,C0402,BOT\nC2,14,20,C0402,BOT\nU1,30,25,QFN16,BOT\n";
  await h.upload({ kind: "place", part: "LP", rev: "V1", side: "BOTH", unit: "mm", name: "LP_BOTH.csv" }, both);
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    installBrowserCloud(w, h);
    Object.assign(w, { ReadableStream, TextDecoder });
    Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
  } });
  const w = dom.window, d = w.document;
  try {
    const panel = await until(() => d.querySelector("[data-testid=local-place]"), "受控座標檔區塊");
    setVal(w, panel.querySelector("[aria-label=座標檔料號]"), "LP");
    const li = () => [...panel.querySelectorAll("li")].find((x) => /LP V1 TOP＋BOT/.test(x.textContent));
    btn(await until(li, "列出雙面座標檔"), "使用").click();
    await until(() => /使用中：LP V1 TOP/.test(panel.textContent), "TOP 使用中");
    // 切到 BOT：同一份檔案的按鈕不能被擋
    setVal(w, panel.querySelector("[aria-label=座標檔面別]"), "BOT");
    const useBot = await until(() => { const b = li() && btn(li(), "使用"); return b && !b.disabled && b; }, "BOT 可再選");
    useBot.click();
    await until(() => /使用中：LP V1 BOT/.test(panel.textContent), "BOT 使用中");
  } finally {
    dom.window.close();
    h.close();
  }
});

// 新版面「記錄庫」：用真的 Worker＋D1 測試台（_cloud-harness），確認與現行版同一個 RecDB 的操作都能在新版面完成：
// 列出各類紀錄、待判定紀錄「修正既有」、重新命名、登錄座標檔、登錄板面圖檔、稽核紀錄、批次刪除；不必回舊版畫面。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import { createCloudHarness, installBrowserCloud } from "./_cloud-harness.mjs";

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
    btn(list().querySelector("li"), "重新命名").click();
    const rn = await until(() => modal.querySelector("[data-testid=rec-dialog]"), "改名對話框");
    setVal(w, rn.querySelector("input"), "受控座標_PR.csv");
    btn(rn, "儲存").click();
    await until(() => /已重新命名/.test(modal.textContent), "改名完成");
    all = await listAll(h);
    assert.equal(all.find((r) => r.id === place.id).name, "受控座標_PR.csv");

    const reg = await until(() => modal.querySelector("form[aria-label=登錄座標檔]"), "登錄座標檔表單");
    pickFile(w, reg.querySelector("input[type=file]"), "new.csv", PLACE.replace("10,20", "11,21"));
    setVal(w, fieldIn(reg, "產品料號"), "PR");
    setVal(w, fieldIn(reg, "版次"), "V2");
    setVal(w, fieldIn(reg, "面別"), "TOP");
    setVal(w, fieldIn(reg, "座標單位"), "mm");
    await sleep(50);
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
    await sleep(50);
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
  } finally {
    dom.window.close();
    h.close();
  }
});

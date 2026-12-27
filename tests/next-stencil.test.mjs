// 新版面「鋼板設定」：開孔表、改鋼板厚度、改群組開孔、階梯鋼板區域、匯入幾何焊墊清單後，
// 表格都要等於舊版畫面退役前對同一份範例算出的結果（fixtures/classic-reference.json）。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import * as core from "../src/core/core.mjs";
import { CLASSIC } from "./_ref-page.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
const norm = (s) => s.replace(/\s+/g, " ").trim();
/** 表格各列：群組、焊墊尺寸、實際開孔（不含來源說明）、鋼板、AR、寬厚比、最大厚度、判讀＋說明 */
function rowsOf(tbody) {
  return [...tbody.querySelectorAll("tr")].map((tr) => {
    const c = [...tr.children];
    const ap = c[5].childNodes[0].textContent;
    // D15 揭露（共 k 種尺寸與範圍）是批次6新增顯示，不在舊版凍結結果內；凍結比對只比代表尺寸，揭露另在下方斷言
    const size = c[1].cloneNode(true);
    size.querySelectorAll(".mute").forEach((e) => e.remove());
    return [norm(c[0].textContent), norm(size.textContent)].concat([norm(ap)], [c[6], c[7], c[8], c[9], c[10]].map((x) => norm(x.textContent)));
  });
}
function setVal(w, input, v, kind = "HTMLInputElement") {
  Object.getOwnPropertyDescriptor(w[kind].prototype, "value").set.call(input, v);
  input.dispatchEvent(new w.Event(kind === "HTMLSelectElement" ? "change" : "input", { bubbles: true }));
}

test("鋼板設定：開孔表、改厚度、改群組開孔、階梯鋼板、幾何焊墊清單，與凍結的計算結果相同", async () => {
  const frozen = CLASSIC.stencil;
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(w) { Object.assign(w, { TextDecoder }); } });
  const w = dom.window, d = w.document;
  try {
    const cName = frozen.runName;

    (await until(() => btn(d, "載入範例資料"), "新版面載入頁")).click();
    const runsBox = await until(() => d.querySelector("[data-testid=runs]"), "回合清單");
    const pickBtn = [...runsBox.querySelectorAll("li .link")].find((b) => b.textContent === cName);
    assert.ok(pickBtn, "新版面有同名回合 " + cName);
    pickBtn.click();
    (await until(() => d.querySelector("[data-testid=open-stencil]"), "鋼板設定按鈕")).click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-stencil-modal]"), "鋼板設定抽屜");
    const table = () => modal.querySelector("[data-testid=aperture-table] tbody");

    const same = (key, what) => assert.deepEqual(rowsOf(table()), frozen[key], what);
    same("base", "開孔表＝凍結結果");
    assert.match(norm(table().querySelector("tr").children[1].textContent), /共 2 種尺寸寬 0\.400–1\.500、深 0\.400–1\.500/, "D15：U1 群組揭露共 2 種尺寸與寬深範圍");
    assert.ok(table().querySelectorAll("tr").length >= 2);

    // 改鋼板厚度
    setVal(w, modal.querySelector("[data-testid=stencil-thk]"), "100");
    const applyBtn = btn(modal, "套用厚度");
    await until(() => !applyBtn.disabled, "可套用");
    applyBtn.click();
    await until(() => /鋼板厚度改為 100 µm/.test(modal.textContent), "已套用厚度");
    same("thk100", "改厚度後＝凍結結果");

    // 改第一個群組的線性縮減成 10 %
    const g = norm(table().querySelector("tr th").textContent);
    assert.equal(g, frozen.group);
    const red = modal.querySelector(`input[aria-label="${g} 線性縮減 %"]`);
    setVal(w, red, "10");
    red.dispatchEvent(new w.FocusEvent("blur", { bubbles: true }));
    red.dispatchEvent(new w.FocusEvent("focusout", { bubbles: true }));
    await until(() => new RegExp(g + " 開孔設定已更新").test(modal.textContent), "已更新開孔");
    same("red10", "改開孔後＝凍結結果");

    // 階梯鋼板：啟用、新增一個區域並改成第一個群組、厚度 90 µm
    modal.querySelector("[data-testid=step-on]").click();
    await until(() => /階梯鋼板已啟用/.test(modal.textContent), "啟用階梯");
    modal.querySelector("[data-testid=zone-add]").click();
    await until(() => modal.querySelectorAll("[data-testid=zone-table] tbody tr").length === 3, "新增區域（範例原有 BGA 減薄區）");
    setVal(w, modal.querySelector('select[aria-label="區域 2 範圍方式"]'), "group", "HTMLSelectElement");
    await until(() => modal.querySelector('select[aria-label="區域 2 元件群組"]'), "群組選單");
    setVal(w, modal.querySelector('select[aria-label="區域 2 元件群組"]'), g, "HTMLSelectElement");
    const t = modal.querySelector('input[aria-label="區域 2 厚度"]');
    setVal(w, t, "90");
    t.dispatchEvent(new w.FocusEvent("focusout", { bubbles: true }));
    await until(() => /90/.test(norm(table().querySelector("tr").children[6].textContent)), "群組厚度 90");
    same("zone90", "階梯鋼板後＝凍結結果");
    const zc = frozen.zoneCounts;
    const zrows = modal.querySelectorAll("[data-testid=zone-table] tbody tr"), zrow = zrows[1];
    assert.equal(norm(zrows[0].children[4].textContent), String(zc.bga), "預設 BGA 減薄區焊墊數＝凍結結果");
    assert.equal(norm(zrow.children[4].textContent), String(zc.added), "區域焊墊數＝凍結結果");
    assert.equal(norm(zrows[2].children[2].textContent), String(zc.base), "其餘焊墊數＝凍結結果");

    // 幾何焊墊清單：只列一部分焊墊 → 覆蓋率未滿，能力 KPI 標示待查
    const pads = [...new Set(core.sampleData().map((r) => r.pad))];
    const csv = "pad\n" + pads.slice(0, Math.ceil(pads.length / 2)).join("\n") + "\n";
    const p = core.parseGeometryPadListCsv(csv);
    assert.ok(p.ok, p.error);
    const want = core.computePadCoverage(p.pads, pads);
    const inp = modal.querySelector('input[aria-label="匯入幾何焊墊清單 CSV"]');
    const buf = new TextEncoder().encode(csv);
    Object.defineProperty(inp, "files", { configurable: true, value: [{ name: "geo.csv", arrayBuffer: async () => buf.buffer }] });
    inp.dispatchEvent(new w.Event("change", { bubbles: true }));
    const st = await until(() => { const e = modal.querySelector("[data-testid=geometry-status]"); return e && /幾何焊墊/.test(e.textContent) && !/尚未/.test(e.textContent) && e; }, "覆蓋率");
    assert.equal(st.textContent, want.reason || `幾何焊墊 ${want.total} 個 · 覆蓋 ${(want.rate * 100).toFixed(1)}%${want.pendingVerify ? " · 能力 KPI 標示待查" : ""}`);
    btn(modal, "清除幾何清單").click();
    await until(() => /尚未匯入幾何焊墊清單/.test(modal.querySelector("[data-testid=geometry-status]").textContent), "清除後");
  } finally {
    dom.window.close();
  }
});

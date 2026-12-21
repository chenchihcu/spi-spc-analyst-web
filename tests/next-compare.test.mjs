// 新版面「比較與報告」：回合比較的判定句、表格與問題比較要和現行版「試產比較」相同（同一份範例資料）；
// 分析報告的主數字與第 1 層相同；本機檔案加成新回合，可從回合清單切換與移除。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import * as core from "../src/core/core.mjs";
import { buildCompare, issueKey } from "../src/app/compare.mts";
const require = createRequire(import.meta.url);
const { HTML, withIdb } = require("./_load.js");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));

test("compare：判定、群組列與問題比對直接取 compareRuns() 與 detectIssues()", () => {
  const base = { ...core.S, metrics: ["volume", "height", "area", "offx", "offy"], specs: JSON.parse(JSON.stringify(core.DEF_SPECS)), specsG: null, specSrc: "sample", stencil: 120, htol: { lo: 75, hi: 125 }, heightUnit: "um", step: { on: false, zones: [] }, group: "ALL", comp: null };
  const sa = { ...base, rows: core.sampleData(), aperture: { groups: {} }, wipe: 5 };
  const sb = { ...base, rows: core.sampleData({ variant: "B" }), aperture: { groups: { "U2 BGA": { red: -8 } } }, wipe: 3 };
  const FA = core.detectIssues(sa), FB = core.detectIssues(sb), R = core.compareRuns(sa, sb, "volume");
  const v = buildCompare(R, FA, FB, { nameA: "A", nameB: "B", metric: "volume", tgt: 100 });
  const all = R.find((x) => x.g === "整體");
  assert.equal(v.verdict, all.verdict);
  assert.deepEqual(v.ppm, [all.a.rate * 1e6, all.b.rate * 1e6]);
  assert.equal(v.lines.length, R.length);
  assert.deepEqual(v.issues, [FA.length, FB.length]);
  assert.equal(v.gone.length + FA.filter((x) => FB.some((y) => issueKey(y) === issueKey(x))).length, FA.length);
  assert.equal(v.inB.filter((x) => x.isNew).length, FB.filter((x) => !FA.some((y) => issueKey(y) === issueKey(x))).length);
  assert.equal(v.cats.reduce((s, c) => s + c.b[0], 0), FB.filter((x) => x.lv === "ng").length);
});

test("預覽頁：比較與報告的數字與現行版試產比較相同；報告主數字＝第 1 層；本機檔案加成新回合", async () => {
  // 現行版：範例資料開局（兩個回合），到「試產比較」
  const classic = new JSDOM(fs.readFileSync(HTML, "utf8").replace(/<script src=[^>]+><\/script>/g, ""), {
    runScripts: "dangerously", url: "https://example.test/",
    beforeParse(cw) {
      cw.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => (k === "measureText" ? () => ({ width: 1 }) : t[k] ?? (() => {})), set: (t, k, v) => { t[k] = v; return true; } });
      cw.Element.prototype.scrollIntoView = () => {};
      cw.matchMedia = () => ({ matches: false, addEventListener() {} });
      cw.ResizeObserver = class { observe() {} disconnect() {} };
      cw.scrollTo = () => {};
      cw.Chart = class { constructor() {} destroy() {} static register() {} };
      withIdb(cw);
      cw.SPI_MODULES = { bootSample: true };
    },
  });
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(nw) { Object.assign(nw, { TextDecoder }); } });
  const w = dom.window, d = w.document;
  try {
    const hook = classic.window.SPI_MODULES;
    await until(() => hook.S.runs && hook.S.runs.length === 2 && hook.S.A, "現行版範例兩個回合");
    hook.renderCompare();
    const cd = classic.window.document;
    const cTitle = cd.querySelector("#cmpTitle").textContent, cText = cd.querySelector("#cmpText").textContent;
    const cRows = [...cd.querySelectorAll("#cmpTbl tbody tr")].map((tr) => tr.querySelector("td").textContent);

    (await until(() => btn(d, "載入範例資料"), "新版面載入頁")).click();
    await until(() => btn(d, "填入範例值"), "範例");
    btn(d, "填入範例值").click();
    await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
    btn(d, "③ 開始分析").click();
    const head = await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    const l1 = head.textContent;
    btn(d, "比較與報告").click();
    const verdict = await until(() => d.querySelector("[data-testid=cmp-verdict]"), "回合比較");
    assert.equal(verdict.querySelector("h2").textContent, cTitle, "判定句＝現行版");
    assert.equal(verdict.querySelector("p").textContent, cText, "摘要句（群組數、不良率、p 值、問題數）＝現行版");
    const nRows = [...d.querySelectorAll("[data-testid=cmp-table] tbody tr")].map((tr) => tr.querySelector("th").textContent);
    assert.deepEqual(nRows, cRows, "群組列＝現行版");
    assert.match(d.body.textContent, /全板比較，不隨分析範圍變動/);
    assert.equal(d.querySelectorAll("svg.bars").length, 2);

    // 換成 B 為基準的反向比較，判定跟著變
    const selA = d.querySelector("select[aria-label='比較基準 A']"), selB = d.querySelector("select[aria-label='比較對象 B']");
    assert.equal(selA.options.length, 1, "A 的選項不含 B");
    // 分析報告
    btn(d, "分析報告").click();
    const rep = await until(() => d.querySelector("[data-testid=report]"), "分析報告");
    assert.equal(rep.querySelector("[data-testid=report-headline]").textContent, l1, "報告的焦點問題句＝第 1 層");
    assert.equal(rep.querySelectorAll("[data-testid=report-metrics] tr").length, 6);
    assert.match(rep.textContent, /規格來源內建示範規格/);
    assert.match(rep.textContent, /範例料號，A1，TOP，工單 W-0001/);
    assert.ok(btn(d, "列印或存成 PDF"));
    assert.ok(selB);

    // 現行版：只改 B 套用的規格，摘要與列不得再顯示整體方向。
    hook.S.runs[1].cfg.specs.volume = { lsl: 90, usl: 110, tgt: 100 };
    hook.renderCompare();
    assert.match(cd.querySelector("#cmpTitle").textContent, /不可直接比較/);
    assert.match(cd.querySelector("#cmpIss").textContent, /A 套用規格.*B 套用規格/s);
    assert.match(cd.querySelector("#cmpIss").textContent, /90–110/);
    assert.doesNotMatch(cd.querySelector("#cmpTbl tbody tr").textContent, /p [<=]/);

    // 本機檔案：加成新回合（範例回合移除），兩個檔案後可比較、可移除
    const csv = fs.readFileSync(new URL("./fixtures/stable-25.csv", import.meta.url), "utf8").replace("高度,", "高度 µm,");
    const pick = async (name) => {
      btn(d, "載入").click();
      const inp = await until(() => d.querySelector("input[type=file]"), "檔案欄");
      Object.defineProperty(inp, "files", { configurable: true, value: [{ name, arrayBuffer: async () => new TextEncoder().encode(csv).buffer }] }); // jsdom 的 File 沒有 arrayBuffer()
      inp.dispatchEvent(new w.Event("change", { bubbles: true }));
    };
    await pick("第一批.csv");
    await until(() => d.querySelector(".readout") && /本機檔案先用示範規格/.test(d.querySelector(".readout").textContent), "第一個檔案");
    assert.match(d.querySelector(".readout").textContent, /25 片板/);
    assert.match(d.querySelector("[data-testid=runs]").textContent, /已載入 1 個回合/, "範例回合已移除，只剩 1 個回合");
    await pick("第二批.csv");
    // 回合清單在第一個檔案時就已出現，要等第二個檔案讀完、清單變成 2 個
    const runsBox = await until(() => { const r = d.querySelector("[data-testid=runs]"); return r && /已載入 2 個回合/.test(r.textContent) && r; }, "第二個回合");
    assert.deepEqual([...runsBox.querySelectorAll("li .link")].map((b) => b.textContent), ["第一批", "第二批"]);
    btn(runsBox, "移除").click();
    await until(() => /已載入 1 個回合/.test(d.querySelector("[data-testid=runs]").textContent), "移除後剩 1 個");
  } finally {
    dom.window.close();
    classic.window.close();
  }
});

// 新版面補上的舊版圖表：同一份範例資料（試產 1）在新版面與現行版各算一次，數字要相同。
// 現行版的函式從 window.SPI_MODULES 取（與現行版畫面同一份程式）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
const require = createRequire(import.meta.url);
const { HTML, withIdb } = require("./_load.js");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (root, txt) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
const fmt = (v, d) => (Number.isFinite(v) ? v.toLocaleString("zh-Hant", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—");
const txt = (el) => (el ? el.textContent : "");

function classicPage() {
  return new JSDOM(fs.readFileSync(HTML, "utf8").replace(/<script src=[^>]+><\/script>/g, ""), {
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
}

async function nextAtLevel1() {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true });
  const d = dom.window.document;
  (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
  (await until(() => btn(d, "填入範例值"), "範例")).click();
  await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
  btn(d, "③ 開始分析").click();
  await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
  return dom;
}

test("第 1 批 管制圖：自相關／偏自相關與 Hotelling T² 與現行版同一份資料相同", async () => {
  const classic = classicPage();
  const dom = await nextAtLevel1();
  const d = dom.window.document;
  try {
    const hook = classic.window.SPI_MODULES;
    await until(() => hook.S.runs && hook.S.runs.length === 2 && hook.S.A, "現行版範例");
    btn(d, "2 項目").click();
    const acf = await until(() => d.querySelector("[data-testid=acf]"), "自相關卡");
    // 現行版：板序 X̄ 點 → calcAcfPacf
    const ref = hook.calcAcfPacf(hook.analyze({ ...hook.S, metric: "volume", group: "ALL" }).xs.pts.map((p) => p.v));
    assert.equal(ref.insufficient, false);
    const sum = txt(acf.querySelector("[data-testid=acf-summary]"));
    assert.ok(sum.startsWith(`${ref.n} 片板，Ljung-Box Q＝${fmt(ref.lbQ, 2)}`), sum);
    const bars = acf.querySelector("[data-testid=acf-bars]");
    assert.equal(Number(bars.dataset.bars), ref.acf.length);
    assert.equal(Number(bars.dataset.red), ref.acf.filter((v) => Math.abs(v) > ref.ci95).length, "超出信賴帶的落後期數");
    assert.equal(Number(acf.querySelector("[data-testid=pacf-bars]").dataset.red), ref.pacf.filter((v) => Math.abs(v) > ref.ci95).length);

    // Hotelling T²：三種維度都與現行版相同
    for (const dims of ["area,height", "volume,height", "volume,area,height"]) {
      const sel = d.querySelector("select[aria-label='T² 維度']");
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, "value").set;
      setter.call(sel, dims);
      sel.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
      const ds = dims.split(",");
      const r = hook.hotellingT2(hook.getT2BoardsData(hook.S.rows, ds), { dims: ds });
      await until(() => d.querySelector("select[aria-label='T² 維度']").value === dims, "換維度");
      if (r.rejected) {
        await until(() => txt(d.querySelector("[data-testid=t2-reason]")).includes(r.reason.slice(0, 10)), "未啟用原因 " + dims);
        continue;
      }
      const s = await until(() => { const e = d.querySelector("[data-testid=t2-summary]"); return e && e.textContent.includes(`維度 ${r.p} 個`) && e; }, "T² 摘要 " + dims);
      assert.match(s.textContent, new RegExp(`${r.m} 片板，UCL＝${fmt(r.uclPhase1, 3).replace(/[.,]/g, "\\$&")}`));
      const ch = d.querySelector("[data-testid=t2-chart]");
      assert.equal(Number(ch.dataset.points), r.pts.length);
      assert.equal(Number(ch.dataset.red), r.pts.filter((p) => p.ooc).length, "超過 UCL 的板數 " + dims);
    }
  } finally {
    dom.window.close();
    classic.window.close();
  }
});

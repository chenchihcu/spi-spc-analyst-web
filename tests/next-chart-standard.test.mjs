// 圖表精修標準（docs/chart-standard.md）可自動驗的條目：字級、色票對比、分類色盤、量寬後座標寬＝容器寬、
// 橫軸標籤不重疊不出界、參考線樣式。同一頁走完第 2、3、4 層，避免重複開頁（每開一頁約 2.5–5 秒）。
import { settled } from "./_wait.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import { textWidth, xLabels } from "../src/app/ticks.mts";

const html = fs.readFileSync(new URL("../src/next/index.html", import.meta.url), "utf8");
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const chartSel = /\.svgc|\.ctl|\.hist|svg\.bars|\.spark/;

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const x = lum(hex(a)), y = lum(hex(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// 明亮主題的值：light-dark(a, b) 取 a
const lightOf = (name, scope = ":root") => {
  const r = rules.find((x) => x.sel.startsWith(scope) && new RegExp(`${name}:`).test(x.body));
  const m = r && r.body.match(new RegExp(`${name}:(?:light-dark\\()?(#[0-9a-fA-F]{6})`));
  return m && m[1].toLowerCase();
};

test("標準 T1：圖表內文字不小於 12px（共用 token --chart-fs）", () => {
  const fsTok = Number(css.match(/--chart-fs:([\d.]+)px/)[1]);
  assert.ok(fsTok >= 12, `--chart-fs ${fsTok}px`);
  const sizes = (body) => [...body.matchAll(/font-size:\s*(?:([\d.]+)px|var\(--chart-fs\))/g)].map((m) => (m[1] ? Number(m[1]) : fsTok));
  const bad = rules.filter((r) => chartSel.test(r.sel)).flatMap((r) => sizes(r.body).map((px) => [r.sel, px])).filter(([, px]) => px < 12);
  assert.deepEqual(bad, [], "圖表文字字級 < 12px");
});

test("標準 C1、T3、C4：明亮主題的圖表色票對底色的對比", () => {
  const bg = lightOf("--bg");
  assert.equal(bg, "#faf9f5");
  const chartBlue = lightOf("--acc", ".svgc,.ctl,.hist,.legend,svg.bars");
  assert.ok(chartBlue, "圖表範圍重新宣告 --acc（資料系列藍）");
  assert.ok(ratio(chartBlue, bg) >= 4.5, `資料系列藍 ${chartBlue} 對比 ${ratio(chartBlue, bg).toFixed(2)}`);
  for (const t of ["--mute", "--ink", "--bad"]) {
    const c = lightOf(t);
    assert.ok(ratio(c, bg) >= 4.5, `${t} ${c} 當文字用，對比要 ≥ 4.5（實際 ${ratio(c, bg).toFixed(2)}）`);
  }
  // 長條與散點不得再用低不透明度把對比壓到 3:1 以下（密集散點的 .dense 例外）
  const body = (sel) => (rules.find((r) => r.sel === sel) || { body: "" }).body;
  assert.doesNotMatch(body(".svgc .bar"), /opacity/, "長條不透明");
  assert.doesNotMatch(body(".svgc .dot"), /opacity/, "一般散點不透明");
  // 回合比較 A 的灰色長條對比 ≥ 3:1
  const ba = rules.find((r) => r.sel.includes("svg.bars .ba")).body.match(/fill:(#[0-9a-f]{6})/i)[1];
  assert.ok(ratio(ba, bg) >= 3, `A 長條 ${ba} 對比 ${ratio(ba, bg).toFixed(2)}`);
});

test("標準 C3：界限＝紅虛線、參考線＝灰實線，線寬 1.5px", () => {
  const lim = rules.find((r) => r.sel === ".svgc .lim").body;
  assert.match(lim, /stroke:var\(--bad\)/);
  assert.match(lim, /stroke-dasharray/);
  assert.match(lim, /stroke-width:1\.5/);
  const ref = rules.find((r) => /\.svgc \.ref/.test(r.sel)).body;
  assert.match(ref, /stroke:var\(--mute\)/);
  assert.doesNotMatch(ref, /dasharray/);
  assert.match(rules.find((r) => r.sel === ".ctl .cl").body, /stroke:var\(--mute\)/, "管制圖中心線灰色");
});

test("標準 C5：分類色盤固定 7 色、不含紅，與文件一致", () => {
  const scope = rules.find((r) => r.sel.startsWith(".svgc,.ctl,.hist,.legend,svg.bars") && /--c1:/.test(r.body)).body;
  const pal = [1, 2, 3, 4, 5, 6, 7].map((k) => scope.match(new RegExp(`--c${k}:(#[0-9a-f]{6})`, "i"))[1].toLowerCase());
  assert.deepEqual(pal, ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2"]);
  const doc = fs.readFileSync(new URL("../docs/chart-standard.md", import.meta.url), "utf8");
  for (const c of pal) assert.ok(doc.includes(c), `文件列出 ${c}`);
  // 不含紅：色相不在紅色區（R 遠大於 G、B）
  for (const c of pal) { const [r, g, b] = hex(c); assert.ok(!(r > 200 && g < 110 && b < 110), `${c} 不是紅色`); }
  // 多變異圖、變異分解的 s0–s6 用同一套色盤
  for (let k = 0; k < 7; k++) assert.match(css, new RegExp(`\\.s${k}\\{background:${pal[k]}`, "i"), `.s${k} 用色盤第 ${k + 1} 色`);
});

test("標準 A5、T4：xLabels 第一個、最後一個都顯示，標籤不重疊也不出界", () => {
  for (const [n, w, lab] of [[25, 312, (i) => `B${String(i + 1).padStart(2, "0")}`], [60, 1072, (i) => `B${String(i + 1).padStart(3, "0")}`], [12, 312, (i) => ["U2 BGA 0.4mm", "QFN16 散熱墊", "C0402 電容"][i % 3]], [2, 312, (i) => (i ? "80 mm/s" : "40 mm/s")]]) {
    const L = 54, R = 12, labels = Array.from({ length: n }, (_, i) => lab(i));
    const xs = labels.map((_, i) => L + ((w - L - R) * i) / Math.max(1, n - 1));
    const out = xLabels(xs, labels, 2, w - 2);
    assert.equal(out[out.length - 1].i, n - 1, "最後一個一定顯示");
    if (n > 1) assert.equal(out[0].i, 0, "第一個一定顯示");
    for (let k = 0; k < out.length; k++) {
      const wd = textWidth(out[k].t);
      assert.ok(out[k].x - wd / 2 >= 2 - 1e-6 && out[k].x + wd / 2 <= w - 2 + 1e-6, `「${out[k].t}」出界`);
      if (k) assert.ok(out[k].x - wd / 2 >= out[k - 1].x + textWidth(out[k - 1].t) / 2 + 6 - 1e-6, `「${out[k - 1].t}」「${out[k].t}」重疊`);
    }
    if (n === 2) assert.deepEqual(out.map((o) => o.t), ["40 mm/s", "80 mm/s"], "點距寬時不截字");
  }
});

test("標準 S1：圖的座標寬＝容器寬（手機 340px），字不縮放；X 刻度不重疊不出界", async () => {
  const SIM = 340;
  const dom = new JSDOM(await renderNextHtml({ minify: false }), {
    runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true,
    beforeParse(w) {
      Object.defineProperty(w.HTMLElement.prototype, "clientWidth", { get() { return SIM; } });
      w.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe(el) { setTimeout(() => this.cb([{ target: el }]), 0); } unobserve() {} disconnect() {} };
    },
  });
  const w = dom.window, d = w.document;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, what, ms = 15000) { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); } }
  const btn = (t) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t));
  const step = (n) => [...d.querySelectorAll("button.step")].find((b) => b.textContent.trim().startsWith(n));
  const checked = new Set();
  const check = (where) => {
    const svgs = [...d.querySelectorAll("svg.svgc, svg.ctl, svg.hist, svg.bars")];
    for (const svg of svgs) {
      const vb = svg.getAttribute("viewBox").split(/\s+/).map(Number), W = vb[2];
      const host = svg.parentElement, cs = w.getComputedStyle(host);
      const inner = SIM - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      const id = svg.getAttribute("data-testid") || svg.getAttribute("aria-label");
      assert.equal(W, Math.max(240, Math.round(inner)), `${where} ${id}：座標寬 ${W} 應等於容器寬 ${inner}`);
      assert.equal(Number(svg.dataset.w), W, `${where} ${id}：data-w`);
      // 底部刻度（同一列）不重疊、不出界
      const ticks = [...svg.querySelectorAll("text")].filter((t) => !t.getAttribute("transform") && (t.classList.contains("tick") || t.closest(".xl")) && t.getAttribute("text-anchor") === "middle" && Number(t.getAttribute("y")) > vb[3] - 45);
      const rows = new Map();
      for (const t of ticks) { const y = t.getAttribute("y"); rows.set(y, [...(rows.get(y) || []), t]); }
      for (const row of rows.values()) {
        const boxes = row.map((t) => { const x = Number(t.getAttribute("x")), tw = textWidth(t.textContent); return [x - tw / 2, x + tw / 2, t.textContent]; }).sort((a, b) => a[0] - b[0]);
        for (let k = 0; k < boxes.length; k++) {
          assert.ok(boxes[k][0] >= -0.5 && boxes[k][1] <= W + 0.5, `${where} ${id}：刻度「${boxes[k][2]}」出界`);
          if (k) assert.ok(boxes[k][0] >= boxes[k - 1][1] + 2, `${where} ${id}：刻度「${boxes[k - 1][2]}」「${boxes[k][2]}」重疊`);
        }
      }
      checked.add(id);
    }
  };
  try {
    (await until(() => btn("載入範例資料"), "載入頁")).click();
    (await until(() => btn("填入範例值"), "範例")).click();
    await until(() => btn("③ 開始分析") && !btn("③ 開始分析").disabled, "必填");
    btn("③ 開始分析").click();
    await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    step("2 ").click();
    await until(() => d.querySelector("[data-testid=ctl-second]") && d.querySelector("[data-testid=t2-chart]"), "第 2 層");
    await settled(d.defaultView);
    check("第 2 層");
    step("4 ").click();
    await until(() => d.querySelector("[data-testid=multivari]") && d.querySelector("[data-testid=bull-chart]"), "第 4 層");
    await settled(d.defaultView);
    check("第 4 層");
    for (const id of ["ctl-main", "ctl-second", "hist", "box-chart", "padcpk-chart", "roll-chart", "t2-chart", "multivari", "bull-chart", "scatter-ha-chart"]) assert.ok(checked.has(id), `檢查到 ${id}`);
  } finally {
    w.close();
  }
});

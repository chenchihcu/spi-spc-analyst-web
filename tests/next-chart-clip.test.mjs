// 圖表文字不被切掉、不互相蓋住（docs/chart-standard.md T4）：以最窄的圖寬（240px）與桌機寬（1072px）開新版面，
// 走過盤點時有問題的圖（製程能力四象限、直方圖、焊墊 Cpk 排行、雷達圖、面積比 × 轉移效率、開孔建議），
// 檢查每段文字的估計外框都在圖框內，參考線名稱、數值標籤、刻度不互相重疊。盤點見 chart-review/圖表截斷盤點.md。
import { settled } from "./_wait.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import { scatterXTicks, textWidth } from "../src/app/ticks.mts";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (root, t) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t));

/** 文字的估計外框（12px 字）：依 text-anchor；只處理無 transform 與 rotate(-90 x y) 兩種（新版面圖表只用這兩種） */
function textBox(t) {
  const x = Number(t.getAttribute("x")), y = Number(t.getAttribute("y")), tw = textWidth(t.textContent);
  const an = t.getAttribute("text-anchor") || "start";
  const x0 = an === "middle" ? x - tw / 2 : an === "end" ? x - tw : x;
  const tf = t.getAttribute("transform");
  if (!tf) return [x0, y - 10, x0 + tw, y + 3];
  const m = tf.match(/rotate\(-90 ([-\d.]+) ([-\d.]+)\)/);
  if (!m) return null;
  const cx = Number(m[1]), cy = Number(m[2]);
  // 逆時針轉 90°：(px, py) → (cx + (py - cy), cy - (px - cx))
  const pts = [[x0, y - 10], [x0 + tw, y + 3]].map(([px, py]) => [cx + (py - cy), cy - (px - cx)]);
  return [Math.min(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1]), Math.max(pts[0][0], pts[1][0]), Math.max(pts[0][1], pts[1][1])];
}
const overlap = (a, b, gap = 0) => a[0] < b[2] + gap && b[0] < a[2] + gap && a[1] < b[3] && b[1] < a[3];
// 文字互相重疊用字身（大寫與數字約 9px 高、無下伸），避免上下兩列刻度只因估計的行高碰到 1px 就算重疊
const ink = (b) => b && [b[0], b[1] + 1, b[2], b[3] - 1];

function checkSvg(svg, where) {
  const [X0, Y0, W, H] = svg.getAttribute("viewBox").split(/\s+/).map(Number);
  const id = svg.getAttribute("data-testid");
  const texts = [...svg.querySelectorAll("text")].filter((t) => t.textContent.trim());
  for (const t of texts) {
    const b = textBox(t);
    if (!b) continue;
    assert.ok(b[0] >= X0 - 0.5 && b[2] <= X0 + W + 0.5 && b[1] >= Y0 - 0.5 && b[3] <= Y0 + H + 0.5, `${where} ${id}：「${t.textContent}」超出圖框（${b.map((v) => v.toFixed(1)).join(", ")}；圖寬 ${W}）`);
  }
  // 參考線名稱、數值標籤、點名、刻度互相不重疊（同一張圖）
  const named = texts.filter((t) => /\b(rlab|vlab|tick|plab)\b/.test(t.getAttribute("class") || "") || t.closest(".spec,.tgt"));
  for (let i = 0; i < named.length; i++) {
    for (let j = i + 1; j < named.length; j++) {
      const a = ink(textBox(named[i])), b = ink(textBox(named[j]));
      if (a && b) assert.ok(!overlap(a, b), `${where} ${id}：「${named[i].textContent}」與「${named[j].textContent}」重疊`);
    }
  }
  // 參考線名稱不壓在長條上；只有左右兩端都會壓到（每根長條都跨過這條線）時，才容許維持右端（底色光暈），見盤點檔
  const bars = [...svg.querySelectorAll("rect[data-lab]")].map((r) => [Number(r.getAttribute("x")), Number(r.getAttribute("y")), Number(r.getAttribute("x")) + Number(r.getAttribute("width")), Number(r.getAttribute("y")) + Number(r.getAttribute("height")), r.getAttribute("data-lab")]);
  if (bars.length) {
    const plotL = Math.min(...bars.map((b) => b[0])), plotR = Math.max(...bars.map((b) => b[2]));
    for (const t of texts.filter((t) => /\brlab\b/.test(t.getAttribute("class") || ""))) {
      const b = textBox(t), tw = b[2] - b[0];
      const on = bars.find((r) => overlap(b, r));
      if (!on) continue;
      const other = b[0] > (plotL + plotR) / 2 ? [plotL - 4, b[1], plotL - 4 + tw, b[3]] : [plotR + 4 - tw, b[1], plotR + 4, b[3]];
      assert.ok(bars.some((r) => overlap(other, r)), `${where} ${id}：「${t.textContent}」壓在長條 ${on[4]} 上，另一端其實放得下`);
    }
  }
}

test("scatterXTicks：靠邊對齊後撞到前一個刻度時略過前一個，最後一個保留", () => {
  const ticks = [0.8, 1, 1.2, 1.4, 1.6, 1.8].map((v, i) => ({ x: 70 + i * 30, t: v.toFixed(1) }));
  const out = scatterXTicks(ticks, 70, 228 - 0);
  assert.equal(out[out.length - 1].t, "1.8", "最後一個保留");
  for (let k = 1; k < out.length; k++) assert.ok(out[k].x0 >= out[k - 1].x1 + 6, `「${out[k - 1].t}」「${out[k].t}」重疊`);
  assert.equal(out[0].t, "0.8", "第一個保留");
});

for (const SIM of [268, 1100]) {
  test(`圖寬 ${SIM - 28}px：盤點出的 6 張圖文字不出界、不重疊`, async () => {
    const dom = new JSDOM(await renderNextHtml({ minify: false }), {
      runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true,
      beforeParse(w) {
        Object.defineProperty(w.HTMLElement.prototype, "clientWidth", { get() { return SIM; } });
        w.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe(el) { setTimeout(() => this.cb([{ target: el }]), 0); } unobserve() {} disconnect() {} };
      },
    });
    const w = dom.window, d = w.document;
    const q = (id) => d.querySelector(`[data-testid=${id}]`);
    const tab = (label) => [...d.querySelectorAll("[role=tab]")].find((b) => b.textContent.trim() === label);
    const setSelect = (sel, v) => { Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(sel, v); sel.dispatchEvent(new w.Event("change", { bubbles: true })); };
    const seen = new Set();
    const check = (where, ids) => { for (const id of ids) { const s = q(id); assert.ok(s, `${where}：有 ${id}`); checkSvg(s, where); seen.add(id); } };
    try {
      (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
      (await until(() => btn(d, "填入範例值"), "範例")).click();
      await until(() => !btn(d, "③ 開始分析").disabled, "必填");
      btn(d, "③ 開始分析").click();
      await until(() => q("headline"), "第 1 層");
      btn(d, "2 單項分析").click();
      await until(() => q("ctl-main"), "第 2 層");
      for (const m of ["體積", "面積", "X 偏移", "Y 偏移"]) {
        tab(m).click();
        await settled(d.defaultView);
        check(`2 單項·${m}`, ["hist", "padcpk-chart", "cacp-chart"]);
      }
      btn(d, "4 關聯分析").click();
      await until(() => q("ar-chart") && q("rel-chart"), "第 4 層");
      await settled(d.defaultView);
      check("4 關聯", ["ar-chart"]);
      const kind = [...d.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === "radar"));
      setSelect(kind, "radar");
      await until(() => q("rel-chart") && q("rel-chart").querySelector("polygon.refpoly"), "雷達圖");
      await settled(d.defaultView);
      check("4 關聯·雷達圖", ["rel-chart"]);
      btn(d, "比較與報告").click();
      (await until(() => tab("開孔建議"), "開孔建議分頁")).click();
      await until(() => q("dfm-chart"), "開孔建議圖");
      await settled(d.defaultView);
      check("開孔建議", ["dfm-chart"]);
      assert.deepEqual([...seen].sort(), ["ar-chart", "cacp-chart", "dfm-chart", "hist", "padcpk-chart", "rel-chart"]);
    } finally {
      w.close();
    }
  });
}

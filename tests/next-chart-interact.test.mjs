// 圖表互動（docs/chart-standard.md 第 9 節）：即時提示、點選開到細節等。同一頁走完，避免重複開頁（每開一頁約 2.5–5 秒）。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (root, txt) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));

// jsdom 沒有 PointerEvent：用 MouseEvent 帶事件名稱，pointerType 另外掛上
function pointer(win, el, type, kind = "mouse", x = 100, y = 100, related = null) {
  const e = new win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, relatedTarget: related });
  Object.defineProperty(e, "pointerType", { value: kind });
  el.dispatchEvent(e);
}

let dom, d, win;
test.before(async () => {
  dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true });
  win = dom.window;
  d = win.document;
  (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
  (await until(() => btn(d, "填入範例值"), "範例")).click();
  await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
  btn(d, "③ 開始分析").click();
  await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
  btn(d, "2 單項分析").click();
  await until(() => d.querySelector("[data-testid=ctl-main] circle"), "管制圖");
});
test.after(() => dom && dom.window.close());

test("項目 1：圖上不再用原生 <title>，點與長條都帶即時提示文字", async () => {
  const svgs = [...d.querySelectorAll("svg")];
  assert.ok(svgs.length > 5, "第 2 層有多張圖");
  assert.equal(d.querySelectorAll("svg title").length, 0, "原生 <title> 已改成 data-tip");
  const pts = [...d.querySelectorAll("[data-testid=ctl-main] circle")];
  assert.ok(pts.length > 0 && pts.every((c) => c.getAttribute("data-tip")), "管制圖每點都有提示");
});

test("項目 1：滑鼠移上去立刻顯示板號、數值、界限；判異點列出規則；移開就收起", async () => {
  const pts = [...d.querySelectorAll("[data-testid=ctl-main] circle")];
  const p = pts.find((c) => c.classList.contains("flag")) || pts[0];
  pointer(win, p, "pointerover");
  const tip = await until(() => d.querySelector("[data-testid=chart-tip]"), "提示出現");
  const lines = [...tip.children].map((n) => n.textContent);
  assert.equal(lines[0], p.getAttribute("data-lab"), "第一行是板號");
  assert.ok(lines.some((l) => /UCL/.test(l)), "有管制界限：" + lines.join(" | "));
  if (p.classList.contains("flag")) assert.ok(lines.some((l) => /^判異/.test(l)), "判異點標明判異");
  assert.equal(tip.getAttribute("role"), "tooltip");
  // 移到圖的空白處：收起
  pointer(win, p.ownerSVGElement, "pointerover");
  await until(() => !d.querySelector("[data-testid=chart-tip]"), "移開收起");
});

test("項目 1：觸控點一下顯示並停住，點別處或按 Esc 收起", async () => {
  const bar = d.querySelector("[data-testid=acf-bars] rect[data-tip]");
  assert.ok(bar, "自相關長條有提示");
  pointer(win, bar, "pointerdown", "touch");
  const tip = await until(() => d.querySelector("[data-testid=chart-tip]"), "觸控顯示");
  assert.match(tip.textContent, /自相關/);
  // 觸控之後的滑鼠移動事件不會把它收起
  pointer(win, d.body, "pointerover", "touch");
  assert.ok(d.querySelector("[data-testid=chart-tip]"), "觸控提示停住");
  pointer(win, d.body, "pointerdown", "touch");
  await until(() => !d.querySelector("[data-testid=chart-tip]"), "點別處收起");
  pointer(win, bar, "pointerdown", "touch");
  await until(() => d.querySelector("[data-testid=chart-tip]"), "再顯示");
  d.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await until(() => !d.querySelector("[data-testid=chart-tip]"), "Esc 收起");
});

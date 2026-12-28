// 健檢 M14：可互動的圖表元素，讀屏器讀得到、鍵盤操作得了。
// role="img" 底下不能有可聚焦的子元素（讀屏器會把整張圖當一張圖片，裡面的按鈕讀不到）；
// 圖裡可聚焦的元素都要有 role 與 aria-label；板面位置圖的方塊可用 Tab 移到、Enter 選取。
import { settled } from "./_wait.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));

function auditSvgs(d, where) {
  for (const svg of d.querySelectorAll("svg")) {
    const focusables = [...svg.querySelectorAll("[tabindex]")];
    if (svg.getAttribute("role") === "img") assert.equal(focusables.length, 0, `${where}：${svg.getAttribute("data-testid") || svg.getAttribute("class")} 是 role=img 卻有 ${focusables.length} 個可聚焦子元素`);
    for (const el of focusables) {
      assert.ok(el.getAttribute("role"), `${where}：可聚焦的 ${el.tagName} 缺 role`);
      assert.ok((el.getAttribute("aria-label") || "").trim(), `${where}：可聚焦的 ${el.tagName} 缺 aria-label`);
    }
  }
}

test("四層畫面的圖：role=img 不含可聚焦元素、可聚焦元素有 role 與名稱；板面位置圖可用鍵盤選取", async () => {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true });
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
    (await until(() => btn(d, "填入範例值"), "範例")).click();
    await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
    btn(d, "③ 開始分析").click();
    await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    auditSvgs(d, "1 總覽");
    btn(d, "2 單項分析").click();
    await until(() => d.querySelector("[data-testid=hist]"), "直方圖");
    auditSvgs(d, "2 單項分析");
    const bar = d.querySelector("[data-testid=hist] rect[tabindex]");
    assert.ok(bar, "直方圖長條可聚焦");
    assert.equal(d.querySelector("[data-testid=hist]").getAttribute("role"), "group");
    btn(d, "3 板與焊墊細節").click();
    const map = await until(() => d.querySelector("[data-testid=bmap]"), "板面位置圖");
    auditSvgs(d, "3 板與焊墊細節");
    assert.equal(map.getAttribute("role"), "group");
    const spot = map.querySelector(".spot");
    assert.equal(spot.getAttribute("tabindex"), "0");
    assert.equal(spot.getAttribute("role"), "button");
    assert.match(spot.getAttribute("aria-label"), new RegExp(spot.getAttribute("data-key")));
    spot.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await until(() => { const s = d.querySelector(`[data-testid=bmap] .spot[data-key="${spot.getAttribute("data-key")}"]`); return s && s.classList.contains("on") && s.getAttribute("aria-pressed") === "true"; }, "Enter 選取位置");
    btn(d, "4 關聯分析").click();
    await settled(w);
    auditSvgs(d, "4 關聯分析");
    btn(d, "3D 錫膏模擬").click();
    const topBtn = await until(() => d.querySelector("[data-testid=sim3d-top] tbody button"), "3D 零件清單");
    topBtn.click();
    await until(() => d.querySelector("[data-testid=sim3d-ranges]"), "3D 零件特寫");
    auditSvgs(d, "3D 錫膏模擬");
    btn(d, "靠近看焊墊").click();
    await until(() => d.querySelector("[data-testid=sim3d-prof]") || d.querySelector("[data-testid=sim3d-def]"), "焊墊錫膏");
    const defBtn = d.querySelector("[data-testid=sim3d-def] tbody button");
    if (defBtn) defBtn.click();
    await settled(w);
    auditSvgs(d, "3D 錫膏模擬（焊墊錫膏）");
  } finally {
    w.close();
  }
});

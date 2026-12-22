// 健檢 M13：3D 錫膏模擬第一次載入失敗時，不能一直顯示「載入 3D 元件中…」。
// 要顯示原因與「重試」；重試成功後回到正常畫面（jsdom 沒有 WebGL，照常顯示「無法啟用 WebGL」的說明）。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));

test("3D 第一次載入失敗：顯示原因與重試，不卡在載入中；重試後恢復", async () => {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true });
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
    (await until(() => btn(d, "填入範例值"), "範例")).click();
    await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
    btn(d, "③ 開始分析").click();
    await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    btn(d, "3 板與焊墊細節").click();
    // 讓 3D 繪圖在讀取 window.THREE 時丟錯，模擬元件載入或初始化失敗
    let broken = true;
    Object.defineProperty(w, "THREE", { configurable: true, get() { if (broken) throw new Error("3D 元件載入失敗（測試）"); return undefined; } });
    (await until(() => d.querySelector("[data-testid=sim3d-open]"), "3D 卡")).click();
    const err = await until(() => d.querySelector("[data-testid=sim3d-err]"), "錯誤訊息");
    assert.match(err.textContent, /3D 元件載入失敗（測試）/);
    assert.ok(![...d.querySelectorAll("[data-testid=sim3d] p")].some((p) => p.textContent === "載入 3D 元件中…"), "不再顯示載入中");
    broken = false;
    btn(err, "重試").click();
    await until(() => !d.querySelector("[data-testid=sim3d-err]"), "重試後錯誤收起");
    await until(() => d.querySelector("#view3d") && /無法啟用 WebGL/.test(d.querySelector("#view3d").textContent), "回到正常的沒有 WebGL 說明");
  } finally {
    w.close();
  }
});

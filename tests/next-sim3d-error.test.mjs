// 健檢 M13：3D 錫膏模擬第一次載入失敗時，不能一直顯示「載入 3D 元件中…」。
// 要顯示原因與「重試」；重試成功後回到正常畫面（jsdom 沒有 WebGL，照常顯示「無法啟用 WebGL」的說明）。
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

test("3D 第一次載入失敗：顯示原因與重試，不卡在載入中；重試後恢復", async () => {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true });
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
    (await until(() => btn(d, "填入範例值"), "範例")).click();
    await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
    btn(d, "③ 開始分析").click();
    await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    // 3 板與焊墊細節不再內嵌 3D 卡片，只保留跳轉按鈕
    btn(d, "3 板與焊墊細節").click();
    await until(() => d.querySelector("[data-testid=bmap]"), "第 3 層");
    assert.equal(d.querySelector("[data-testid=sim3d]"), null, "細節頁不再重複顯示 3D 卡片");
    assert.ok(d.querySelector("[data-testid=detail-open-3d]"), "細節頁提供在 3D 檢視按鈕");
    // 讓 3D 繪圖在讀取 window.THREE 時丟錯，模擬元件載入或初始化失敗
    let broken = true;
    Object.defineProperty(w, "THREE", { configurable: true, get() { if (broken) throw new Error("3D 元件載入失敗（測試）"); return undefined; } });
    btn(d, "3D 錫膏模擬").click();
    const err = await until(() => d.querySelector("[data-testid=sim3d-err]"), "錯誤訊息");
    assert.match(err.textContent, /3D 元件載入失敗（測試）/);
    assert.ok(![...d.querySelectorAll("[data-testid=sim3d] p")].some((p) => p.textContent === "載入 3D 元件中…"), "不再顯示載入中");
    broken = false;
    btn(err, "重試").click();
    await until(() => !d.querySelector("[data-testid=sim3d-err]"), "重試後錯誤收起");
    const v3 = await until(() => d.querySelector("#view3d") && /無法啟用 WebGL/.test(d.querySelector("#view3d").textContent) && d.querySelector("#view3d"), "回到正常的沒有 WebGL 說明");
    assert.match(v3.textContent, /3 板與焊墊細節/, "降級提示指向 3 板與焊墊細節");
    assert.doesNotMatch(d.querySelector("[data-testid=sim3d-hint]").textContent, /板面位置圖/, "提示文案不再提同頁板面位置圖");
  } finally {
    w.close();
  }
});

test("3D 獨立分頁：一段板序不被重置、項目同步、ScopeBar 篩選與無座標降級", async () => {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true });
  const w = dom.window, d = w.document;
  const seg = (g, t) => [...d.querySelectorAll(`[data-testid=sim3d] [role=group][aria-label="${g}"] button`)].find((b) => b.textContent.startsWith(t));
  try {
    (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
    (await until(() => btn(d, "填入範例值"), "範例")).click();
    await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
    btn(d, "③ 開始分析").click();
    await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    btn(d, "3D 錫膏模擬").click();
    await until(() => d.querySelector("[data-testid=sim3d-top]"), "3D 零件清單");
    // 切換「一段板序」不應被 useEffect 重置回全部平均
    seg("資料", "一段板序").click();
    await until(() => d.querySelector("select[aria-label='板序起點']"), "板序起點");
    assert.equal(seg("資料", "一段板序").getAttribute("aria-pressed"), "true", "維持一段板序狀態");
    // 切換地形量測項目（高度）應同步回 App（切到細節頁也維持高度）
    seg("項目", "高度").click();
    btn(d, "3 板與焊墊細節").click();
    const hTab = await until(() => [...d.querySelectorAll("[role=tab]")].find((b) => b.textContent.trim() === "高度"), "高度頁籤");
    assert.equal(hTab.getAttribute("aria-selected"), "true", "量測項目同步回細節頁");
    // ScopeBar 切換單一元件群組後切回 3D，清單應隨範圍過濾
    const gSel = d.querySelector(".scope select");
    const targetGroup = [...gSel.options].find((o) => o.value !== "ALL").value;
    gSel.value = targetGroup;
    gSel.dispatchEvent(new w.Event("change", { bubbles: true }));
    btn(d, "3D 錫膏模擬").click();
    await until(() => {
      const rows = [...d.querySelectorAll("[data-testid=sim3d-top] tbody tr")];
      return rows.length > 0 && rows.every((tr) => tr.children[4].textContent === targetGroup);
    }, "3D 隨 ScopeBar 過濾為單一群組");
  } finally {
    w.close();
  }
});

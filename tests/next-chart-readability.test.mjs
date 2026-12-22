// 圖表可讀性審查（2026-12-21）：圖上的標記與文字結論要和數字一致，讀者才能自己判讀。
// 同一頁走完第 2、3、4 層，避免重複開頁（每開一頁約 2.5–5 秒）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (root, t) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t));
const txt = (el) => (el ? el.textContent : "");
// 頁首步驟按鈕：只比對開頭的數字，步驟改名後仍適用
const step = (root, n) => [...root.querySelectorAll("button.step")].find((b) => b.textContent.trim().startsWith(n));

test("圖表可讀性：越界點標紅、參考線標名稱、結論文字與數字一致", async () => {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true });
  const w = dom.window, d = w.document;
  const q = (id) => d.querySelector(`[data-testid=${id}]`);
  const setSel = async (sel, v) => {
    Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(sel, v);
    sel.dispatchEvent(new w.Event("change", { bubbles: true }));
    await until(() => sel.value === v, "選單 " + v);
  };
  try {
    (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
    (await until(() => btn(d, "填入範例值"), "範例")).click();
    await until(() => btn(d, "③ 開始分析") && !btn(d, "③ 開始分析").disabled, "必填");
    btn(d, "③ 開始分析").click();
    await until(() => q("headline"), "第 1 層");

    // 第 2 層：S 圖超出 UCL 的板要標紅（範例資料 B13 的板內標準差超出上限）
    step(d, "2 ").click();
    const second = await until(() => q("ctl-second"), "S 圖");
    const lim = (svg, k) => Number(svg.querySelectorAll("path.lim")[k].getAttribute("d").split("L")[0].split(",")[1]);
    const sOut = [...second.querySelectorAll("circle")].filter((c) => Number(c.getAttribute("cy")) < lim(second, 0) - 0.5);
    assert.ok(sOut.length >= 1, "範例資料的 S 圖有點在 UCL 之上");
    assert.ok(sOut.every((c) => c.classList.contains("flag")), "S 圖超出 UCL 的點都標紅");
    assert.match(txt(second.closest(".card").querySelector(".legend")), /S 圖超出界限 \d+ 點/);
    // 管制界限的標字不被左邊界切掉：右端（text-anchor end）落在左邊界內、字串前面留得下「UCL 」
    const ucl = [...second.querySelectorAll("text")].find((t) => t.textContent.startsWith("UCL "));
    assert.ok(Number(ucl.getAttribute("x")) >= 70, "左邊界放得下 UCL 標字");

    // CUSUM：判異點畫在真正越界的那條線（C− 向下累積），圖例寫出兩條線
    const chartSel = [...d.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith("管制圖")).querySelector("select");
    await setSel(chartSel, "cusum");
    const cu = await until(() => { const s = q("ctl-main"); return s && /CUSUM/.test(s.getAttribute("aria-label")) && s; }, "CUSUM 圖");
    const hY = lim(cu, 0);
    const flags = [...cu.querySelectorAll("circle.flag")];
    assert.ok(flags.length >= 1, "範例資料 CUSUM 有判異點");
    for (const c of flags) assert.ok(Number(c.getAttribute("cy")) <= hY + 0.5, "判異點落在 h 線上或之上");
    assert.match(txt(cu.closest(".card").querySelector(".legend")), /C\+（向上累積）.*C−（向下累積）/);
    await setSel(chartSel, "xbars");

    // 盒鬚圖畫出規格線並標字
    const box = await until(() => q("box-chart"), "盒鬚圖");
    assert.ok([...box.querySelectorAll("text.rlab")].some((t) => t.textContent.startsWith("LSL ")), "盒鬚圖標 LSL");
    assert.ok([...box.querySelectorAll("text.rlab")].some((t) => t.textContent.startsWith("USL ")), "盒鬚圖標 USL");

    // 焊墊 Cpk 排行：1.00、1.33 參考線即使高於全部長條也要畫進來並標字
    const pc = q("padcpk-chart");
    assert.deepEqual([...pc.querySelectorAll("text.rlab")].map((t) => t.textContent), ["下限 1.00", "目標 1.33"]);

    // 自相關：p < 0.05 時不能寫「沒有顯著自相關」
    const acf = txt(q("acf-summary"));
    const p = /p < 0\.001/.test(acf) ? 0 : Number((acf.match(/p ＝([\d.]+)/) || [])[1]);
    if (p < 0.05) assert.ok(!acf.includes("沒有顯著自相關"), acf);
    else assert.ok(!acf.includes("有顯著自相關"), acf);

    // 滑動 Cpk：低於 1.00 的視窗數要寫進結論
    const roll = q("roll-chart");
    const nPts = Number(roll.dataset.points), nRed = Number(roll.dataset.red);
    const lvl = txt(q("roll-level"));
    if (nRed === nPts) assert.ok(lvl.startsWith(`全部 ${nPts} 個視窗的 Cpk 都低於 1.00`), lvl);
    else if (nRed > 0) assert.ok(lvl.includes(`中 ${nRed} 個低於 1.00`), lvl);

    // 四象限：每個點旁標群組名稱
    const cacp = q("cacp-chart");
    assert.equal(cacp.querySelectorAll("text.plab").length, Number(cacp.dataset.points), "每個群組點都有名稱");
    assert.ok([...cacp.querySelectorAll("text.rlab")].some((t) => t.textContent === "Cp 1.33"));

    // T²：資料全為非負，刻度不出現負數
    const t2 = q("t2-chart");
    if (t2) assert.ok(![...t2.querySelectorAll("text.tick")].some((t) => t.textContent.trim().startsWith("-")), "T² 刻度沒有負數");

    // 第 3 層：分層量測分布畫出規格線
    step(d, "3 ").click();
    const dbox = await until(() => q("diag-box-chart"), "分層量測分布");
    assert.ok([...dbox.querySelectorAll("text.rlab")].some((t) => t.textContent.startsWith("LSL ")), "分層盒鬚圖標 LSL");

    // 第 4 層：多個元件群組、位置差異顯著時提醒位置效應可能來自群組配置
    step(d, "4 ").click();
    const fac = await until(() => q("factors"), "分層比較");
    const posSig = [...fac.querySelectorAll("tr[data-factor^=pos]")].some((tr) => tr.textContent.includes("差異顯著"));
    if (posSig) assert.match(txt(q("pos-confound")), /元件群組間占總變異 [\d.]+ %/);

    // 雷達圖：圖例逐條標色，並有白話結論
    const kindSel = [...d.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith("圖型")).querySelector("select");
    await setSel(kindSel, "radar");
    const spread = await until(() => q("radar-spread"), "雷達圖結論");
    assert.ok(/100% ± [\d.]+%|離 100% 最遠/.test(txt(spread)), txt(spread));
    assert.ok(spread.parentElement.querySelectorAll(".legend .sw").length >= 1, "雷達圖圖例有色塊");
  } finally {
    w.close();
  }
});

test("圖表內資料系列改用藍色，與介面強調色分開；圖說的「藍」對得上", () => {
  const html = fs.readFileSync(new URL("../src/next/index.html", import.meta.url), "utf8");
  const m = html.match(/\.svgc,\.ctl,\.hist,\.legend,svg\.bars(?:,\.spark)?\{--acc:light-dark\((#[0-9a-f]{6}),(#[0-9a-f]{6})\)/i);
  assert.ok(m, "圖表範圍重新宣告 --acc");
  // 藍色：藍色分量明顯大於紅色分量（明亮、深色主題都是）
  for (const hex of [m[1], m[2]]) {
    const r = parseInt(hex.slice(1, 3), 16), b = parseInt(hex.slice(5, 7), 16);
    assert.ok(b > r + 40, `${hex} 應為藍色`);
  }
});

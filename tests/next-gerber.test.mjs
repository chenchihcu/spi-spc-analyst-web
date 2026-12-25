// 新版面「鋼板設定 → 板面圖檔」：已登錄的圖檔要按了才套用；套用後開孔表、資料說明與板面位置圖跟著改，移除後回到原樣。
import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { createHash, webcrypto } from "node:crypto";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import { createCloudHarness, installBrowserCloud } from "./_cloud-harness.mjs";

const until = async (fn, what, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await new Promise((r) => setTimeout(r, 20)); } };
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
const field = (d, label) => [...d.querySelectorAll(".form .field")].find((l) => l.querySelector("span").textContent.startsWith(label)).querySelector("input");
const setVal = (w, input, v) => { input.focus(); Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(input, v); input.dispatchEvent(new w.Event("input", { bubbles: true })); input.blur(); };
const choose = (w, input, name, u8) => { Object.defineProperty(input, "files", { configurable: true, value: [{ name, arrayBuffer: async () => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length) }] }); input.dispatchEvent(new w.Event("change", { bubbles: true })); };
const enc = (s) => new TextEncoder().encode(s);

const PARTS = Array.from({ length: 24 }, (_, i) => ({ ref: `R${i + 1}`, x: 5 + (i % 6) * 6.3 + (i >> 2) * 0.3, y: 4 + Math.floor(i / 6) * 5.7 }));
const csv = () => { const L = ["Board,Component,PAD ID,X(mm),Y(mm),Volume(%),Height(um),Area(%)"]; for (let b = 1; b <= 6; b++) for (const p of PARTS) for (const k of [0, 1]) L.push(`B${b},${p.ref},${p.ref}-${k + 1},${(p.x + (k ? 0.5 : -0.5)).toFixed(3)},${p.y.toFixed(3)},${(100 + 8 * Math.sin(b * 3 + k * 5 + p.x)).toFixed(2)},${(120 + b).toFixed(1)},99`); return enc(L.join("\n") + "\n"); };
const gerber = () => { const n = (v) => String(Math.round(v * 1e6)); return enc(["%TF.FileFunction,Paste,Top*%", "%FSLAX46Y46*%", "%MOMM*%", "%ADD10R,0.5X0.6*%", "G01*", "D10*", ...PARTS.flatMap((p) => [-0.5, 0.5].map((dx) => `X${n(p.x + dx)}Y${n(p.y)}D03*`)), "M02*"].join("\n")); };

async function open(fetchImpl, { url = "https://preview.test/", file = csv(), cloud = null, before = null } = {}) {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url, pretendToBeVisual: true, beforeParse(w) { Object.assign(w, { TextDecoder, Response, DecompressionStream, Blob }); Object.defineProperty(w, "crypto", { configurable: true, value: webcrypto }); if (cloud) { installBrowserCloud(w, cloud); w.ReadableStream = ReadableStream; } if (fetchImpl) w.fetch = fetchImpl; } });
  const w = dom.window, d = w.document;
  if (before) await before(w, d);
  choose(w, await until(() => d.querySelector("input[aria-label='選擇 SPI 量測檔']"), "檔案欄"), "a_TOP.csv", file);
  await until(() => d.querySelector(".readout"), "讀取結果");
  for (const [k, v] of [["產品料號", "P1"], ["版次", "A"], ["面別", "TOP"], ["自訂工單號碼", "W1"], ["鋼板厚度", "120"]]) setVal(w, field(d, k), v);
  return { dom, w, d };
}
const src = (d) => d.querySelector("[data-testid=aperture-table] tbody tr").textContent;

test("這次選的 Gerber 檔：套用 → 開孔表與位置圖改變；移除 → 回到原樣", async () => {
  const { dom, w, d } = await open();
  try {
    (await until(() => d.querySelector("[data-testid=open-stencil]"), "鋼板設定")).click();
    const card = await until(() => d.querySelector("[data-testid=gerber-card]"), "板面圖檔卡");
    const before = src(d);
    assert.ok(!/鋼板檔/.test(before));
    choose(w, card.querySelector("input[type=file]"), "bad.gtp", enc("not a gerber"));
    await until(() => card.querySelector(".err"), "不是 Gerber 要說明");
    assert.equal(card.querySelector("[data-testid=gerber-apply-file]"), null);
    choose(w, card.querySelector("input[type=file]"), "p.gtp", gerber());
    (await until(() => card.querySelector("[data-testid=gerber-apply-file]"), "套用鍵")).click();
    await until(() => card.querySelector("[data-testid=gerber-status]"), "已套用");
    assert.match(card.querySelector("[data-testid=gerber-apertures]").textContent, /24 顆零件/);
    assert.match(src(d), /鋼板檔/);
    btn(d, "關閉").click();
    btn(d, "③ 開始分析").click();
    await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    btn(d, "3 板與焊墊細節").click();
    const g = await until(() => d.querySelector("[data-testid=bmap-gerber]"), "位置圖的實際焊墊");
    assert.equal(g.getAttribute("data-pads"), "48");
    assert.ok(!/NaN|Infinity/.test(g.innerHTML));
    if (process.env.DUMP) globalThis.dump1 = d.querySelector(".bmap").outerHTML;
    const zoom = () => Number(d.querySelector(".bmap").getAttribute("data-zoom"));
    for (const z of [1.5, 2.5]) { d.querySelector("[aria-label=放大]").click(); await until(() => zoom() > z, "放大到 " + z); }
    if (process.env.DUMP) (await import("node:fs")).writeFileSync(process.env.DUMP, JSON.stringify([globalThis.dump1, d.querySelector(".bmap").outerHTML]));
    d.querySelector("[data-testid=bmap-pads]").click();
    await until(() => !d.querySelector("[data-testid=bmap-gerber]"), "可以關掉");
    btn(d, "載入資料").click();
    (await until(() => d.querySelector("[data-testid=open-stencil]"), "鋼板設定")).click();
    (await until(() => d.querySelector("[data-testid=gerber-off]"), "移除鍵")).click();
    await until(() => !d.querySelector("[data-testid=gerber-status]"), "已移除");
    assert.equal(src(d), before);
  } finally { dom.window.close(); }
});

test("已登錄的圖檔：只列出，不自動套用；按了才下載並核對指紋", async () => {
  const u8 = gerber(), asked = [];
  let sha = createHash("sha256").update(u8).digest("hex");
  const json = (o) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json" } });
  const f = async (u) => {
    const url = String(u); asked.push(url);
    if (url.includes("/__me")) return json({ user: "u" });
    if (url.includes("layouts_for=P1")) return json({ layouts: [{ id: "L1", kind: "layout", name: "p.gtp", part: "P1", rev: "A", side: "TOP", sha256: sha, created: 1, meta: { layer: "paste" } }], isAdmin: false });
    if (url.includes("L1")) return new Response(gzipSync(u8));
    return json({ records: [], parts: [], shares: [] });
  };
  const { dom, d } = await open(f);
  try {
    (await until(() => d.querySelector("[data-testid=open-stencil]"), "鋼板設定")).click();
    const apply = await until(() => d.querySelector("[data-testid=gerber-apply]"), "已登錄圖檔的套用鍵");
    assert.match(d.querySelector("[data-testid=gerber-found]").textContent, /P1 A TOP 已登錄：錫膏層/);
    assert.ok(!/鋼板檔/.test(src(d)), "沒按之前不套用");
    assert.ok(!asked.some((u) => u.includes("L1")), "沒按之前不下載");
    apply.click();
    await until(() => d.querySelector("[data-testid=gerber-status]"), "已套用");
    assert.match(d.querySelector("[data-testid=gerber-status]").textContent, /依料號版次套用/);
    assert.match(src(d), /鋼板檔/);
    d.querySelector("[data-testid=gerber-off]").click();
    // 內容和登錄時的指紋不同：不套用並說明
    btn(d, "關閉").click();
    await until(() => !d.querySelector("[data-testid=gerber-card]"), "已關閉");
    sha = "0".repeat(64);
    d.querySelector("[data-testid=open-stencil]").click();
    (await until(() => d.querySelector("[data-testid=gerber-apply]"), "套用鍵")).click();
    await until(() => /指紋與登錄時不同/.test(d.querySelector("[data-testid=gerber-err]")?.textContent || ""), "指紋不符的說明");
    assert.ok(!/鋼板檔/.test(src(d)));
  } finally { dom.window.close(); }
});

test("正式的登錄流程（伺服器同一份程式）＋只有元件座標：放大後元件用自己的實際焊墊上色", async () => {
  const h = await createCloudHarness();
  await h.upload({ kind: "place", part: "P1", rev: "A", side: "TOP", unit: "mm", name: "P1_TOP.csv" }, "RefDes,X,Y,PartType,Layer\n" + PARTS.map((p) => `${p.ref},${p.x.toFixed(3)},${p.y.toFixed(3)},R0603,TOP`).join("\n") + "\n");
  await h.upload({ kind: "layout", part: "P1", rev: "A", side: "TOP", layer: "paste", name: "p.gtp" }, new TextDecoder().decode(gerber()));
  const noXY = enc(new TextDecoder().decode(csv()).split("\n").map((l) => l.split(",").filter((_, i) => i !== 3 && i !== 4).join(",")).join("\n"));
  const { dom, d } = await open(null, { url: "https://example.test/", file: noXY, cloud: h, before: async (w, doc) => {
    const panel = await until(() => doc.querySelector("[data-testid=local-place]"), "受控座標檔區塊");
    setVal(w, panel.querySelector("[aria-label=座標檔料號]"), "P1");
    btn(await until(() => [...panel.querySelectorAll("li")].find((li) => /P1 A TOP/.test(li.textContent)), "列出座標檔"), "使用").click();
    await until(() => /使用中：P1 A TOP/.test(panel.textContent), "使用中");
  } });
  try {
    d.querySelector("[data-testid=open-stencil]").click();
    (await until(() => d.querySelector("[data-testid=gerber-apply]"), "已登錄圖檔")).click();
    await until(() => d.querySelector("[data-testid=gerber-status]"), "已套用");
    btn(d, "關閉").click();
    btn(d, "③ 開始分析").click();
    await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    btn(d, "3 板與焊墊細節").click();
    await until(() => d.querySelector("[data-testid=bmap-gerber]"), "實際焊墊");
    assert.equal(d.querySelectorAll(".bmap g.spot").length, 0, "全板時維持方塊，才看得到、點得到");
    for (const z of [1.5, 2.5]) { d.querySelector("[aria-label=放大]").click(); await until(() => Number(d.querySelector(".bmap").getAttribute("data-zoom")) > z, "放大到 " + z); }
    const spots = [...d.querySelectorAll(".bmap g.spot")];
    assert.equal(spots.length, PARTS.length);
    if (process.env.DUMP) (await import("node:fs")).writeFileSync(process.env.DUMP + "2", JSON.stringify([d.querySelector(".bmap").outerHTML]));
    for (const g of spots) assert.equal((g.querySelector("path").getAttribute("d").match(/M/g) || []).length, 2, "每顆元件畫自己的 2 個焊墊");
    spots[0].dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    await until(() => new RegExp("元件 " + spots[0].getAttribute("data-key")).test(d.querySelector("[data-testid=pad]").textContent), "點選元件");
  } finally { dom.window.close(); h.close(); }
});

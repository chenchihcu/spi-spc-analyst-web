// 板圖拖曳框選階梯區（含 by:"comp" 標記清除）：框到的焊墊數、厚度與另外直接比座標的結果相同；只有元件座標的資料以元件中心判定；以前建立的區域結果不變。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import { loadEngine } from "./_engine-bundle.mjs";
import { padThk } from "../src/core/core.mjs";

const E = await loadEngine();
const enc = (s) => new TextEncoder().encode(s);
const C = Array.from({ length: 30 }, (_, i) => ({ ref: `R${i + 1}`, x: 4 + (i % 6) * 9, y: 3 + Math.floor(i / 6) * 8 }));
const csv = (xy) => { const L = ["Board,Component,PAD ID," + (xy ? "X(mm),Y(mm)," : "") + "Volume(%),Height(um),Area(%)"]; for (let b = 1; b <= 6; b++) for (const c of C) for (const k of [0, 1]) L.push([`B${b}`, c.ref, `${c.ref}-${k}`, ...(xy ? [c.x + (k ? 0.5 : -0.5), c.y] : []), (99 + ((b * 5 + k) % 4)).toFixed(1), 118 + b, 99].join(",")); return enc(L.join("\n") + "\n"); };
async function run(xy) { const r = await E.runFromFile("z.csv", csv(xy), { stencil: 120 }); if (!xy) for (const row of r.rows) { const c = C.find((q) => q.ref === row.comp); row.componentX = c.x; row.componentY = c.y; } return r; }
const RECT = { x0: 30.7, y0: 1, x1: 12.2, y1: 12 }; // 由右下往左上拖也要對
const inside = (x, y) => x >= 12.2 && x <= 30.7 && y >= 1 && y <= 12;

for (const [label, xy] of [["有焊墊座標", true], ["只有元件座標", false]])
  test(`框選（${label}）：焊墊數與厚度等於直接比座標`, async () => {
    const r0 = await run(xy), r1 = E.withZoneDrawn(E.withStepOn(r0, true), null, RECT), i = r1.cfg.step.zones.length - 1, r = E.withZoneEdit(r1, i, "t", "80");
    const want = new Set(r0.rows.filter((q) => (xy ? inside(q.x, q.y) : inside(q.componentX, q.componentY))).map((q) => q.pad));
    assert.ok(want.size > 4 && want.size < 60);
    assert.equal(E.stencilView(r).step.zones[i].pads, want.size);
    for (const q of r.rows) assert.equal(padThk(q, r.cfg), want.has(q.pad) ? 80 : 120, q.pad);
    assert.equal(E.zoneMap(r).level, xy ? "pad" : "comp");
  });

test("改既有區域的範圍不會多一個；誤觸不改；沒有座標時不能框選", async () => {
  const r = E.withZoneDrawn(await run(true), null, RECT), n = r.cfg.step.zones.length, again = E.withZoneDrawn(r, n - 1, { x0: 0, y0: 0, x1: 5, y1: 5 });
  assert.equal(again.cfg.step.zones.length, n);
  assert.deepEqual([again.cfg.step.zones[n - 1].x1, again.cfg.step.zones[n - 1].t], [5, r.cfg.step.zones[n - 1].t]);
  assert.equal(E.withZoneDrawn(r, null, { x0: 1, y0: 1, x1: 1.3, y1: 9 }), r);
  const none = await E.runFromFile("z.csv", csv(false), { stencil: 120 });
  assert.equal(E.zoneMap(none).level, "none");
});

test("相容性：以前建立的座標區域（沒有標記）在只有元件座標的資料上維持不涵蓋", async () => {
  const r = await run(false), old = { ...r, cfg: { ...r.cfg, step: { on: true, zones: [{ id: 1, name: "舊", mode: "rect", group: "", x0: 0, y0: 0, x1: 90, y1: 90, t: 80 }] } } };
  assert.ok(old.rows.every((q) => padThk(q, old.cfg) === 120));
});

test("標記清除：元件座標建立的區域，換焊墊座標資料重新定義座標後不再以元件中心判定", async () => {
  const comp = await run(false), pad = await run(true);
  // 只有元件座標時框選：標記 by:"comp"，元件中心在框內整顆算進去
  const drawn = E.withZoneDrawn(E.withStepOn(comp, true), null, RECT), i = drawn.cfg.step.zones.length - 1;
  assert.equal(drawn.cfg.step.zones[i].by, "comp");
  const zone = { ...drawn.cfg.step.zones[i], t: 80 };
  // 同一區域搬到有焊墊座標的回合重新框選：標記要清掉
  const onPad = { ...pad, cfg: { ...pad.cfg, step: { on: true, zones: [zone] } } };
  const redrawn = E.withZoneDrawn(onPad, 0, RECT);
  assert.equal(redrawn.cfg.step.zones[0].by, undefined, "pad 資料重框後舊標記清除");
  // 清除後再回到只有元件座標的資料：維持舊區域相容行為，不以元件中心涵蓋
  const backComp = { ...comp, cfg: { ...comp.cfg, step: { on: true, zones: [{ ...redrawn.cfg.step.zones[0], x0: 0, y0: 0, x1: 90, y1: 90 }] } } };
  assert.ok(backComp.rows.every((q) => padThk(q, backComp.cfg) === 120), "無標記區域在 comp 資料不涵蓋");
  // 切換模式與手動改座標同樣同步標記
  const grouped = E.withZoneEdit(onPad, 0, "mode", "group");
  assert.equal(E.withZoneEdit(grouped, 0, "mode", "rect").cfg.step.zones[0].by, undefined, "pad 資料切成座標區域清標記");
  assert.equal(E.withZoneEdit(onPad, 0, "x0", "1").cfg.step.zones[0].by, undefined, "pad 資料手動改座標清標記");
  const compZone = { ...comp, cfg: { ...comp.cfg, step: { on: true, zones: [{ ...zone, by: undefined }] } } };
  assert.equal(E.withZoneEdit(compZone, 0, "x0", "1").cfg.step.zones[0].by, "comp", "comp 資料手動改座標補標記");
});

test("畫面：按了才進入框選；拖曳後新增區域，焊墊數寫進表格", async () => {
  const until = async (fn, what) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > 15000) throw new Error("等不到：" + what); await new Promise((r) => setTimeout(r, 20)); } };
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(w) { Object.assign(w, { TextDecoder }); } });
  const w = dom.window, d = w.document, u8 = csv(true);
  try {
    const inp = await until(() => d.querySelector("input[aria-label='選擇 SPI 量測檔']"), "檔案欄");
    Object.defineProperty(inp, "files", { configurable: true, value: [{ name: "z.csv", arrayBuffer: async () => u8.buffer.slice(0) }] });
    inp.dispatchEvent(new w.Event("change", { bubbles: true }));
    (await until(() => d.querySelector("[data-testid=open-stencil]"), "鋼板設定")).click();
    const map = await until(() => d.querySelector("[data-testid=zone-map]"), "板圖"), [, , W, H] = map.getAttribute("viewBox").split(" ").map(Number);
    map.getBoundingClientRect = () => ({ left: 10, top: 20, width: W / 2, height: H / 2 });
    const at = (type, fx, fy) => map.dispatchEvent(new w.MouseEvent(type, { bubbles: true, clientX: 10 + (W / 2) * fx, clientY: 20 + (H / 2) * fy }));
    const rows = () => d.querySelectorAll("[data-testid=zone-table] tbody tr").length, n0 = rows();
    at("pointerdown", 0.1, 0.1); at("pointermove", 0.9, 0.9); at("pointerup", 0.9, 0.9);
    assert.equal(rows(), n0, "沒按框選時拖曳不會新增");
    d.querySelector("[data-testid=zone-pen]").click();
    await until(() => map.classList.contains("draw"), "框選模式");
    at("pointerdown", 0, 0);
    await until(() => map.querySelector(".new"), "拖曳中的框");
    at("pointermove", 1, 1);
    await until(() => Number(map.querySelector(".new").getAttribute("width")) > W / 2, "框跟著變大");
    at("pointerup", 1, 1);
    await until(() => rows() === n0 + 1, "新增一個區域");
    const tr = [...d.querySelectorAll("[data-testid=zone-table] tbody tr")][n0 - 1];
    assert.match(tr.children[4].textContent, /^60/, "整塊板都框到：60 個焊墊");
    assert.ok(!map.classList.contains("draw"), "框完離開框選，不擋捲動");
  } finally { dom.window.close(); }
});

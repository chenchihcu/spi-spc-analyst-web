// 除錯巡檢 v10.204.0：六項已重現問題的回歸測試。
// 1 上午 12 點被讀成中午；2 連板 3D／原始資料點選跳到別的子板；3 3D 畫面露出內部鍵、同名零件分不出子板；
// 4 背景偵測逾時後改回原範圍算好，警示仍留著；5 群組變異為零時文字出現 undefined；6 API 收到 JSON null 回 503。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM, VirtualConsole } from "jsdom";
import { loadEngine } from "./_engine-bundle.mjs";
import { createCloudHarness } from "./_cloud-harness.mjs";
import { renderNextHtml } from "../tools/build-next.mjs";
import { syntheticCsv } from "../tools/ui-responsiveness.mjs";
import { linkedItem } from "../src/app/sim3d.mts";
import { createCalcHost } from "../src/next/calc-host.mjs";

const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
const enc = new TextEncoder();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 30000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(5); }
}

test("上午 12 點是 0 點，不是中午；下午 12 點仍是中午", async () => {
  const E = await loadEngine();
  // 手算：2026-12-01 00:05 台北時間 = 2026-11-30T16:05:00Z；12:05 PM = 04:05Z
  const cases = [["12:05:00 AM", "2026-11-30T16:05:00.000Z"], ["上午 12:05:00", "2026-11-30T16:05:00.000Z"], ["12:05 AM", "2026-11-30T16:05:00.000Z"],
    ["12:05:00 PM", "2026-12-01T04:05:00.000Z"], ["下午 12:05:00", "2026-12-01T04:05:00.000Z"], ["1:05 AM", "2026-11-30T17:05:00.000Z"], ["1:05 PM", "2026-12-01T05:05:00.000Z"], ["00:05:00", "2026-11-30T16:05:00.000Z"]];
  for (const [t, want] of cases) {
    const r = await E.runFromFile("a.csv", enc.encode(`Board,Component,Pad,Volume(%),Height(um),Date,Time\nB1,U1,1,100,120,2026-12-01,${t}\n`), {});
    assert.equal(new Date(r.rows[0].ts).toISOString(), want, t);
  }
  // 板序：00:05 的板要排在 03:00 的板前面
  const r = await E.runFromFile("a.csv", enc.encode("Board,Component,Pad,Volume(%),Height(um),Date,Time\nLATE,U1,1,100,120,2026-12-01,3:00 AM\nEARLY,U1,1,101,120,2026-12-01,12:05 AM\n"), {});
  assert.deepEqual(r.rows.map((x) => x.board), ["EARLY", "LATE"]);
});

/** 連板：兩個子板各有同名零件 U1（2 個焊墊）；子板 2 的體積低 40 */
function panelRun(E, xy = "pad") {
  const base = E.sampleRuns()[0], rows = [];
  for (const p of [1, 2, 3, 4, 5]) for (const f of ["1", "2"]) for (const i of [1, 2]) {
    const px = (f === "2" ? 50 : 0) + i;
    rows.push({ board: `P${p}-${f}`, figure: f, pad: `U1-${i}`, comp: "U1", group: "G1", volume: (f === "2" ? 60 : 100) + p, height: 120, area: 100, offx: 0, offy: 0,
      ...(xy === "pad" ? { x: px, y: 5 } : { componentX: f === "2" ? 50 : 0, componentY: 5 }) });
  }
  return { ...base, id: 9000 + (xy === "pad" ? 1 : 2), rows, metrics: ["volume", "height", "area", "offx", "offy"] };
}

test("連板：直方圖、原始資料與 3D 特寫交出的焊墊鍵都指向自己的子板", async () => {
  const E = await loadEngine();
  for (const xy of ["pad", "comp"]) {
    const run = panelRun(E, xy);
    const boardsOf = (key) => E.computeDetail(run, FULL, { metric: "volume", board: null, pad: key }).pad.trend.map((t) => t.board);
    const F2 = [1, 2, 3, 4, 5].map((p) => `P${p}-2`);
    const raw = E.computeDetail(run, FULL, { metric: "volume", board: null, pad: null }).raw.find((r) => r.board === "P3-2");
    assert.deepEqual(boardsOf(raw.key), F2, `${xy}：原始資料`);
    const bins = E.computeBinRows(run, FULL, { metric: "volume", chart: "xbars", pad: null }, 0);
    assert.equal(bins.rows[0].v, 61);
    assert.deepEqual(boardsOf(bins.rows[0].key), F2, `${xy}：直方圖`);
    const t = E.sim3dTerrain(run, FULL, { boards: null, metric: "volume", base: "target" });
    const all = E.sim3dTerrain(run, FULL, { boards: t.boards, metric: "volume", base: "target" });
    const c2 = all.model.comps.findIndex((c) => c.label === "U1 · 子板 2");
    assert.ok(c2 >= 0);
    const part = E.sim3dPart(run, FULL, { boards: all.boards, comp: c2, metric: "volume" });
    assert.equal(part.pads.length, 2);
    for (const p of part.pads) assert.deepEqual(boardsOf(p.key), F2, `${xy}：3D 特寫`);
    // 跨頁帶過來的鍵：3D 要選到同一個子板的零件；只有焊墊名稱時依目前的板判斷
    for (const [key, board] of [[raw.key, null], [part.pads[0].key, null], ["U1-1", "P3-2"]]) {
      const hit = linkedItem(all.model, key, board);
      assert.equal(hit.comp, c2, `${xy}：${key}`);
      if (xy === "pad") assert.equal(all.model.items[hit.item].label.endsWith("子板 2"), true);
    }
    assert.equal(linkedItem(all.model, "不存在", null), null);
  }
});

test("沒有子板的資料：焊墊鍵維持原名稱", async () => {
  const E = await loadEngine(), run = E.sampleRuns()[0];
  const d = E.computeDetail(run, FULL, { metric: "volume", board: null, pad: null });
  assert.ok(d.raw.every((r) => r.key === r.pad));
});

test("群組變異為零：匯出報告與 AI 摘要不出現 undefined", async () => {
  const E = await loadEngine(), base = E.sampleRuns()[0];
  const run = { ...base, id: 9100, rows: base.rows.map((r) => ({ ...r, volume: 100, height: 120, area: 100, offx: 0, offy: 0 })) };
  assert.doesNotMatch(E.aiPromptOf(run, FULL, "volume"), /undefined/);
  const md = String((await E.exportFile(run, FULL, "rep-md", { metric: "volume" })).data);
  assert.match(md, /能力計算方式/);
  assert.doesNotMatch(md, /undefined/);
});

test("API 收到 JSON null 回 400，不回 503（503 會觸發網站故障通知）", async () => {
  const h = await createCloudHarness();
  try {
    for (const [path, method] of [["/api/records", "PATCH"], ["/api/admin/users", "PATCH"], ["/api/records/batch-delete", "POST"], ["/api/analyze", "PUT"]])
      for (const body of ["null", "1", "[]"]) {
        const r = await h.fetch(path, { method, headers: { "content-type": "application/json" }, body });
        assert.ok(r.status < 500, `${method} ${path} ${body} → ${r.status}`);
        if (path !== "/api/analyze") assert.ok(r.status >= 400, `${method} ${path} ${body} → ${r.status}`);
      }
  } finally { h.close(); }
});

const HTML = await renderNextHtml({ minify: false });
/** 開首頁、載入一個 CSV、填好製程資料並開始分析 */
async function open(csv, beforeParse) {
  const errors = [], vc = new VirtualConsole();
  vc.on("jsdomError", (e) => { if (!/getContext/.test(String(e))) errors.push(String(e)); }); // jsdom 沒有 canvas，3D 走「無 WebGL」說明
  const dom = new JSDOM(HTML, { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) { Object.assign(w, { TextDecoder, Response, DecompressionStream }); beforeParse?.(w); } });
  const w = dom.window, d = w.document, btn = (t) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t));
  const inp = await until(() => d.querySelector("input[type=file]"), "檔案欄"), bytes = enc.encode(csv);
  Object.defineProperty(inp, "files", { configurable: true, value: [{ name: "m.csv", arrayBuffer: async () => bytes.buffer.slice(0) }] });
  inp.dispatchEvent(new w.Event("change", { bubbles: true }));
  await until(() => d.querySelector(".readout"), "讀取結果");
  const vals = { 產品料號: "PN", 版次: "A1", 面別: "TOP", 鋼板厚度: "120", 自訂工單號碼: "W-1", 批號: "L-1", 量測日期: "2026-12-01", 量測時間: "08:30" };
  for (const l of d.querySelectorAll(".form label")) {
    const k = Object.keys(vals).find((x) => l.textContent.trim().startsWith(x)), i = l.querySelector("input");
    if (!k || !i) continue;
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(i, vals[k]);
    i.dispatchEvent(new w.Event("input", { bubbles: true }));
  }
  await until(() => !btn("③ 開始分析").disabled, "必填填完");
  btn("③ 開始分析").click();
  await until(() => d.querySelector("[data-testid=headline]"), "1 總覽");
  const select = (el, v) => { Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(el, v); el.dispatchEvent(new w.Event("change", { bubbles: true })); };
  return { dom, w, d, btn, select, errors };
}
const panelCsv = () => {
  let s = "Panel,Figure,Component,Pin,Volume(%),Height(um),Area(%),X(mm),Y(mm)\n";
  for (let p = 1; p <= 6; p++) for (const f of [1, 2]) for (let c = 1; c <= 6; c++) for (const i of [1, 2]) s += `P${p},${f},U${c},${i},${(f === 2 ? 60 : 100) + ((p * 7 + c * 3 + i) % 5)},${118 + ((p + c) % 5)},100,${(f - 1) * 60 + c * 6 + i},${c * 4}\n`;
  return s;
};

test("畫面：連板原始資料點子板 2 的焊墊，選到的就是子板 2；3D 不露出內部鍵、零件標出子板", async () => {
  const p = await open(panelCsv());
  try {
    p.btn("3 板與焊墊細節").click();
    const row = await until(() => [...([...p.d.querySelectorAll(".card")].find((c) => c.querySelector("h2")?.textContent.startsWith("原始資料"))?.querySelectorAll("tbody tr") ?? [])].find((tr) => tr.cells[0]?.textContent === "P1-2" && /^U/.test(tr.cells[1]?.textContent || "")), "子板 2 的原始資料列");
    row.querySelector("button.link").click();
    const h2 = await until(() => { const h = p.d.querySelector("[data-testid=pad] h2"); return h && /U1/.test(h.textContent) && h; }, "單一焊墊");
    assert.match(h2.textContent, /子板 2/);
    [...p.d.querySelectorAll("button")].find((b) => b.textContent.includes("3D 錫膏模擬")).click();
    const part = await until(() => p.d.querySelector("[data-testid=sim3d-ranges]") && p.d.querySelector("[data-testid=sim3d-part]"), "3D 零件特寫");
    assert.match(part.querySelector("h3").textContent, /U1 · 子板 2/);
    assert.equal(p.d.querySelectorAll("[data-testid=sim3d-ranges] [aria-pressed=true]").length, 1, "帶過來的焊墊有標示");
    const live = p.d.querySelector("[data-testid=sim3d-live]").textContent;
    assert.match(live, /子板 2/);
    assert.doesNotMatch(live, /\[|"/, live);
    p.btn("規格目標").click(); // 同封裝不到 5 顆不比較，改和規格目標比才有清單
    await until(() => p.d.querySelector("[data-testid=sim3d-top] tbody button"), "差最多的零件");
    const names = [...p.d.querySelectorAll("[data-testid=sim3d-top] tbody button")].map((b) => b.textContent);
    assert.equal(names.length, 12);
    assert.equal(new Set(names).size, names.length, "清單裡同名零件要分得出子板");
    // 在 3D 特寫改點另一個焊墊：仍留在子板 2
    p.d.querySelector('[data-testid=sim3d-ranges] [data-pad="U1-2"]').dispatchEvent(new p.w.MouseEvent("click", { bubbles: true }));
    await until(() => p.d.querySelector('[data-testid=sim3d-ranges] [data-pad="U1-2"][aria-pressed=true]'), "改選 U1-2");
    p.btn("3 板與焊墊細節").click();
    const h = await until(() => { const x = p.d.querySelector("[data-testid=pad] h2"); return x && /U1-2/.test(x.textContent) && x; }, "回到細節");
    assert.match(h.textContent, /子板 2/);
    assert.deepEqual(p.errors, []);
  } finally { p.dom.window.close(); }
});

test("畫面：背景偵測逾時後，同一範圍重新算好就不再顯示逾時警示", async () => {
  let hang = false;
  class FakeWorker {
    constructor() { const handle = createCalcHost((m) => { const data = structuredClone(m); setTimeout(() => this.onmessage && this.onmessage({ data }), 0); }); this.handle = handle; }
    postMessage(m) { const c = structuredClone(m); if (hang && c.op === "call") return; setTimeout(() => this.handle(c), 0); }
    terminate() { this.onmessage = null; }
  }
  const p = await open(syntheticCsv(12, 1750), (w) => {
    w.Worker = FakeWorker; w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
    const st = w.setTimeout.bind(w); w.setTimeout = (f, ms, ...a) => st(f, hang && ms === 30000 ? 50 : ms, ...a);
  });
  try {
    const to = () => p.d.querySelector('.scope select[aria-label*="終"], .scope select[aria-label*="迄"]') || [...p.d.querySelectorAll(".scope select")].at(-1);
    const alert = () => p.d.querySelector("[data-testid=detect-timeout]"), idle = () => !/背景計算/.test(p.d.querySelector("main").textContent);
    await until(idle, "第一次算完");
    const v0 = to().value, v1 = [...to().options].map((o) => o.value).find((v) => v !== v0 && v !== "" && Number(v) >= 6);
    hang = true;
    p.select(to(), v1);
    await until(alert, "逾時警示");
    hang = false;
    p.select(to(), v0);
    await until(() => !alert() && idle(), "回到原範圍");
    p.select(to(), v1);
    await until(() => to().value === v1 && idle() && !p.d.querySelector(".calc-note"), "同一範圍重新算好");
    assert.equal(!!alert(), false, "算好後不得仍顯示逾時");
  } finally { p.dom.window.close(); }
});

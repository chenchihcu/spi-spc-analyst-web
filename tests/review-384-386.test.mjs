// PR #384、#386 審查出的 6 點回歸測試。畫面類測試開真正的首頁、上傳合成檔案，檢查實際畫出來的長條與文字。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import { loadEngine } from "./_engine-bundle.mjs";
import * as core from "../src/core/core.mjs";

const AOI_LAYER = "比較與報告";
const ALL = { group: "ALL", comp: null, from: 1, to: 0 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (root, txt) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));

/* ---------- 合成資料 ---------- */
const spec = { specs: { volume: { lsl: 50, usl: 150, tgt: 100 } } };
/** 每段 { v：體積中心, n, ng }，同一片板；體積在 v±4 內 */
function aoiCase(segs) {
  const rows = [], aoi = [];
  segs.forEach((s, k) => { for (let i = 0; i < s.n; i++) { const pad = `S${k}-${i + 1}`; rows.push({ board: "B01", pad, comp: `S${k}`, volume: s.v + (i % 9) - 4 }); aoi.push({ board: "B01", pad, comp: `S${k}`, ng: i < s.ng, code: i < s.ng ? "NG" : "" }); } });
  return { rows, aoi };
}
const corr = (segs) => { const c = aoiCase(segs); return core.aoiCorr({ ...spec, rows: c.rows }, c.aoi, "volume", 10); };
const spiCsv = (c, boards = 5) => ["板號,元件位號,焊墊,元件群組,高度 µm,面積,體積", ...Array.from({ length: boards }, (_, b) => c.rows.map((r) => `B0${b + 1},${r.comp},${r.pad},G1,120,100,${r.volume}`)).flat()].join("\n");
const aoiCsv = (c, boards = 5) => ["Board,Pad,Component,Result,Defect", ...Array.from({ length: boards }, (_, b) => c.aoi.map((a) => `B0${b + 1},${a.pad},${a.comp},${a.ng ? "NG" : "OK"},${a.code}`)).flat()].join("\n");

/* ---------- 開首頁、上傳 ---------- */
async function page() {
  return new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(w) { Object.assign(w, { TextDecoder }); } });
}
function upload(w, inp, name, text) {
  Object.defineProperty(inp, "files", { configurable: true, value: [{ name, text: async () => text, arrayBuffer: async () => new TextEncoder().encode(text).buffer }] });
  inp.dispatchEvent(new w.Event("change", { bubbles: true }));
}
async function pickSpi(dom, name, text) {
  const w = dom.window, d = w.document;
  if (btn(d, "載入")) btn(d, "載入").click();
  upload(w, await until(() => d.querySelector("input[type=file]"), "檔案欄"), name, text);
}
/** 填好製程資料並開始分析 */
async function start(dom) {
  const w = dom.window, d = w.document;
  await until(() => d.querySelector(".readout"), "讀取結果");
  const vals = { 產品料號: "DEMO", 版次: "A1", 面別: "TOP", 鋼板厚度: "120", 自訂工單號碼: "W-1", 批號: "L-1" };
  for (const l of d.querySelectorAll(".form label")) {
    const k = Object.keys(vals).find((x) => l.textContent.trim().startsWith(x)), i = l.querySelector("input");
    if (!k || !i) continue;
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(i, vals[k]);
    i.dispatchEvent(new w.Event("input", { bubbles: true }));
  }
  await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
  btn(d, "③ 開始分析").click();
  await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
}
async function openTab(d, layer, label, testid) {
  btn(d, layer).click();
  const t = await until(() => [...d.querySelectorAll("[role=tab]")].find((b) => b.textContent.trim() === label), "分頁 " + label);
  t.click();
  return until(() => d.querySelector(`[data-testid=${testid}]`), testid);
}
/** 真的上傳 SPI 與 AOI 檔，讀回畫出來的長條：{ 區間: { cls, tip } } 與整張卡的文字 */
async function renderAoi(segs) {
  const c = aoiCase(segs), dom = await page(), w = dom.window, d = w.document;
  try {
    await pickSpi(dom, "spi.csv", spiCsv(c));
    await start(dom);
    const card = await openTab(d, AOI_LAYER, "實驗驗證", "aoi");
    upload(w, card.querySelector("input[type=file]"), "aoi.csv", aoiCsv(c));
    const svg = await until(() => d.querySelector("[data-testid=aoi-chart]"), "AOI 圖");
    const bars = {};
    for (const r of svg.querySelectorAll("rect[data-tip]:not(.hit-area)")) bars[r.dataset.tip.split("\n")[0]] = { cls: r.getAttribute("class").split(" ")[0], tip: r.dataset.tip };
    return { bars, text: card.textContent, win: d.querySelector("[data-testid=aoi-win]").textContent, warn: (d.querySelector("[data-testid=aoi-thr-na]") || {}).textContent || "", svg: svg.outerHTML };
  } finally { dom.window.close(); }
}

/* ---------- #384 第 1 點：AOI 門檻 ---------- */
test("AOI：目標值附近沒有樣本時，門檻是 NaN 且不推薦 n=0 的窗口", () => {
  const r = corr([{ v: 65, n: 30, ng: 15 }, { v: 135, n: 30, ng: 10 }]);
  assert.equal(r.bins.find((b) => b.lo === 100).n, 0, "前提：目標值所在的箱沒有樣本");
  assert.ok(Number.isNaN(r.thr) && Number.isNaN(r.base));
  assert.equal(r.win, null);
});
test("AOI：目標值在資料範圍外時不從最低的箱外推門檻", () => {
  const r = corr([{ v: 135, n: 30, ng: 15 }, { v: 155, n: 30, ng: 10 }]);
  assert.ok(r.bins.every((b) => b.lo > 100), "前提：目標值 100 低於全部資料");
  assert.ok(Number.isNaN(r.thr) && Number.isNaN(r.base));
  assert.equal(r.win, null);
});
test("AOI：資料全部緊鄰在目標值一側時，用相鄰的箱推算，不用最低的箱", () => {
  const r = corr([{ v: 75, n: 100, ng: 50 }, { v: 95, n: 100, ng: 1 }]);
  assert.ok(r.bins.every((b) => b.hi <= 100), "前提：目標值 100 高於全部資料");
  assert.ok(Math.abs(r.base - 0.01) < 1e-12, "只看 90–100 這一箱");
  assert.equal(r.win, null);
});
test("AOI：目標箱是空的但相鄰箱有樣本，門檻照算，仍不推薦含空箱的窗口", () => {
  const r = corr([{ v: 95, n: 100, ng: 1 }, { v: 115, n: 100, ng: 1 }]);
  assert.equal(r.bins.find((b) => b.lo === 100).n, 0, "前提：目標箱沒有樣本");
  assert.ok(Math.abs(r.thr - 0.03) < 1e-12);
  assert.equal(r.win, null);
});
test("AOI：目標值附近有樣本時門檻與建議窗口不變", () => {
  const r = corr([{ v: 85, n: 100, ng: 50 }, { v: 95, n: 100, ng: 1 }, { v: 105, n: 100, ng: 1 }, { v: 115, n: 100, ng: 1 }]);
  assert.ok(Math.abs(r.thr - 0.03) < 1e-12);
  assert.deepEqual(Array.from(r.win), [90, 120]);
});
test("AOI 畫面：門檻算不出來時寫明無法計算，不說未超過", async () => {
  for (const segs of [[{ v: 65, n: 30, ng: 15 }, { v: 135, n: 30, ng: 10 }], [{ v: 135, n: 30, ng: 15 }, { v: 155, n: 30, ng: 10 }]]) {
    const r = await renderAoi(segs), hi = r.bars[`${segs[0].v - 5}–${segs[0].v + 5}`];
    assert.match(hi.tip, /回焊不良率 50\.0%/, "前提：不良率 50% 的長條有畫出來");
    assert.match(hi.tip, /門檻無法計算/);
    assert.doesNotMatch(r.text + Object.values(r.bars).map((b) => b.tip).join("\n"), /未超過門檻|建議窗口外|建議窗口內/);
    assert.match(r.warn, /門檻無法計算/, "圖上方有明顯提醒，不必移到長條上才知道");
    assert.match(r.win, /—.*樣本不足/);
  }
});
test("AOI 畫面：門檻算得出來時，超過的長條是紅色、窗口內是藍色", async () => {
  const r = await renderAoi([{ v: 85, n: 100, ng: 50 }, { v: 95, n: 100, ng: 1 }, { v: 105, n: 100, ng: 1 }, { v: 115, n: 100, ng: 1 }]);
  assert.equal(r.bars["80–90"].cls, "bad");
  assert.match(r.bars["80–90"].tip, /超過門檻 3\.00%/);
  assert.equal(r.bars["100–110"].cls, "bar");
  assert.match(r.bars["100–110"].tip, /建議窗口內/);
  assert.equal(r.warn, "");
});
test("AOI 畫面：沒有建議窗口但門檻算得出來時，照門檻判定，不提窗口內外", async () => {
  const r = await renderAoi([{ v: 75, n: 100, ng: 50 }, { v: 95, n: 100, ng: 1 }, { v: 115, n: 100, ng: 1 }]);
  assert.equal(r.bars["70–80"].cls, "bad");
  assert.equal(r.bars["90–100"].cls, "mute-bar");
  assert.match(r.bars["90–100"].tip, /未超過門檻 3\.00%/);
  assert.doesNotMatch(Object.values(r.bars).map((b) => b.tip).join("\n") + r.text, /窗口內|窗口外/);
});

/* ---------- 建議窗口不得納入高不良率的區間 ---------- */
/** 窗口內每一箱都要有足夠樣本且不良率不超過門檻 */
const winSound = (r) => !r.win || (r.win[0] < r.win[1] && r.bins.filter((b) => b.lo >= r.win[0] && b.hi <= r.win[1]).every((b) => b.n >= 20 && b.rate <= r.thr));
test("AOI 窗口：目標值所在的箱不良率超過門檻時沒有窗口，並說明是哪一箱", () => {
  const r = corr([{ v: 95, n: 100, ng: 0 }, { v: 105, n: 20, ng: 10 }, { v: 115, n: 100, ng: 0 }]);
  assert.ok(Math.abs(r.thr - 3 * 10 / 220) < 1e-12, "門檻算法不變");
  assert.equal(r.win, null);
  assert.deepEqual(r.winNA, { why: "rate", lo: 100, hi: 110, n: 20, rate: 0.5 });
});
test("AOI 窗口：目標值所在的箱不到 20 筆時沒有窗口，剛好 20 筆才判定", () => {
  const segs = (n) => [{ v: 95, n: 100, ng: 1 }, { v: 105, n, ng: 0 }, { v: 115, n: 100, ng: 1 }];
  const few = corr(segs(19));
  assert.equal(few.win, null);
  assert.equal(few.winNA.why, "n");
  assert.equal(few.winNA.n, 19);
  const enough = corr(segs(20));
  assert.deepEqual(Array.from(enough.win), [90, 120]);
  assert.equal(enough.winNA, null);
});
test("AOI 窗口：附近不良率高到門檻達 100% 時分不出好壞，不給窗口", () => {
  const r = corr([{ v: 95, n: 100, ng: 50 }, { v: 105, n: 100, ng: 100 }, { v: 115, n: 100, ng: 50 }]);
  assert.ok(r.thr >= 1);
  assert.equal(r.win, null);
  assert.equal(r.winNA.why, "thr100");
});
test("AOI 窗口：其他沒有窗口的情形也有原因", () => {
  assert.equal(corr([{ v: 65, n: 30, ng: 15 }, { v: 135, n: 30, ng: 10 }]).winNA.why, "thr");
  assert.equal(corr([{ v: 75, n: 100, ng: 50 }, { v: 95, n: 100, ng: 1 }]).winNA.why, "range");
  assert.equal(corr([{ v: 95, n: 100, ng: 1 }, { v: 115, n: 100, ng: 1 }]).winNA.why, "n");
});
test("AOI 窗口：各種樣本數與不良數組合，窗口內沒有超過門檻或樣本不足的箱", () => {
  const ns = [0, 5, 19, 20, 100], rates = [0, 0.02, 0.1, 0.5, 1];
  let win = 0, none = 0;
  for (const n1 of ns) for (const n2 of ns) for (const a of rates) for (const b of rates) for (const c of rates) {
    const r = corr([{ v: 85, n: 100, ng: 2 }, { v: 95, n: n1, ng: Math.round(n1 * a) }, { v: 105, n: n2, ng: Math.round(n2 * b) }, { v: 115, n: 100, ng: Math.round(100 * c) }]);
    assert.ok(winSound(r), JSON.stringify({ n1, n2, a, b, c, win: r.win, thr: r.thr }));
    assert.equal(!r.win, !!r.winNA, "沒有窗口一定有原因，有窗口就沒有");
    if (r.win) win++; else none++;
  }
  assert.ok(win > 100 && none > 100, "兩種結果都有測到");
});
test("AOI 窗口畫面：目標值所在的箱不良率過高時，長條是紅色、卡片寫明沒有建議窗口與原因", async () => {
  const r = await renderAoi([{ v: 95, n: 100, ng: 0 }, { v: 105, n: 20, ng: 10 }, { v: 115, n: 100, ng: 0 }]);
  assert.equal(r.bars["100–110"].cls, "bad");
  assert.match(r.bars["100–110"].tip, /超過門檻 13\.64%/);
  assert.match(r.win, /—.*目標值所在區間不良率過高/);
  assert.match(r.text, /沒有建議窗口：目標值所在的 100–110 區間回焊不良率 50\.0%，超過門檻 13\.64%/);
  assert.doesNotMatch(r.text + Object.values(r.bars).map((b) => b.tip).join("\n"), /窗口內|窗口外|建議窗口只供參考/);
});
test("AOI 窗口畫面：目標值所在的箱不在圖上時寫明原因", async () => {
  const r = await renderAoi([{ v: 75, n: 100, ng: 50 }, { v: 95, n: 100, ng: 1 }]);
  assert.match(r.win, /—.*目標值不在圖的範圍內/);
  assert.match(r.text, /沒有建議窗口：目標值所在的區間不在下圖的資料範圍內/);
});
test("AOI 窗口畫面：門檻達 100% 時寫明分不出好壞，不說未超過門檻", async () => {
  const r = await renderAoi([{ v: 95, n: 100, ng: 50 }, { v: 105, n: 100, ng: 100 }, { v: 115, n: 100, ng: 50 }]);
  assert.match(r.text, /沒有建議窗口：目標值附近的不良率已高達 66\.7%/);
  assert.match(r.win, /—.*附近不良率過高/);
  for (const b of Object.values(r.bars)) { assert.equal(b.cls, "mute-bar"); assert.match(b.tip, /門檻達 100%，未判定/); }
  assert.doesNotMatch(r.text + Object.values(r.bars).map((b) => b.tip).join("\n"), /窗口內|窗口外|未超過門檻|超過門檻 1/);
});

/* ---------- #384 第 2 點：回合比較結論 ---------- */
test("回合比較：不良率無法檢定時結論寫「無法檢定」，不留空括號", async () => {
  const one = ["板號,元件位號,焊墊,元件群組,高度 µm,面積,體積", ...Array.from({ length: 40 }, (_, i) => `B01,U1,U1-${i + 1},G1,120,100,${98 + (i % 5)}`)].join("\n");
  const dom = await page(), d = dom.window.document;
  try {
    await pickSpi(dom, "第一批.csv", one);
    await until(() => d.querySelector(".readout"), "第一個檔案");
    await pickSpi(dom, "第二批.csv", one);
    await until(() => /已載入 2 個回合/.test((d.querySelector("[data-testid=runs]") || {}).textContent || ""), "第二個回合");
    await start(dom);
    btn(d, "比較與報告").click();
    const v = await until(() => d.querySelector("[data-testid=cmp-verdict]"), "回合比較");
    assert.match(v.textContent, /整體不良率 .* PPM（無法檢定）/);
    assert.doesNotMatch(v.textContent, /（）/);
  } finally { dom.window.close(); }
});

/* ---------- #384 第 3 點：停線卡 ---------- */
const T0 = Date.parse("2026-10-18T08:00:00Z");
const pauseRows = (volOf) => Array.from({ length: 6 }, (_, b) => Array.from({ length: 10 }, (_, i) => ({ board: `B0${b + 1}`, pad: `P${i}`, ts: T0 + (b * 2 + (b >= 3 ? 39 : 0)) * 60000, height: 120, ...volOf(b) }))).flat();
test("停線：沒有體積資料（任一邊）時變化是 null，不寫無變化", () => {
  for (const [why, volOf] of [["都沒有體積", () => ({})], ["首片沒有體積", (b) => (b === 3 ? {} : { volume: 100 })], ["其他板沒有體積", (b) => (b === 3 ? { volume: 100 } : {})]]) {
    const r = core.analyzePauseDecay(pauseRows(volOf), 15);
    assert.equal(r.hasPause, true, why);
    assert.equal(r.events[0].pauseDurationMin, 41, why);
    assert.equal(r.avgVolumeDropPct, null, why);
    assert.match(r.recommendedAction, /沒有體積資料，無法計算/, why);
    assert.doesNotMatch(r.recommendedAction, /無變化/, why);
  }
});
test("停線：有體積且真的沒變時仍寫無變化，下降照算", () => {
  const same = core.analyzePauseDecay(pauseRows(() => ({ volume: 100 })), 15);
  assert.equal(same.avgVolumeDropPct, 0);
  assert.match(same.recommendedAction, /無變化/);
  assert.equal(core.analyzePauseDecay(pauseRows((b) => ({ volume: b === 3 ? 80 : 100 })), 15).avgVolumeDropPct, 20);
});
test("停線畫面：只有高度的檔案寫明沒有體積資料", async () => {
  const csv = ["板號,元件位號,焊墊,元件群組,日期,時間,高度 µm", ...Array.from({ length: 6 }, (_, b) => Array.from({ length: 10 }, (_, i) => { const m = b * 2 + (b >= 3 ? 39 : 0); return `B0${b + 1},U1,U1-${i + 1},G1,2026-10-18,08:${String(m).padStart(2, "0")}:00,${118 + (i % 5)}`; })).flat()].join("\n");
  const dom = await page(), d = dom.window.document;
  try {
    await pickSpi(dom, "height-only.csv", csv);
    await start(dom);
    btn(d, "4 關聯分析").click();
    const card = await until(() => d.querySelector("[data-testid=pause-summary]"), "停線卡");
    assert.match(card.textContent, /沒有體積資料/);
    assert.doesNotMatch(card.textContent, /無變化/);
  } finally { dom.window.close(); }
});

/* ---------- #386 第 1 點：Excel 問題清單的分析範圍 ---------- */
test("問題清單 Excel：選了部分板時第一列寫明分析範圍，全部板時不加", async () => {
  const E = await loadEngine(), [run] = E.sampleRuns(), nb = new Set(run.rows.map((r) => r.board)).size;
  // 檔案是不壓縮的 zip，直接讀出工作表每一列的儲存格文字
  const read = async (scope) => [...Buffer.from((await E.exportFile(run, scope, "iss-xlsx", {})).data).toString("utf8").matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((m) => [...m[1].matchAll(/<t>([\s\S]*?)<\/t>|<v>([\s\S]*?)<\/v>/g)].map((c) => c[1] ?? c[2]));
  const part = await read({ ...ALL, from: 2, to: 3 });
  assert.deepEqual(part[0], ["分析範圍", `全部元件，第 2–3 片板（共 ${nb} 片）`]);
  assert.equal(part[1][0], "no", "欄名在第二列，與 CSV 相同");
  const g = run.rows[0].group;
  assert.equal((await read({ ...ALL, group: g }))[0][1], `元件群組 ${g}`);
  assert.equal((await read(ALL))[0][0], "no");
});

/* ---------- #386 第 2 點：Markdown 與 PDF 的筆數 ---------- */
test("Markdown 報告：缺值的列不算納入，並列出筆數與原因", async () => {
  const E = await loadEngine(), [base] = E.sampleRuns(), boards = [...new Set(base.rows.map((r) => r.board))];
  const inScope = base.rows.filter((r) => boards.slice(1, 3).includes(r.board));
  const miss = new Set(inScope.slice(0, 7));
  const run = { ...base, id: 990386, rows: base.rows.map((r) => (miss.has(r) ? { ...r, volume: null } : r)) };
  const md = (await E.exportFile(run, { ...ALL, from: 2, to: 3 }, "rep-md", {})).data;
  assert.match(md, new RegExp(`匯入總筆數：${run.rows.length} 筆；納入分析筆數：${inScope.length - 7} 筆`));
  assert.match(md, new RegExp(`排除筆數：${run.rows.length - inScope.length + 7} 筆（不在分析範圍（板序／群組／元件） ${run.rows.length - inScope.length} 筆；範圍內 7 筆無「[^」]+」量測值）`));
});

/* ---------- #386 第 3 點：分享說明的元件名稱 ---------- */
test("分享說明：選了元件時寫位號，不印出內部代碼", async () => {
  const E = await loadEngine(), [run] = E.sampleRuns();
  const c = E.compsOf(run, "ALL")[0];
  const line = E.shareDisclosureOf(run, null, { ...ALL, comp: c.key }).find((x) => x.startsWith("目前選了元件"));
  assert.match(line, new RegExp(`^目前選了元件 ${c.label}，連結仍含全部`));
  // 有子板時連子板一起寫，才分得出是哪一顆
  const fig = { ...run, rows: run.rows.map((r) => ({ ...r, figure: "2" })) }, f = E.compsOf(fig, "ALL")[0];
  assert.ok(E.shareDisclosureOf(fig, null, { ...ALL, comp: f.key }).some((x) => x.startsWith(`目前選了元件 ${f.label}，`)));
  assert.match(f.label, /子板 2/);
  // 認不出的代碼不外漏
  assert.doesNotMatch(E.shareDisclosureOf(run, null, { ...ALL, comp: '["","comp","不存在"]' }).join("；"), /\["|"comp"/);
});

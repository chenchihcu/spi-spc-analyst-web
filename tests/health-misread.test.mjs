// 健康檢查（2026-12-27）找出的 3 處誤讀：矩陣合計、管制圖判異點、焦點問題標題。
// 資料都是合成檔，走實際匯入路徑；畫面類檢查開真正的首頁，讀實際畫出來的表格與圖。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import { loadEngine } from "./_engine-bundle.mjs";
import * as core from "../src/core/core.mjs";
import { ctlReading } from "../src/app/item.mts";

const E = await loadEngine();
const ALL = { group: "ALL", comp: null, from: 1, to: 0 };
const PICK = { metric: "volume", matrixBy: "comp", boxBy: "group", factor: "pressure" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (root, t) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t));
const two = (n, w = 2) => String(n).padStart(w, "0");
const HEAD = "板號,元件位號,焊墊,元件群組,高度 µm,面積,體積";
const load = (csv) => E.runFromFile("m_TOP.csv", new TextEncoder().encode(csv), { stencil: 120, side: "TOP" });

/* 30 個元件、每個 2 個焊墊。不良全部落在名稱排最後的 C29、C30：C30 每板都不良，C29 只有最後 5 片板不良 */
function matrixCsv(boards = 45) {
  const L = [HEAD];
  for (let b = 1; b <= boards; b++) for (let c = 1; c <= 30; c++) for (const p of [1, 2]) {
    const bad = c === 30 || (c === 29 && b > boards - 5);
    L.push([`B${two(b, 3)}`, `C${two(c)}`, `C${two(c)}-${p}`, `G${c % 3}`, 120, 100, bad ? 300 : 98 + ((b * 7 + c * 3 + p) % 5)].join(","));
  }
  return L.join("\n");
}

test("矩陣合計：每板與總計涵蓋全部元件與全部板，不只列出的", async () => {
  const run = await load(matrixCsv());
  const d = E.computeIssueExt(run, ALL, PICK).diag;
  assert.equal(d.entitiesTotal, 30); assert.equal(d.matrix.length, 25);
  assert.equal(d.boards.length, 45, "45 片板全部列出");
  assert.deepEqual(d.boardTotals[0], { bad: 2, n: 60, rate: 2 / 60 }, "第 1 片：C30 的 2 點／60 點");
  assert.deepEqual(d.boardTotals[44], { bad: 4, n: 60, rate: 4 / 60 }, "第 45 片：C29、C30 共 4 點／60 點");
  assert.deepEqual(d.total, { bad: 100, n: 2700, rate: 100 / 2700 });
  assert.equal(d.total.bad, E.computeStatsList(run, ALL, { metric: "volume" }).pfm.totalD, "與全板不良率用同一個不良數");
  assert.deepEqual(d.matrix.slice(0, 3).map((r) => r.label), ["C30", "C29", "C01"], "不良多的在前，同數保持原順序");
  assert.deepEqual(d.matrix[1].total, { bad: 10, n: 90, rate: 10 / 90 });
  // 篩選到單一群組：合計只算範圍內
  const g = E.computeIssueExt(run, { ...ALL, group: "G2" }, PICK).diag;   // C02、C05…C29
  assert.deepEqual([g.entitiesTotal, g.total.bad, g.total.n], [10, 10, 900]);
});

test("矩陣合計：超過 100 片板時，沒有列出的板仍算進總計", async () => {
  const d = E.computeIssueExt(await load(matrixCsv(104)), ALL, PICK).diag;
  assert.equal(d.boards.length, 100); assert.equal(d.boardsTotal, 104);
  assert.deepEqual(d.total, { bad: 218, n: 6240, rate: 218 / 6240 });
  assert.deepEqual(d.matrix[1].total, { bad: 10, n: 208, rate: 10 / 208 });
});

/* 100 片以內的板平均：奇偶板交替（規則 4），第 30 片整片偏高（規則 1） */
function altCsv(spike = 30) {
  const L = [HEAD];
  for (let b = 1; b <= 40; b++) for (let p = 1; p <= 10; p++)
    L.push([`B${two(b)}`, "U1", `U1-${p}`, "G1", 120, 100, (b === spike ? 130 : 100 + (b % 2 ? 1 : -1)) + ((p * 7) % 10) - 4.5].join(","));
  return L.join("\n");
}

test("管制圖：超出界限的點與界限內的規則判異點分開，且與畫出來的界限一致", async () => {
  const run = await load(altCsv());
  for (const chart of ["xbars", "imr", "ewma", "cusum", "p"]) {
    const it = E.computeItem(run, ALL, { metric: "volume", chart });
    for (const pn of [it.main, it.second].filter(Boolean)) for (const p of pn.pts) {
      const beyond = p.v > p.ucl || p.v < p.lcl || (p.v2 != null && p.v2 > p.ucl);
      assert.equal(p.out, beyond, `${chart} ${pn.title} ${p.lab}`);
      if (p.out) assert.ok(p.flagged, "超出界限一定是判異點");
    }
  }
  const m = E.computeItem(run, ALL, { metric: "volume", chart: "xbars" }).main.pts;
  assert.deepEqual(m.filter((p) => p.out).map((p) => p.lab), ["B30"]);
  assert.ok(m.filter((p) => p.flagged && !p.out).length >= 10, "交替排列的板判異但不算超出界限");
});

/** 兩個群組都能力不足：檔案裡先出現的 AAA 較好，後出現的 ZZZ 最差；MMM 正常 */
function groupsCsv() {
  const L = [HEAD], g = { AAA: [138, 1], MMM: [100, 1], ZZZ: [149, 1] };
  for (let b = 1; b <= 30; b++) for (const [name, [mu]] of Object.entries(g)) for (let p = 1; p <= 8; p++)
    L.push([`B${two(b)}`, `${name}1`, `${name}1-${p}`, name, 120, 100, mu + (((b * 13 + p * 29) % 21) - 10) * 0.9].join(","));
  return L.join("\n");
}
const aperture = (run, scope) => E.computeView(run, scope).result.problems.find((p) => p.key === "aperture");

test("焦點問題標題：點名 Cpk 最低的群組，篩選後只點名範圍內的群組", async () => {
  const run = await load(groupsCsv());
  const cap = E.computeItem(run, ALL, { metric: "volume", chart: "xbars" }).cap;
  assert.equal(cap.worst, "ZZZ");
  const all = aperture(run, ALL);
  assert.match(all.title, /^ZZZ（體積最差）等 2 群組製程能力不足/);
  assert.equal(all.groups[0], "ZZZ");
  const a = aperture(run, { ...ALL, group: "AAA" });
  assert.match(a.title, /^AAA 製程能力不足/);
  assert.deepEqual([...a.groups], ["AAA"], "跨群組的發現不帶入範圍外的群組");
});

test("焦點問題標題：只有跨群組發現時不點名第一個；清單被截斷時寫至少", () => {
  const card = (id, t, group, extra = {}) => ({ id, lv: "warn", sig: { t }, title: t, group, boards: "全部板", metric: "體積", action: "x", ...extra });
  const [s] = core.buildFocusedProblems([card(1, "stroke", "G1; G2; G3; 另 5 個")]);
  assert.match(s.title, /^至少 3 個群組板面錫量不均/);
  const [t] = core.buildFocusedProblems([card(1, "stroke", "G1; G2; G3")]);
  assert.match(t.title, /^3 個群組板面錫量不均/);
  // 嚴重度優先於分數
  const sys = (id, g, lv, score) => ({ ...card(id, "sys", g), sig: { t: "sys", g, k: "volume" }, lv, score });
  assert.match(core.buildFocusedProblems([sys(1, "G1", "warn", 9), sys(2, "G2", "ng", 4), sys(3, "G3", "ng", 6)])[0].title, /^G3（體積最差）等 3 群組/);
  // Markdown 匯出沿用同一個範圍
  const F = Object.assign([card(1, "stroke", "G1; G2; G3")], { meta: { scopeGroups: ["G2"] } });
  assert.match(core.focusedProblemsMd(F), /\| G2 板面錫量不均 /);
  assert.doesNotMatch(core.focusedProblemsMd(F), /G1|G3/);
});

async function openWith(csv) {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(w) { Object.assign(w, { TextDecoder }); } });
  const w = dom.window, d = w.document;
  await until(() => btn(d, "載入") || d.querySelector("input[type=file]"), "首頁");
  if (btn(d, "載入")) btn(d, "載入").click();
  const inp = await until(() => d.querySelector("input[type=file]"), "檔案欄");
  Object.defineProperty(inp, "files", { configurable: true, value: [{ name: "m_TOP.csv", text: async () => csv, arrayBuffer: async () => new TextEncoder().encode(csv).buffer }] });
  inp.dispatchEvent(new w.Event("change", { bubbles: true }));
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
  return dom;
}

test("管制圖說明：主圖沒有點超出、第二張圖有時，兩張分開說，不寫成全部受控", () => {
  const P = (title, pts) => ({ title, cl: 0, unit: "%", pts: pts.map(([flagged, out], i) => ({ lab: `B${i + 1}`, v: 0, ucl: 1, lcl: -1, flagged, out })) });
  const x = P("X̄ 圖（每板平均）", [[false, false], [true, false]]), s = P("S 圖（板內標準差）", [[true, true], [false, false]]);
  assert.equal(ctlReading(x, s), "X̄ 圖：沒有點超出管制界限；但有 1 點在界限內、排列有規律，原因看下方的判異規則。S 圖：1 點超出管制界限。");
  assert.equal(ctlReading(P("P′ 圖（每板不良率，Laney）", [[false, false]]), null), "P′ 圖：沒有點超出管制界限。");
});

test("畫面：矩陣的整列合計、總計列與說明文字", async () => {
  const dom = await openWith(matrixCsv());
  try {
    const d = dom.window.document;
    btn(d, "3 板與焊墊細節").click();
    const card = await until(() => d.querySelector("[data-testid=diag-matrix]"), "矩陣");
    const cells = (tr) => [...tr.children].slice(0, 4).map((c) => c.textContent.trim());
    const body = [...card.querySelectorAll("tbody tr")];
    assert.equal(body.length, 45);
    assert.deepEqual(cells(body[0]), ["B001", "2/60", "3.3%", "100.0%"]);
    assert.deepEqual(cells(body[44]), ["B045", "4/60", "6.7%", "100.0%"]);
    assert.deepEqual(cells(card.querySelector("tfoot tr")), ["總計", "100/2700", "3.7%", "100.0%"]);
    assert.deepEqual(cells(card.querySelector("thead tr")), ["板號", "全部元件 不良／總數", "全部元件 不良率", "C30"]);
    assert.match(card.querySelector("[data-testid=diag-matrix-sub]").textContent, /45 板 × 30 個元件，列出不良焊墊最多的 25 個；/);
    assert.match(card.querySelector("[data-testid=diag-matrix-note]").textContent, /包含沒有列出的元件。/);
  } finally { dom.window.close(); }
});

test("畫面：管制圖只有超出界限的點是紅點，其餘判異點畫空心並寫明點數", async () => {
  const dom = await openWith(altCsv());
  try {
    const d = dom.window.document;
    btn(d, "2 單項分析").click();
    const svg = await until(() => d.querySelector("[data-testid=ctl-main]"), "管制圖");
    const labs = (cls) => [...svg.querySelectorAll("circle." + cls)].map((c) => c.dataset.lab);
    assert.deepEqual(labs("flag"), ["B30"]);
    const pat = labs("pat").length;
    assert.ok(pat >= 10); assert.equal(Number(svg.dataset.flagged), pat + 1); assert.equal(svg.dataset.out, "1");
    assert.match(d.querySelector("[data-testid=ctl-reading]").textContent, new RegExp(`^X̄ 圖：1 點超出管制界限（B30）；另有 ${pat} 點在界限內、排列有規律`));
    assert.match(svg.closest(".card").querySelector(".legend").textContent, new RegExp(`超出界限（1 點.*在界限內，但排列有規律（${pat} 點）`));
    assert.match(svg.querySelector("circle.flag").dataset.tip, /判異（超出界限）：/);
    assert.match(svg.querySelector("circle.pat").dataset.tip, /判異（在界限內，排列有規律）：/);
  } finally { dom.window.close(); }
});

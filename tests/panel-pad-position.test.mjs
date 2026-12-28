// 連板的焊墊統計以「子板＋焊墊」為一個位置（v10.205.0，使用者要求針對單一位置焊墊分析製程穩定性）。
// 預期值都由下方 V 的定義手算，不取程式輸出。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";

const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
const SUB2 = { ...FULL, comp: JSON.stringify(["2", "comp", "U1"]) };
const WOBBLE = [-2, -1, 0, 0, 1, 2]; // 平均 0，樣本標準差 √(10/5)＝√2
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}：${a} ≠ ${b}`);

/** panels 片連板、每片 figs 個子板、每個子板 U1 有 12 個焊墊。第 low 子板的 U1-1 平均 40，其餘平均 100 */
function panelRun(E, { panels = 6, figs = ["1", "2"], low = ["2"], id = 1 } = {}) {
  const base = E.sampleRuns()[0], rows = [];
  for (let p = 0; p < panels; p++) for (const f of figs) for (let i = 1; i <= 12; i++) {
    const m = i === 1 && low.includes(f) ? 40 : 100, w = WOBBLE[(p + i) % 6];
    rows.push({ board: f == null ? `P${p + 1}` : `P${p + 1}-${f}`, ...(f == null ? {} : { figure: f }), pad: `U1-${i}`, comp: "U1", group: "G1", volume: m + w, height: 120, area: 100, offx: 0, offy: 0, x: (f === "2" ? 50 : 0) + i, y: 5 });
  }
  return { ...base, id: 9100 + id, rows, metrics: ["volume", "height", "area", "offx", "offy"] };
}
const ext = (E, run, scope = FULL) => E.computeCapExt(run, scope, { metric: "volume", boxBy: "pad", win: 5 });
const item = (E, run, pad) => E.computeItem(run, FULL, { metric: "volume", chart: "imr", pad });

test("Ppk 排行、盒鬚圖與 I-MR 都把不同子板的同名焊墊分開", async () => {
  const E = await loadEngine(), run = panelRun(E), x = ext(E, run);
  assert.equal(x.padCpk.total, 24);
  assert.equal(x.padCpk.merged, false);
  assert.equal(x.padCpk.top[0].pad, "U1-1 · 子板 2");
  near(x.padCpk.top[0].mean, 40, "子板 2 平均");
  near(x.padCpk.top[0].sd, Math.SQRT2, "子板 2 標準差");
  const one = x.box.find((b) => b.lab === "U1-1 · 子板 1");
  assert.equal(one.n, 6);
  near(one.med, 100, "子板 1 中位數");
  const it = item(E, run, "U1-1 · 子板 2");
  assert.equal(it.pads.length, 24);
  assert.equal(it.pad, "U1-1 · 子板 2");
  assert.deepEqual(it.main.pts.map((p) => p.lab), [1, 2, 3, 4, 5, 6].map((p) => `P${p}-2`));
  near(it.main.cl, 40, "I 圖中心線");
});

test("重複不良只列出真正不良的子板，並可跳到該位置與歸到該子板的零件", async () => {
  const E = await loadEngine(), run = panelRun(E), F = E.computeView(run, FULL).result.problems.flatMap((p) => p.members);
  const rep = F.find((c) => c.sig?.t === "repeated");
  assert.deepEqual(rep.sig.pads, ["U1-1 · 子板 2"]);
  assert.deepEqual(rep.sig.padObjs[0].boards, [1, 2, 3, 4, 5, 6].map((p) => `P${p}-2`));
  const d = E.computeDetail(run, FULL, { metric: "volume", board: null, pad: rep.go.pad });
  assert.equal(d.pad.label, "U1-1 · 子板 2");
  assert.equal(d.pad.trend.length, 6);
  const has = (comp) => E.computeView(run, { ...FULL, comp: JSON.stringify([comp, "comp", "U1"]) }).result.problems.flatMap((p) => p.members).some((c) => c.sig?.t === "repeated");
  assert.equal(has("2"), true, "子板 2 的 U1 看得到這張卡");
  assert.equal(has("1"), false, "子板 1 的 U1 沒有不良");
});

test("兩個子板同一焊墊都不良時列為兩個位置", async () => {
  const E = await loadEngine(), run = panelRun(E, { low: ["1", "2"], id: 2 });
  const rep = E.computeView(run, FULL).result.problems.flatMap((p) => p.members).find((c) => c.sig?.t === "repeated");
  assert.deepEqual([...rep.sig.pads].sort(), ["U1-1 · 子板 1", "U1-1 · 子板 2"]);
  assert.ok(rep.sig.padObjs.every((o) => o.count === 6));
});

test("子板不到 5 片時沿用合併並標明，不會讓焊墊統計無聲消失", async () => {
  const E = await loadEngine(), run = panelRun(E, { panels: 4, id: 3 }), x = ext(E, run);
  assert.equal(x.padCpk.merged, true);
  assert.equal(x.padCpk.total, 12);
  assert.ok(x.box.every((b) => b.n === 8 && !b.lab.includes("子板")));
  assert.equal(ext(E, run, SUB2).padCpk.merged, true, "縮小範圍不改變判斷");
});

test("沒有子板或只有一個子板時，焊墊維持原名稱", async () => {
  const E = await loadEngine();
  for (const [k, figs] of [[null], ["1"]].entries()) {
    const x = ext(E, panelRun(E, { figs, low: [], id: 4 + k }));
    assert.equal(x.padCpk.merged, false);
    assert.equal(x.padCpk.total, 12);
    assert.ok(x.box.every((b) => /^U1-\d+$/.test(b.lab)));
  }
});

test("面積比散布：依子板分開；只有合併計算時才提示「開離目標最遠的子板」", async () => {
  const E = await loadEngine(), ar = (run) => E.computeDeepExt(run, FULL, { metric: "volume", bins: 10, alignBoard: null, rel: "radar" }).ar;
  const sized = (run) => ({ ...run, rows: run.rows.map((r) => ({ ...r, apl: 0.5, apw: 0.5, apL: 0.5, apW: 0.5, w: 0.5, d: 0.5, shape: "rect", dimAssumed: false })) });
  const split = ar(sized(panelRun(E, { id: 7 }))), merged = ar(sized(panelRun(E, { panels: 4, id: 8 })));
  assert.deepEqual([split.merged, split.pads.length], [false, 24]);
  near(split.pads.find((p) => p.pad === "U1-1 · 子板 2").te, 40, "子板 2 的平均體積");
  assert.deepEqual([merged.merged, merged.pads.length], [true, 12]);
});

test("點統計圖的長條：分開時開那個子板，合併時開離目標最遠的子板", async () => {
  const E = await loadEngine(), sub2 = JSON.stringify(["2", "pad", "U1-1"]);
  assert.equal(E.spotOfPad(panelRun(E, { id: 9 }), FULL, "volume", "U1-1 · 子板 2"), sub2);
  assert.equal(E.spotOfPad(panelRun(E, { id: 10 }), FULL, "volume", "U1-1 · 子板 1"), JSON.stringify(["1", "pad", "U1-1"]));
  assert.equal(E.spotOfPad(panelRun(E, { panels: 4, id: 11 }), FULL, "volume", "U1-1"), sub2);
});

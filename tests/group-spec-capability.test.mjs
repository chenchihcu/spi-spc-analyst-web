// 驗收第 9 項：群組有專用規格時，「全部」範圍的分側 PPM 要逐列取該群組的規格再加總，
// 滑動視窗要每個視窗取最差的群組；以前兩者都用基本規格，同一頁會出現兩個超規數字。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";
import { calcRollingCpk, calcRollingCpkByGroup } from "../lib/spi-stats-ext.mjs";
import { computeSidedPpmBlock } from "../lib/windows-parity.mjs";

const E = await loadEngine();
const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
const BASE = { lsl: 60, usl: 140, tgt: 100 }, TIGHT = { lsl: 95, usl: 105, tgt: 100 };

/** 兩個群組、12 片板、每片每組 20 個焊墊；體積 100 ± 約 10 */
function csv() {
  const L = ["Board,Component,PAD ID,Volume(%),Height(um),Area(%)"];
  for (let b = 1; b <= 12; b++)
    for (const [g, n] of [["R0402", 0], ["C0603", 3]])
      for (let i = 0; i < 20; i++) L.push(`B${String(b).padStart(2, "0")},${g},${g}_${i},${(100 + 10 * Math.sin(i * 7 + b * 3 + n)).toFixed(2)},120,99`);
  return new TextEncoder().encode(L.join("\n") + "\n");
}
async function load(specsG) {
  const run = await E.runFromFile("L.csv", csv(), { stencil: 120 });
  run.cfg.specs.volume = { ...BASE };
  run.cfg.specsG = specsG;
  return run;
}
const capx = (run, scope = FULL, win = 5) => E.computeCapExt(run, scope, { metric: "volume", boxBy: "board", win });
const num = (s) => Number(String(s).replace(/,/g, ""));
const ppk = (v, s) => { const m = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)); return Math.min(s.usl - m, m - s.lsl) / (3 * sd); };

test("分側 PPM：「全部」範圍等於各群組用自己的規格算出的超規數加總", async () => {
  const run = await load({ R0402: { volume: { ...TIGHT } } }), groups = [...new Set(run.rows.map((r) => r.group))];
  assert.equal(groups.length, 2);
  const out = (r) => { const s = r.group === "R0402" ? TIGHT : BASE; return r.volume < s.lsl ? "lo" : r.volume > s.usl ? "hi" : ""; };
  const n = run.rows.length, lo = run.rows.filter((r) => out(r) === "lo").length, hi = run.rows.filter((r) => out(r) === "hi").length;
  assert.ok(lo > 20 && hi > 20, "資料要有超規才有意義");
  const s = capx(run).sided;
  assert.equal(num(s.belowLslPpm), Math.round((lo / n) * 1e6));
  assert.equal(num(s.aboveUslPpm), Math.round((hi / n) * 1e6));
  assert.equal(num(s.eventDpmo), Math.round(((lo + hi) / n) * 1e6));
  const bad = new Set(run.rows.filter(out).map((r) => r.board)).size;
  assert.equal(num(s.boardDpmo), Math.round((bad / 12) * 1e6));
  const pct = E.computeView(run, FULL).overview.metrics.find((m) => m.key === "volume").outPct;
  assert.ok(Math.abs(pct - ((lo + hi) / n) * 100) < 1e-9, "與總覽的超規 % 同一個數字");
});

test("分側 PPM：沒有雙邊規格的群組不列入，並寫出個數", () => {
  const rows = [{ group: "A", board: "1", v: 1 }, { group: "A", board: "1", v: 5 }, { group: "B", board: "2", v: 99 }];
  const r = computeSidedPpmBlock(rows, null, "v", { boards: ["1", "2"], specFor: (x) => (x.group === "A" ? { lsl: 2, usl: 8 } : { lsl: 2, usl: null }) });
  assert.equal(r.ok, true);
  assert.deepEqual([r.n, r.noSpec, r.eventDpmo, r.boardDpmo], [2, 1, 5e5, 5e5]);
});

test("滑動視窗：各群組規格不同時，每個視窗取最差的群組並寫出是哪一組", async () => {
  const run = await load({ R0402: { volume: { ...TIGHT } } }), roll = capx(run).roll;
  const boards = [...new Set(run.rows.map((r) => r.board))];
  assert.equal(roll.byGroup, true);
  assert.equal(roll.pts.length, boards.length - 4);
  roll.pts.forEach((p, i) => {
    const w = new Set(boards.slice(i, i + 5)), of = (g) => run.rows.filter((r) => r.group === g && w.has(r.board)).map((r) => r.volume);
    const a = ppk(of("R0402"), TIGHT), b = ppk(of("C0603"), BASE);
    assert.ok(Math.abs(p.cpk - Math.min(a, b)) < 1e-9);
    assert.equal(p.group, "R0402");
  });
});

test("滑動視窗：各群組規格相同也逐群組計算；只選一個群組時與單獨計算相同", async () => {
  const base = await load(null), same = await load({ R0402: { volume: { ...BASE } } });
  const boards = [...new Set(base.rows.map((r) => r.board))];
  const of = (g) => calcRollingCpk(boards.map((b) => ({ lab: b, vals: base.rows.filter((r) => r.board === b && r.group === g).map((r) => r.volume) })), BASE, 5).pts.map((p) => p.cpk);
  const a = of("R0402"), c = of("C0603"), want = a.map((v, i) => Math.min(v, c[i]));
  assert.deepEqual(capx(base).roll.pts.map((p) => p.cpk), want);
  assert.deepEqual(capx(same).roll.pts.map((p) => p.cpk), want);
  assert.deepEqual(capx(base, { ...FULL, group: "C0603" }).roll.pts.map((p) => p.cpk), c);
  const one = await load({ R0402: { volume: { ...TIGHT } } }), r = capx(one, { ...FULL, group: "R0402" }).roll;
  assert.ok(!r.byGroup);
  assert.ok(Math.abs(r.pts[0].cpk - capx(one).roll.pts[0].cpk) < 1e-9, "最差群組就是 R0402，兩個範圍同一個值");
});

test("滑動視窗：沒有雙邊規格的群組不列入；全部都沒有時寫出原因", () => {
  const boards = ["1", "2", "3", "4"], rows = [];
  for (const b of boards) for (const g of ["A", "B"]) for (let i = 0; i < 4; i++) rows.push({ board: b, group: g, v: i + Number(b) / 10 });
  const r = calcRollingCpkByGroup(rows, boards, "v", (x) => (x.group === "A" ? { lsl: -5, usl: 9 } : { lsl: null, usl: 9 }), 3);
  assert.equal(r.insufficient, false);
  assert.deepEqual([...new Set(r.pts.map((p) => p.group))], ["A"]);
  assert.deepEqual(r.noSpec, ["B"]);
  // 平均不同、各自很穩的兩個群組：不把群組間的差異當成製程變異
  const sep = []; for (const b of boards) for (const [g, m] of [["A", -4], ["B", 4]]) for (let i = 0; i < 4; i++) sep.push({ board: b, group: g, v: m + (i % 2 ? 0.5 : -0.5) });
  const s = calcRollingCpkByGroup(sep, boards, "v", () => ({ lsl: -10, usl: 10 }), 3);
  assert.ok(s.byGroup && s.pts.every((p) => p.cpk > 3), "逐群組約 3.8；混在一起算只有約 0.8");
  // 視窗內不到 10 筆的群組不列入；全部都不到時寫出原因
  const tiny = [...sep, ...boards.map((b, i) => ({ board: b, group: "C", v: i % 2 ? 9 : -9 }))];
  const t = calcRollingCpkByGroup(tiny, boards, "v", () => ({ lsl: -10, usl: 10 }), 3);
  assert.deepEqual([t.pts.map((p) => p.cpk), t.few], [s.pts.map((p) => p.cpk), 1]);
  const sparse = calcRollingCpkByGroup(sep.filter((_, i) => i % 4 === 0), boards, "v", () => ({ lsl: -10, usl: 10 }), 3);
  assert.equal(sparse.insufficient, true); assert.match(sparse.reason, /不到 10 筆/);
  const none = calcRollingCpkByGroup(rows, boards, "v", () => null, 3);
  assert.equal(none.insufficient, true);
  assert.match(none.reason, /雙邊規格/);
});

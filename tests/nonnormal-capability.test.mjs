// 非常態製程能力：以已知分布的資料，用另一套獨立寫的算法核對；沒選方法時不計算，其他數字不變。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";
import { invPhi, Phi } from "../src/core/core.mjs";

const E = await loadEngine();
const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
const N = 1200;
/** 標準常態的等機率分位點，打散順序；不是亂數，結果每次相同 */
const Z = Array.from({ length: N }, (_, i) => invPhi((((i * 733) % N) + 0.5) / N));
async function runOf(vals, spec, group = () => "G1") {
  const L = ["Board,Component,PAD ID,Volume(%),Height(um),Area(%)"];
  vals.forEach((v, i) => L.push(`B${1 + Math.floor(i / 60)},${group(i)},${group(i)}-${i % 60},${v.toFixed(6)},120,99`));
  const r = await E.runFromFile("n.csv", new TextEncoder().encode(L.join("\n")), { stencil: 120 });
  r.cfg.specs.volume = { tgt: 100, ...spec };
  return r;
}
const calc = (r, mode) => E.computeNonNormal(r, FULL, { metric: "volume", mode });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}：${a}，獨立計算為 ${b}`);

/* 獨立算法：不用正式程式的任何函式 */
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };
function gridBoxCox(vals, lsl, usl) {
  const T = (x, l) => (Math.abs(l) < 1e-9 ? Math.log(x) : (x ** l - 1) / l), slog = vals.reduce((s, v) => s + Math.log(v), 0);
  const ll = (l) => { const y = vals.map((v) => T(v, l)), m = mean(y); return (-vals.length / 2) * Math.log(y.reduce((s, v) => s + (v - m) ** 2, 0) / vals.length) + (l - 1) * slog; };
  let c = 0;
  for (const step of [0.1, 0.01, 0.001]) { let b = c, bv = -Infinity; for (let k = -30; k <= 30; k++) { const v = ll(c + k * step); if (v > bv) { bv = v; b = c + k * step; } } c = b; }
  const y = vals.map((v) => T(v, c)), m = mean(y), s = sd(y);
  return { lambda: c, ppk: Math.min(T(usl, c) - m, m - T(lsl, c)) / (3 * s) };
}

test("Box-Cox：對數常態資料的 λ 與 Ppk 等於另一套網格搜尋的結果，也等於理論值", async () => {
  const v = Z.map((z) => 100 * Math.exp(0.15 * z)), lsl = 60, usl = 170, r = calc(await runOf(v, { lsl, usl }), "boxcox"), g = gridBoxCox(v, lsl, usl);
  assert.equal(r.method, "Box-Cox");
  near(r.lambda, g.lambda, 0.003, "λ");
  near(r.ppk, g.ppk, 0.002, "Ppk");
  near(r.ppk, Math.min(Math.log(1.7), -Math.log(0.6)) / 0.45, 0.02, "Ppk 理論值");
  near(r.ppmExp / 1e6, 1 - Phi(Math.log(1.7) / 0.15) + Phi(Math.log(0.6) / 0.15), 3e-5, "預估超規比例");
});

test("Johnson：由已知參數產生的 SU、SB 資料，Ppk 接近理論值", async () => {
  // 反函式：SU x＝ε＋λ·sinh((z−γ)/η)；SB x＝ε＋λ/(1＋e^−((z−γ)/η))
  const su = { g: -1, e: 2, l: 8, x: 95 }, sb = { g: 0.6, e: 1.4, l: 80, x: 60 };
  const vSU = Z.map((z) => su.x + su.l * Math.sinh((z - su.g) / su.e)), vSB = Z.map((z) => sb.x + sb.l / (1 + Math.exp(-(z - sb.g) / sb.e)));
  const zSU = (x) => su.g + su.e * Math.asinh((x - su.x) / su.l), zSB = (x) => { const u = (x - sb.x) / sb.l; return sb.g + sb.e * Math.log(u / (1 - u)); };
  const a = calc(await runOf(vSU, { lsl: 78, usl: 135 }), "johnson"), b = calc(await runOf(vSB, { lsl: 64, usl: 132 }), "johnson");
  assert.equal(a.family, "SU");
  near(a.ppk, Math.min(zSU(135), -zSU(78)) / 3, 0.06, "SU Ppk");
  assert.equal(b.family, "SB");
  near(b.ppk, Math.min(zSB(132), -zSB(64)) / 3, 0.08, "SB Ppk");
});

test("百分位數法：Ppk 等於由排序資料直接取百分位數算出的值；筆數少時提醒", async () => {
  const v = Z.map((z) => 100 * Math.exp(0.12 * z)), r = calc(await runOf(v, { lsl: 65, usl: 150 }), "iso"), s = [...v].sort((x, y) => x - y);
  const q = (p) => { const h = (s.length - 1) * p, i = Math.floor(h); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (h - i); };
  near(r.ppk, Math.min((150 - q(0.5)) / (q(0.99865) - q(0.5)), (q(0.5) - 65) / (q(0.5) - q(0.00135))), 1e-3, "Ppk");
  assert.equal(r.ppmExp, null, "不假設分布，沒有預估值");
  assert.ok(!r.notes.some((t) => /1000 筆/.test(t)));
  assert.ok(calc(await runOf(v.slice(0, 300), { lsl: 65, usl: 150 }), "iso").notes.some((t) => /1000 筆以上；目前 300 筆/.test(t)));
});

test("常態資料：自動選擇的 Ppk 與常態 Ppk 接近", async () => {
  const r = calc(await runOf(Z.map((z) => 100 + 6 * z), { lsl: 76, usl: 124 }), "auto");
  assert.ok(r.valid);
  near(r.ppk, r.normalPpk, 0.06, "Ppk");
});

test("不適用時說明原因：群組混合、含 0 的資料用 Box-Cox、單邊規格", async () => {
  const v = Z.map((z) => 100 + 6 * z);
  const mix = calc(await runOf(v, { lsl: 70, usl: 130 }, (i) => (i % 2 ? "R0402" : "C0603")), "auto");
  assert.equal(mix.valid, false);
  assert.match(mix.reason, /單一元件群組/);
  const zero = calc(await runOf([0, ...v.slice(1)], { lsl: 70, usl: 130 }), "boxcox");
  assert.equal(zero.method, "ISO-Percentile");
  assert.ok(zero.notes.some((t) => /含 0 或負值/.test(t)));
  const one = calc(await runOf(v, { lsl: 80, usl: null }), "iso");
  assert.ok(one.valid && one.ppk > 0);
});

test("計算非常態能力不改變其他結果", async () => {
  const r = await runOf(Z.map((z) => 100 * Math.exp(0.15 * z)), { lsl: 60, usl: 170 });
  const all = () => JSON.stringify([E.computeView(r, FULL), E.computeItem(r, FULL, { metric: "volume", chart: "xbars", pad: null }), E.computeCapExt(r, FULL, { metric: "volume", boxBy: "board", win: 5 })]);
  const before = all();
  for (const m of ["auto", "johnson", "boxcox", "iso"]) calc(r, m);
  assert.equal(all(), before);
});

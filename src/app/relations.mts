/* 應用層：第 4 層「相互關係」用的資料，回答「失效模式和哪些因素有關」。
   量測項目相關矩陣、平方和佔比（非變異成分）、分層比較（刮刀方向、擦拭週期、板面 X／Y 位置）、多變異圖、交叉驗證。
   數字全部取自統計核心：advAnalyze()（相關矩陣、刮刀、擦拭）、calcVarianceComponents()、calcMultiVari()、
   calcBoardProfileXY() 與 analyze() 的交叉驗證（xv）；呼叫方式與現行版「深入分析」相同。這裡只整理成畫面要的形狀。 */
import { advAnalyze } from "../core/advanced.mjs";
import type { Analysis } from "../core/analyze.mjs";
import { calcBoardProfileXY, calcMultiVari, calcVarianceComponents } from "../../lib/spi-stats-ext.mjs";
import type { MultiVari, VarianceComponents } from "../../lib/spi-stats-ext.mjs";
import { METRICS, metricUnit } from "../domain/state.mjs";
import type { AnalysisState } from "../domain/state.mjs";

export interface FactorRow {
  key: string;
  /** 因素名稱 */
  name: string;
  /** 比較的內容，例如「方向 前 97.6 vs 方向 後 95.0」 */
  detail: string;
  p: number;
  /** 這個因素能解釋的變異比例（r²，0–1）；只有板面位置有 */
  r2?: number;
  /** 不能比較時的原因 */
  reason: string | null;
}
export interface XvRow { k: string; src: string; st: "ok" | "warn" | "ng" | "na"; ev: string }

export interface RelationsView {
  metric: string;
  label: string;
  unit: string;
  corr: { keys: string[]; labels: string[]; m: number[][]; n: number; zeroVar: string[] };
  variance: VarianceComponents;
  factors: FactorRow[];
  multiVari: MultiVari;
  /** 範圍內的元件群組數；多變異圖只畫筆數最多的前幾個時，用來告訴讀者還有幾個沒畫 */
  groupCount: number;
  checks: XvRow[];
}

/** 分層比較的結果文字。位置比的是幾千到幾十萬筆，微小差異也會 p < 0.05；能解釋的變異不到 1%（|r| < 0.1）時直說影響很小 */
export function factorResult(f: FactorRow): { text: string; tone: "sig" | "small" | "none" } {
  if (f.reason) return { text: "無法比較", tone: "none" };
  if (!(f.p < 0.05)) return { text: "未達顯著", tone: "none" };
  if (f.r2 == null) return { text: "差異顯著（p < 0.05）", tone: "sig" };
  const pct = f.r2 * 100;
  if (f.r2 < 0.01) return { text: `影響很小（${pct < 0.1 ? "解釋變異不到 0.1%" : `只解釋變異的 ${pct.toFixed(1)}%`}）`, tone: "small" };
  return { text: `差異顯著（p < 0.05，解釋變異的 ${pct.toFixed(1)}%）`, tone: "sig" };
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);
const f1 = (v: number) => (Number.isFinite(v) ? v.toLocaleString("zh-Hant", { maximumFractionDigits: 1, minimumFractionDigits: 1 }) : "—");
const st4 = (s: string): XvRow["st"] => (s === "ok" || s === "warn" || s === "ng" ? s : "na");

/** 把 analyze(st) 的結果與統計核心的進階分析整理成第 4 層畫面。st 必須是產生 A 的同一份狀態。 */
export function buildRelations(A: Analysis, st: AnalysisState): RelationsView {
  const m = A.m;
  const info = METRICS[m];
  const unit = metricUnit(m, st);
  const adv = advAnalyze(st, A);
  const label = (k: string) => (METRICS[k] ? (METRICS[k] as { label: string }).label : k);

  const factors: FactorRow[] = [];
  const s = adv.stroke;
  factors.push({
    key: "stroke",
    name: adv.strokeFromField ? "刮刀方向" : "刮刀方向（依板序奇偶推定）",
    detail: s ? `${adv.strokeLabel[0]} ${f1(s.ma)} vs ${adv.strokeLabel[1]} ${f1(s.mb)} ${unit}` : "—",
    p: s ? num(s.p) : NaN,
    reason: s ? null : adv.strokeWhy || "資料不足",
  });
  const w = adv.wipe;
  const wr = w.rows.filter((r) => r.n > 0);
  factors.push({
    key: "wipe",
    name: `擦拭週期（每 ${w.N} 片）`,
    detail: wr.length ? `${wr.map((r) => `第 ${r.k} 片 ${f1(r.mean)}`).join("、")} ${unit}` : "—",
    p: num(w.p),
    reason: wr.length ? null : "板數不足",
  });
  const prof = calcBoardProfileXY(A.rows, m, { bins: 10 });
  for (const [axis, ax] of [["X", prof.xAxis], ["Y", prof.yAxis]] as const) {
    factors.push({
      key: "pos" + axis,
      name: `板面 ${axis} 方向位置`,
      detail: ax && !ax.degenerate ? `每 100 mm 變化 ${f1(ax.slopePer100mm)} ${unit}（${f1(ax.min)}–${f1(ax.max)} mm）` : "—",
      p: ax && !ax.degenerate ? num(ax.p) : NaN,
      ...(ax && !ax.degenerate && Number.isFinite(num(ax.r2)) ? { r2: num(ax.r2) } : {}),
      reason: prof.insufficient ? prof.reason || "座標不足" : ax && ax.degenerate ? `${axis} 座標沒有分布` : null,
    });
  }

  return {
    metric: m,
    label: info ? info.label : m,
    unit,
    corr: { keys: adv.corr.ms, labels: adv.corr.ms.map(label), m: adv.corr.m, n: adv.corr.n, zeroVar: (adv.corr.zeroVar || []).map(label) },
    variance: calcVarianceComponents(A.rows, m),
    factors,
    multiVari: calcMultiVari(A.rows, m, A.boards, 30),
    groupCount: new Set(A.rows.map((r) => String(r.group ?? "").trim() || "未分類")).size,
    checks: (A.xv ? A.xv.rows : []).map((r) => ({ k: r.k, src: r.src, st: st4(r.st), ev: r.ev })),
  };
}

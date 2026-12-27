/* 應用層：第 1 層「大方向」用的綜合統計。
   6 個量測項目同時列出（平均、σ、最差群組 Cpk、超規比例、各板平均趨勢），
   另有「項目 × 元件群組」Cpk 表與失效模式柏拉圖。數字全部取自統計核心 analyze()，這裡只整理，不另算統計。 */
import { analyze } from "../core/analyze.mjs";
import type { Analysis } from "../core/analyze.mjs";
import { buildConclusion } from "./conclusion.mts";
import { DEFECTS, METRICS, metricUnit } from "../domain/state.mjs";
import type { AnalysisState, Spec } from "../domain/state.mjs";

/** 量測項目的固定順序（與概念圖第 1 層總表相同） */
export const METRIC_ORDER = ["volume", "area", "height", "hpct", "offx", "offy"] as const;

export interface MetricSummary {
  key: string;
  label: string;
  unit: string;
  spec: Spec | null;
  n: number;
  mean: number;
  sd: number;
  /** 範圍內最差元件群組的 Cpk（只有一個群組時就是該群組） */
  cpk: number;
  /** cpk 取自哪個群組；範圍內只有一個群組時為 null */
  cpkGroup: string | null;
  /** 超出規格的焊墊比例（%），沒有規格時為 null */
  outPct: number | null;
  /** 各板平均，依板序 */
  trend: number[];
}

export interface HeatCell { metric: string; group: string; cpk: number; n: number }
export interface ParetoBar { code: string; label: string; count: number }

export interface Overview {
  /** 大方向結論：主要是哪種不良、偏多少、在哪裡（一到三句，依資料算出） */
  conclusion: string[];
  metrics: MetricSummary[];
  /** 熱圖的欄序：各群組最差項目的 Cpk 由低到高；沒有 Cpk 的排最後 */
  groups: string[];
  /** heat[i][j]：第 i 個量測項目在第 j 個元件群組的 Cpk；沒有資料時 cpk 為 NaN */
  heat: HeatCell[][];
  pareto: ParetoBar[];
  boards: number;
  pads: number;
  /** 主量測項目（st.metric）的最差群組，與現行總覽、報告的「最差群組」同一來源 */
  worstGroup: string | null;
  worstMetric: string;
}

/** 依 analyze() 的能力結果，取每個元件群組的 Cpk */
function groupCaps(A: Analysis, groupsInScope: string[]): Map<string, { cpk: number; n: number }> {
  const out = new Map<string, { cpk: number; n: number }>();
  const cap = A.cap;
  if (cap && cap.groups && cap.groups.length) {
    for (const g of cap.groups) out.set(g.g, { cpk: g.cpk, n: g.n });
  } else if (cap && groupsInScope.length === 1) {
    const only = groupsInScope[0];
    if (only !== undefined) out.set(only, { cpk: cap.cpk, n: cap.n });
  }
  return out;
}

export function availableMetrics(st: AnalysisState): string[] {
  const has = new Set(st.metrics);
  if (has.has("height") && st.heightUnit !== "unknown") has.add("hpct");
  return METRIC_ORDER.filter((k) => has.has(k));
}

export function buildOverview(st: AnalysisState): Overview {
  const keys = availableMetrics(st);
  const per = keys.map((k) => ({ k, A: analyze({ ...st, metric: k }) }));
  const main = per.find((p) => p.k === st.metric) ?? per[0];
  const groupSet = new Set<string>();
  for (const p of per) for (const r of p.A.rows) groupSet.add(r.group);
  const caps = per.map(({ A }) => groupCaps(A, [...groupSet]));
  const worstOf = new Map([...groupSet].map((g) => [g, Math.min(...caps.map((c) => c.get(g)?.cpk ?? NaN).filter(Number.isFinite), Infinity)]));
  const groups = [...groupSet].sort((a, b) => { const x = worstOf.get(a)!, y = worstOf.get(b)!; return x === y ? a.localeCompare(b, "zh-Hant", { numeric: true }) : x < y ? -1 : 1; });

  const metrics: MetricSummary[] = per.map(({ k, A }) => {
    const cap = A.cap;
    const ppm = cap ? (cap.mixed ? cap.ppmObsAll : cap.ppmObs) : undefined;
    const info = METRICS[k];
    return {
      key: k,
      label: info ? info.label : k,
      unit: metricUnit(k, st),
      spec: A.sp,
      n: A.N,
      mean: A.gMean,
      sd: A.overallSd,
      cpk: cap ? cap.cpk : NaN,
      cpkGroup: cap && cap.mixed && cap.worst ? cap.worst : null,
      outPct: A.hasSpec && typeof ppm === "number" && Number.isFinite(ppm) ? ppm / 1e4 : null,
      trend: A.byBoard.map((b) => b.mean),
    };
  });

  const heat: HeatCell[][] = per.map(({ k }, i) => {
    return groups.map((g) => {
      const c = caps[i].get(g);
      return { metric: k, group: g, cpk: c ? c.cpk : NaN, n: c ? c.n : 0 };
    });
  });

  const paretoSrc = main ? main.A.pareto : {};
  const pareto: ParetoBar[] = Object.entries(paretoSrc)
    .filter(([, n]) => n > 0)
    .map(([code, count]) => ({ code, label: DEFECTS[code] ?? code, count }))
    .sort((a, b) => b.count - a.count);

  const boards = main ? main.A.boards.length : 0;
  const pads = main ? main.A.N : 0;
  const worstGroup = main && main.A.cap && main.A.cap.worst ? main.A.cap.worst : null;
  return { conclusion: buildConclusion(main?.A, per, metrics), metrics, groups, heat, pareto, boards, pads, worstGroup, worstMetric: main ? main.k : st.metric };
}

/** 熱圖要畫的列：高度與高度 % 換算後每個群組的 Cpk 都相同時併成一列，不重複畫兩列一樣的數字 */
export function heatRows(ov: Pick<Overview, "metrics" | "heat">): { key: string; label: string; cells: HeatCell[] }[] {
  const rows = ov.heat.map((cells, i) => ({ key: ov.metrics[i].key, label: ov.metrics[i].label, cells }));
  const h = rows.find((r) => r.key === "height"), p = rows.find((r) => r.key === "hpct");
  const same = (a: number, b: number) => (Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a)) : Number.isFinite(a) === Number.isFinite(b));
  if (!h || !p || !h.cells.every((c, i) => same(c.cpk, p.cells[i].cpk))) return rows;
  return rows.filter((r) => r !== p).map((r) => (r === h ? { ...r, label: `${h.label}、${p.label}` } : r));
}

/** Cpk 熱圖的分級（與概念圖相同：< 1.0、1.0–1.33、≥ 1.33） */
export function cpkBand(cpk: number): "bad" | "warn" | "ok" | "na" {
  if (!Number.isFinite(cpk)) return "na";
  if (cpk < 1) return "bad";
  if (cpk < 1.33) return "warn";
  return "ok";
}

/* 應用層：兩個回合的比較（B 相對 A）。數字全部來自統計核心 compareRuns() 與 detectIssues()，
   這裡只整理成畫面要的欄位，判定字詞、箭頭條件與現行版「試產比較」相同。全板比較，不隨分析範圍變動。 */
import type { Finding } from "../core/issues.mjs";

/** compareRuns() 每個群組（含「整體」）的一側統計 */
export interface RunSide { n: number; nb: number; mu: number; ppk: number; te: number; cv: number; ar: number; rate: number; d: number; ppkGroup?: string }
/** compareRuns() 的一列 */
export interface CompareRow { g: string; a: RunSide; b: RunSide; tTE: { p: number } | null; pD: number | null; dC: number; sigC: boolean; sigTE: boolean; better: string[]; worse: string[]; verdict: string; comparable: boolean; specA: string[]; specB: string[] }

export type Verdict4 = "改善" | "惡化" | "有好有壞" | "無顯著差異" | "無法檢定";
export type Trend = "up" | "down" | null;

export interface CompareLine {
  group: string;
  overall: boolean;
  ar: [number, number];
  te: [number, number];
  teTrend: Trend;
  teP: number | null;
  cv: [number, number];
  ppk: [number, number];
  ppkTrend: Trend;
  ppm: [number, number];
  ppmTrend: Trend;
  ppmP: number | null;
  verdict: string;
  better: string[];
  worse: string[];
  comparable: boolean;
  /** 檢定不可用的項目（轉移效率／不良率／Ppk）；與「檢定後不顯著」分開 */
  untestable: string[];
  /** 效果量 B−A：轉移效率（百分點）、不良率（PPM）、Ppk（無單位） */
  teDiff: number;
  ppmDiff: number;
  ppkDiff: number;
}

export interface IssueCat { cat: string; a: [number, number]; b: [number, number]; change: "減少" | "增加" | "相同" }

export interface CompareView {
  nameA: string;
  nameB: string;
  metric: string;
  verdict: string;
  comparable: boolean;
  specA: string[];
  specB: string[];
  level: "ok" | "ng" | "warn";
  improved: number;
  worsened: number;
  mixed: number;
  ppm: [number, number];
  ppmP: number | null;
  issues: [number, number];
  severe: [number, number];
  lines: CompareLine[];
  cats: IssueCat[];
  /** A 有、B 已消失的問題 */
  gone: string[];
  /** B 的問題；isNew＝A 沒有同類問題 */
  inB: { title: string; isNew: boolean }[];
}

const LEVEL: Record<string, "ok" | "ng" | "warn"> = { 改善: "ok", 惡化: "ng", 有好有壞: "warn", 無顯著差異: "warn", 無法檢定: "warn" };

/** 問題同類比對鍵：去掉板號、序號與數字（與現行版相同） */
export const issueKey = (x: Finding) => (x.cat || "") + "｜" + x.title.replace(/B\d+|PN\d+-\d+/g, "#").replace(/[\d.]+/g, "n");

/** 整體列的 Ppk 取自各回合各自的最差群組；兩回合不同時兩個都寫出，免得把 A 的數字看成同一群組 */
function worstLabel(a?: string | null, b?: string | null) {
  if (a && b && a !== b) return `A ${a}、B ${b}`;
  return b || a || "";
}

/** tgt：體積目標（轉移效率越接近越好），與現行版 specTgtFallback(specs.volume, 100) 相同 */
export function buildCompare(rows: readonly CompareRow[], FA: readonly Finding[], FB: readonly Finding[], o: { nameA: string; nameB: string; metric: string; tgt: number }): CompareView {
  const all = rows.find((x) => x.g === "整體");
  if (!all) throw new Error("兩個回合沒有共同的資料可比較");
  const gs = rows.filter((x) => x.g !== "整體");
  const lines: CompareLine[] = rows.map((x) => ({
    group: x.g === "整體" && x.comparable && (x.b.ppkGroup || x.a.ppkGroup) ? `整體（最差群組 ${worstLabel(x.a.ppkGroup, x.b.ppkGroup)}）` : x.g,
    overall: x.g === "整體",
    ar: [x.a.ar, x.b.ar],
    te: [x.a.te, x.b.te],
    teTrend: x.sigTE ? (Math.abs(x.b.te - o.tgt) < Math.abs(x.a.te - o.tgt) ? "up" : "down") : null,
    teP: x.tTE && Number.isFinite(x.tTE.p) ? x.tTE.p : null,
    cv: [x.a.cv, x.b.cv],
    ppk: [x.a.ppk, x.b.ppk],
    ppkTrend: x.sigC ? (x.dC > 0 ? "up" : "down") : null,
    ppm: [x.a.rate * 1e6, x.b.rate * 1e6],
    ppmTrend: x.pD != null && x.pD < 0.05 && x.a.d + x.b.d >= 5 ? (x.b.rate < x.a.rate ? "up" : "down") : null,
    ppmP: x.pD,
    verdict: x.verdict,
    better: x.better,
    worse: x.worse,
    comparable: x.comparable,
    untestable: !x.comparable ? [] : [
      ...(!(x.tTE && Number.isFinite(x.tTE.p)) ? ["轉移效率"] : []),
      ...(x.pD == null ? ["不良率"] : []),
      ...(!Number.isFinite(x.dC) || x.a.nb <= 1 || x.b.nb <= 1 ? ["Ppk"] : []),
    ],
    teDiff: x.b.te - x.a.te,
    ppmDiff: (x.b.rate - x.a.rate) * 1e6,
    ppkDiff: x.dC,
  }));
  const cats = [...new Set([...FA, ...FB].map((x) => x.cat || ""))];
  const cnt = (F: readonly Finding[], c: string, l?: string) => F.filter((x) => (x.cat || "") === c && (!l || x.lv === l)).length;
  const kA = new Set(FA.map(issueKey)), kB = new Set(FB.map(issueKey));
  return {
    nameA: o.nameA,
    nameB: o.nameB,
    metric: o.metric,
    verdict: all.verdict,
    comparable: all.comparable,
    specA: all.specA,
    specB: all.specB,
    level: LEVEL[all.verdict] || "warn",
    improved: gs.filter((x) => x.verdict === "改善").length,
    worsened: gs.filter((x) => x.verdict === "惡化").length,
    mixed: gs.filter((x) => x.verdict === "有好有壞").length,
    ppm: [all.a.rate * 1e6, all.b.rate * 1e6],
    ppmP: all.pD,
    issues: [FA.length, FB.length],
    severe: [FA.filter((x) => x.lv === "ng").length, FB.filter((x) => x.lv === "ng").length],
    lines,
    cats: cats.map((c) => {
      const a = cnt(FA, c), b = cnt(FB, c);
      return { cat: c, a: [cnt(FA, c, "ng"), cnt(FA, c, "warn")], b: [cnt(FB, c, "ng"), cnt(FB, c, "warn")], change: b < a ? "減少" : b > a ? "增加" : "相同" };
    }),
    gone: FA.filter((x) => !kB.has(issueKey(x))).map((x) => x.title),
    inB: FB.map((x) => ({ title: x.title, isNew: !kA.has(issueKey(x)) })),
  };
}

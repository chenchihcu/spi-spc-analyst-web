/* 應用層：總覽最上面的「大方向」結論。只用 analyze() 已算好的不良清單、各板與各群組平均組句子，不另算統計。
   只說看到什麼問題、在哪裡、偏多少；不寫原因（使用者：根因不是這個軟體的目的）。
   缺規格、缺高度單位、沒有不良時，能說多少說多少，不留半句空話。 */
import type { Analysis } from "../core/analyze.mjs";
import { DEFECTS } from "../domain/state.mjs";
import type { MetricSummary } from "./overview.mts";

/** 失效模式 → 看哪個量測項目、偏向哪一邊；印刷偏移有兩軸，不寫單一平均 */
const MODE_OF: Readonly<Record<string, readonly [string[], 1 | -1]>> = {
  HIH: [["height", "hpct"], 1], LOWH: [["height", "hpct"], -1], EXC: [["volume"], 1], INS: [["volume"], -1], BRG: [["area"], 1], LOWA: [["area"], -1],
};
const modeName = (code: string) => (DEFECTS[code] ?? code).split("（")[0].split(" / ")[0];
const int = (n: number) => n.toLocaleString("en-US");
const dec = (n: number) => n.toFixed(1).replace(/\.0$/, "");
const pct = (x: number) => (x > 0 && x < 0.01 ? "不到 1%" : x < 1 && x > 0.99 ? "超過 99%" : `${Math.round(x * 100)}%`);
const top = (m: Map<string, number>) => [...m].reduce<[string, number] | null>((a, b) => (!a || b[1] > a[1] ? b : a), null);

export function buildConclusion(main: Analysis | undefined, per: readonly { k: string; A: Analysis }[], metrics: readonly MetricSummary[]): string[] {
  if (!main) return [];
  if (main.N === 0 && per.every((p) => !p.A.N)) return ["這個範圍內沒有量測資料。"];
  const judged = metrics.filter((m) => m.outPct != null);
  if (!judged.length && !main.defRows.length) return ["沒有規格界限，無法判定不良。"];
  if (!main.defRows.length) {
    const w = metrics.filter((m) => Number.isFinite(m.cpk)).sort((a, b) => a.cpk - b.cpk)[0];
    if (!w) return ["沒有超出規格的焊墊。"];
    return [w.cpk >= 1.33 ? "沒有超出規格的焊墊，各項目最差群組的 Cpk 都在 1.33 以上。" : `沒有超出規格的焊墊，但${w.label}的能力不足：最差${w.cpkGroup ? `群組 ${w.cpkGroup} 的` : ""} Cpk ${w.cpk.toFixed(2)}，低於 1.33。`];
  }
  const bad = main.defRows, ranked = Object.entries(main.pareto).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]), first = ranked[0];
  if (!first) return [];
  const [code, n] = first, share = n / bad.length, name = modeName(code), out: string[] = [];
  out.push(share >= 0.5
    ? `不良以「${name}」為主：${int(bad.length)} 個不良焊墊裡有 ${int(n)} 個（${pct(share)}）。`
    : `不良分散在 ${ranked.length} 種類型，最多的是「${name}」：${int(bad.length)} 個不良焊墊裡有 ${int(n)} 個（${pct(share)}）。`);

  // 偏多少：這個類型對應的項目，平均與目標差多少、多少群組同方向
  const [keys, side] = MODE_OF[code] || [[], 1], hit = keys.map((k) => per.find((p) => p.k === k)).find((p) => p && p.A.sp);
  const m = hit && metrics.find((x) => x.key === hit.k);
  if (hit && m && m.spec && typeof m.spec.tgt === "number" && Number.isFinite(m.spec.tgt) && Number.isFinite(m.mean)) {
    const tgt = m.spec.tgt, d = m.mean - tgt, gs = hit.A.groups || [], same = gs.filter((g) => (g.mean - tgt) * side > 0).length, word = side > 0 ? "偏高" : "偏低";
    const gap = Math.abs(d) < 0.05 ? "和目標相同" : `比目標 ${dec(tgt)} ${d > 0 ? "高" : "低"} ${dec(Math.abs(d))}${tgt ? `（${dec((Math.abs(d) / tgt) * 100)}%）` : ""}`;
    // 群組可以有自己的規格，目標不同時不比較群組個數
    const oneTarget = !hit.A.cap?.groups || new Set(hit.A.cap.groups.map((g) => `${g.lsl}|${g.usl}`)).size <= 1;
    out.push(`${m.label}平均 ${dec(m.mean)} ${m.unit}，${gap}${gs.length > 1 && oneTarget ? `；${gs.length} 個群組裡有 ${same} 個平均${word}` : ""}。`);
  }

  // 在哪裡：集中在一片板、一個群組，還是到處都有
  const rows = bad.filter((r) => (r.codes as string[]).includes(code)), byB = new Map<string, number>(), byG = new Map<string, number>();
  for (const r of rows) { byB.set(r.board, (byB.get(r.board) || 0) + 1); byG.set(r.group, (byG.get(r.group) || 0) + 1); }
  const nB = main.boards.length, nG = (main.groups || []).length, tb = top(byB), tg = top(byG);
  if (tb && nB >= 3 && tb[1] / rows.length >= 0.5) out.push(`「${name}」有 ${pct(tb[1] / rows.length)} 集中在 ${tb[0]} 這片板。`);
  else if (tg && nG >= 3 && tg[1] / rows.length >= 0.5) out.push(`「${name}」有 ${pct(tg[1] / rows.length)} 集中在群組 ${tg[0]}。`);
  else {
    const at = [nB > 1 ? (byB.size === nB ? `每一片板（共 ${nB} 片）` : `${nB} 片板裡的 ${byB.size} 片`) : "", nG > 1 ? (byG.size === nG ? `每一個群組（共 ${nG} 個）` : `${nG} 個群組裡的 ${byG.size} 個`) : ""].filter(Boolean);
    if (at.length) out.push(`「${name}」出現在${at.join("、")}，${(nB < 2 || byB.size / nB >= 0.5) && (nG < 2 || byG.size / nG >= 0.5) ? "不是集中在少數位置" : "沒有單一板或群組占一半以上"}。`);
  }
  return out;
}

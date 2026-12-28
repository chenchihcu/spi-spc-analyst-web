/* 展示層：新版面共用的小型 SVG 圖（長條、折線、散佈、盒鬚）。只畫傳進來的數字，不做統計。
   顏色用 CSS 變數（.svgc 下的 class）。尺寸、字級、線寬、參考線與色盤依 docs/chart-standard.md。 */
import type { KeyboardEvent as RKeyboardEvent, ReactNode, RefObject } from "react";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { scatterXTicks, textWidth, tickPlan, tickShown, xLabels } from "../app/ticks.mts";
import { fmt } from "../app/format.mts";
import { CHART_POINT_CAP, CHART_TABLE_CAP, PARALLEL_CAP, downsampleNote, sampleIndices } from "../app/downsample.mts";
export { tickPlan, tickShown, xLabels };

/** 同一頁板序圖的連動（第 2 層：管制圖、滑動視窗 Ppk、T²）：指到的板號（各圖畫同一條垂直參考線）
    與放大的板序範圍（order 裡的位置，含頭尾）。沒有 Provider 時各圖照常獨立。 */
export interface BoardLink {
  lab: string | null;
  setLab: (l: string | null) => void;
  range: [number, number] | null;
  setRange: (r: [number, number] | null) => void;
  order: Map<string, number>;
}
export const LinkCtx = createContext<BoardLink | null>(null);
/** 放大時只留範圍內的板；不在板序裡的標籤（例如視窗名稱）照常顯示 */
export function inRange(link: BoardLink | null, lab: string) {
  if (!link || !link.range) return true;
  const o = link.order.get(lab);
  return o == null || (o >= link.range[0] && o <= link.range[1]);
}

/** 類別軸標籤：依 xLabels 的位置置中畫出；截斷時以 <title> 揭露全名。
    連板焊墊（「U1-1 · 子板 2」）分兩行：寫成一行會被截掉的正好是子板，看不出是哪個位置 */
function XTicks(props: { xs: number[]; labels: string[]; w: number; y: number; maxChars?: number }) {
  const parts = props.labels.map((t) => /^(.+) · (子板 .+)$/.exec(t)), two = parts.some(Boolean);
  // 排版以兩行中較寬的一行計算寬度
  const wide = props.labels.map((t, i) => { const p = parts[i]; return p ? (textWidth(p[1]) >= textWidth(p[2]) ? p[1] : p[2]) : t; });
  return <>{xLabels(props.xs, wide, 2, props.w - 2, props.maxChars).map((l) => ({ ...l, cut: l.t !== l.full, used: l.full, full: props.labels[l.i] })).map((l) => {
    const p = parts[l.i], y = two ? props.y - 4 : props.y, line = (t: string) => (t === l.used ? l.t : t);
    return <text key={"t" + l.i} x={l.x} y={y} className="tick" textAnchor="middle">{l.cut && <title>{l.full}</title>}{p ? <><tspan x={l.x}>{line(p[1])}</tspan><tspan x={l.x} dy={11}>{line(p[2])}</tspan></> : l.t}</text>;
  })}</>;
}

/** 橫軸名（A2）：置中畫在刻度下方 */
function XTitle(props: { x: number; h: number; title?: string }) {
  return props.title ? <text x={props.x} y={props.h - 5} className="atitle" textAnchor="middle">{props.title}</text> : null;
}

/** 量不到容器寬度時（測試環境）的預設座標寬 */
export const CHART_W0 = 560;
/** 最小座標寬：更窄的容器整張圖等比縮小，不再壓縮版面 */
export const CHART_MIN_W = 240;
/** 時間序列、長條、盒鬚圖的固定高度（px，S2） */
export const CHART_H = 240;
const L = 54, R = 12, T = 14, B = 40;
/** 有縱軸名時，左邊再留 16px 放直書軸名 */
const YT = 16;
/** A5：超色盤時以線型冗餘區分（不只靠顏色）；10 種線型，色盤 p1–p7 重色時線型仍相異 */
const DASHES = ["", "6 3", "2 3", "10 3 2 3", "4 2 1 2", "12 4", "3 3 9 3", "8 2 2 2", "1 3", "14 3 3 3"];
/** 第 k 條系列的顏色 class（p1–p7 循環）與線型（10 種循環）：組合 70 條內不重複 */
export function seriesStyle(k: number): { cls: string; dash: string } {
  return { cls: "p" + ((k % 7) + 1), dash: DASHES[k % DASHES.length] };
}

function scale(lo: number, hi: number, a: number, b: number) {
  const span = hi - lo || 1;
  return (v: number) => b - ((v - lo) / span) * (b - a);
}

/**
 * 量容器寬度（S1）：圖的座標寬＝容器實際 px 寬，字、線、點不隨卡片寬窄放大縮小。
 * 量不到（jsdom、伺服器端）時維持預設寬；容器寬度改變時重新量。
 */
export function useFitWidth(def = CHART_W0): [RefObject<SVGSVGElement | null>, number] {
  const ref = useRef<SVGSVGElement | null>(null);
  const [w, setW] = useState(def);
  useLayoutEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const read = () => {
      const cs = typeof getComputedStyle === "function" ? getComputedStyle(host) : null;
      const pad = cs ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) : 0;
      const inner = Math.round(host.clientWidth - pad);
      if (inner > 0) setW((old) => { const nw = Math.max(CHART_MIN_W, inner); return nw !== old ? nw : old; });
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => read());
    ro.observe(host);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** 整齊刻度：在 [lo, hi] 內取 1／2／5 × 10^k 間距的刻度（約 n 個），回傳刻度值與建議小數位數 */
export function niceTicks(lo: number, hi: number, n = 5): { ticks: number[]; digits: number } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return { ticks: Number.isFinite(lo) ? [lo] : [], digits: 1 };
  const raw = (hi - lo) / Math.max(1, n), mag = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / mag;
  let step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * mag;
  const build = (st: number) => {
    const t: number[] = [];
    for (let v = Math.ceil(lo / st - 1e-9) * st; v <= hi + st * 1e-9; v += st) t.push(Math.abs(v) < st * 1e-9 ? 0 : v);
    return t;
  };
  let ticks = build(step);
  // 標準 A1：刻度太少（例如範圍 68–112 只取到 80、100）時改用下一級較小的整齊間距
  const want = Math.min(4, n);
  for (let k = 0; k < 3 && ticks.length < want; k++) {
    // 下一級較小的整齊間距：5→2→1→0.5（× 10 的次方）
    const e = Math.pow(10, Math.floor(Math.log10(step) + 1e-9)), m = Math.round(step / e);
    step = (m >= 5 ? 2 : m >= 2 ? 1 : 0.5) * e;
    ticks = build(step);
  }
  return { ticks, digits: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
}

/** 縱軸刻度數：依繪圖區高度，約每 45px 一個，限 3–6 個（A1） */
export const yTickN = (h: number) => Math.max(3, Math.min(6, Math.round(h / 45)));

/** Y 軸：整齊刻度與淡格線；可加直書軸名（A1、A2） */
function YAxis(props: { lo: number; hi: number; y: (v: number) => number; x0: number; x1: number; h: number; digits?: number; title?: string }) {
  const { ticks, digits } = niceTicks(props.lo, props.hi, yTickN(props.h));
  const mid = (props.y(props.lo) + props.y(props.hi)) / 2;
  return (
    <g className="yaxis">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={props.x0} x2={props.x1} y1={props.y(v)} y2={props.y(v)} className="grid" />
          <text x={props.x0 - 5} y={props.y(v) + 4} className="tick" textAnchor="end">{fmt(v, props.digits ?? digits)}</text>
        </g>
      ))}
      {props.title && <text x={13} y={mid} className="atitle" textAnchor="middle" transform={`rotate(-90 13 ${mid})`}>{props.title}</text>}
    </g>
  );
}

/** 參考線種類（C3）：lim＝越過即判異或不合格（紅虛線），ref＝中心線、目標、零線、其他門檻（灰實線） */
export type RefKind = "lim" | "ref";

/** 圖表資料表（A4）：SVG 只有一句 aria-label，讀屏與鍵盤使用者讀不到逐點數值；
    每張圖下方附摺疊表，數值與圖上同一份資料。第一欄為列名（scope=row），其餘欄右對齊 */
export interface ChartTableData { head: string[]; rows: string[][] }
/** A11 降採樣揭露：原始/顯示數量寫在圖下，不默默丟資料 */
function SampleNote(props: { total: number; shown: number; unit: string; testid?: string }) {
  const note = downsampleNote(props.total, props.shown, props.unit);
  return note ? <p className="mute small" data-testid={props.testid ? props.testid + "-sample" : undefined}>{note}，不良/標記點全留</p> : null;
}
function ChartTable(props: { label: string; testid?: string; table: ChartTableData }) {
  if (!props.table.rows.length) return null;
  // A11：資料表同樣是 DOM，列數有上限並揭露（完整數值仍在統計/匯出）
  const rows = props.table.rows.slice(0, CHART_TABLE_CAP);
  return (
    <details className="small chart-table" data-testid={props.testid ? props.testid + "-table" : undefined}>
      <summary>圖表資料表{rows.length < props.table.rows.length ? `（顯示前 ${rows.length.toLocaleString("zh-Hant")} 列，共 ${props.table.rows.length.toLocaleString("zh-Hant")} 列）` : ""}</summary>
      <div className="scroll">
        <table aria-label={props.label + " 資料表"}>
          <thead>
            <tr>{props.table.head.map((c, i) => <th key={i} scope="col" className={i ? "num" : undefined}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <th scope="row">{row[0]}</th>
                {row.slice(1).map((c, j) => <td key={j} className="num mono">{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** 參考線名稱的基線位置：寫在線上方；線太靠近上緣時改寫在線下方，避免被切掉 */
const refLabelY = (y: number, top?: number) => (top != null && y - 4 < top + 10 ? y + 14 : y - 4);

/** 參考線的名稱與數值，寫在線的右端上方（M6） */
function RefLabel(props: { y: number; text: string; kind?: RefKind; x1: number; top?: number }) {
  const yy = refLabelY(props.y, props.top);
  return <text x={props.x1 - 2} y={yy} className={"rlab" + (props.kind === "ref" ? " rref" : "")} textAnchor="end">{props.text}</text>;
}

type Box = [number, number, number, number];
const hit = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * 長條圖參考線名稱的位置（T4）：依序試右端上方、左端上方、右端下方、左端下方，取第一個不壓到長條、
 * 數值標籤與其他名稱的位置；都會壓到時取第一個不壓到長條的（壓到的數值標籤省略）；再不行維持右端上方（有底色光暈）。
 */
function placeRefLabels(refs: { y: number; text: string }[], left: number, right: number, top: number, bars: Box[], soft: Box[]) {
  const placed: Box[] = [];
  return refs.map((r) => {
    if (!r.text || !Number.isFinite(r.y)) return null;
    const tw = textWidth(r.text), up = refLabelY(r.y, top), down = r.y + 14;
    const cands = [
      { x: right - 2, y: up, anchor: "end" as const },
      { x: left + 2, y: up, anchor: "start" as const },
      { x: right - 2, y: down, anchor: "end" as const },
      { x: left + 2, y: down, anchor: "start" as const },
    ].map((c) => ({ ...c, box: [c.anchor === "end" ? c.x - tw : c.x, c.y - 10, c.anchor === "end" ? c.x : c.x + tw, c.y + 3] as Box }));
    const free = (c: (typeof cands)[number], hard: boolean) => !bars.some((b) => hit(b, c.box)) && !placed.some((b) => hit(b, c.box)) && (!hard || !soft.some((b) => hit(b, c.box)));
    const pick = cands.find((c) => free(c, true)) || cands.find((c) => free(c, false)) || cands[0];
    placed.push(pick.box);
    return pick;
  });
}

/** 點旁的名稱：依 x 排序，與前一個標籤（或 avoid 裡的參考線名稱）太近時改放下方，再不行就往下疊，避免文字互相蓋住 */
function placeLabels(items: { x: number; y: number; t: string }[], right: number, avoid: { x0: number; x1: number; y: number }[] = []) {
  const out = items.map((it) => ({ x: it.x + 7, y: it.y - 7, t: it.t, anchor: "start" as "start" | "end" }));
  const order = items.map((_, i) => i).sort((a, b) => items[a].x - items[b].x);
  const placed: { x0: number; x1: number; y: number }[] = [...avoid];
  for (const i of order) {
    const w = textWidth(out[i].t);
    if (out[i].x + w > right) { out[i].anchor = "end"; out[i].x = items[i].x - 7; }
    const x0 = out[i].anchor === "end" ? out[i].x - w : out[i].x, x1 = x0 + w;
    const cands = [items[i].y - 7, items[i].y + 17, items[i].y - 21, items[i].y + 31, items[i].y - 35, items[i].y + 45, items[i].y - 49, items[i].y + 59, items[i].y - 63, items[i].y + 73];
    // 左右至少隔 4px（系統字比估計寬時仍不相碰）；都會撞到時取撞到最少的位置（不再停在第一個位置與別的名稱疊在一起）
    const clash = (cy: number) => placed.filter((p) => p.x0 < x1 + 4 && x0 < p.x1 + 4 && Math.abs(p.y - cy) < 13).length;
    out[i].y = cands.find((cy) => cy >= 12 && clash(cy) === 0) ?? cands.reduce((a, b) => (clash(b) < clash(a) ? b : a));
    placed.push({ x0, x1, y: out[i].y });
  }
  return out;
}

/** 資料全為非負時，下緣留白不跨到負數（A3） */
function clampLo(lo: number, data: number[]) {
  return lo < 0 && data.length && Math.min(...data) >= 0 ? 0 : lo;
}

/** A10：透明命中區半徑 22px（直徑 44px 觸控目標）；可見點/長條太小，觸控與 tooltip 靠命中區 */
export const HIT_R = 22;
/** 折線節點半徑（M2）：≤ 60 點畫 3.5（直徑 7px），更多點縮為 2.5 */
const nodeR = (n: number) => (n <= 60 ? 3.5 : 2.5);

/** 長條圖：可加對稱的 ±band 虛線（例如自相關的 95% 信賴帶），超過 band 或 flag 為真的長條標紅。
    empty[i] 為真的箱沒有樣本：畫灰色斜紋佔位（不畫成 0），與「值為 0」分開；tips[i] 覆寫該箱的滑鼠提示。 */
export function Bars(props: { labels: string[]; values: number[]; band?: number; lo?: number; hi?: number; flag?: boolean[]; tones?: string[]; empty?: boolean[]; tips?: string[]; ref?: number[]; refLabels?: string[]; refKinds?: RefKind[]; label: string; testid?: string; digits?: number; valueLabels?: boolean; yTitle?: string; xTitle?: string; onBar?: (lab: string) => void; onBarHint?: string; picked?: string | null }) {
  const [svgRef, W] = useFitWidth();
  const hatchId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const H = CHART_H, L0 = L + (props.yTitle ? YT : 0);
  const vals = props.values.map((v) => (Number.isFinite(v) ? v : 0));
  // 參考線一律畫進範圍（例如 Cpk 1.00、1.33），否則全部長條都低於參考線時看不出差多少
  const refs = (props.ref || []).filter(Number.isFinite);
  const lo = props.lo ?? Math.min(0, ...vals, ...refs, props.band != null ? -props.band : 0), hi = props.hi ?? Math.max(0, ...vals, props.band ?? 0, ...refs) * (props.hi == null ? 1.08 : 1);
  const y = scale(lo, hi, T, H - B);
  const n = vals.length, slot = (W - L0 - R) / Math.max(1, n), bw = Math.max(2, Math.min(24, slot * 0.7));
  const red = vals.map((v, i) => (props.flag ? props.flag[i] : props.band != null && Math.abs(v) > props.band));
  // 長條、數值標籤的外框，參考線名稱要避開（T4）
  const cxOf = (i: number) => L0 + i * slot + slot / 2;
  const barBox = vals.map((v, i): Box => [cxOf(i) - bw / 2, Math.min(y(0), y(v)), cxOf(i) + bw / 2, Math.max(y(0), y(v))]);
  const vtxt = vals.map((_, i) => fmt(props.values[i], props.digits ?? 2));
  const vshow = vals.map((_, i) => !!props.valueLabels && Number.isFinite(props.values[i]) && textWidth(vtxt[i]) <= slot - 2);
  const vBox = vals.map((v, i): Box => { const tw = textWidth(vtxt[i]), ty = Math.min(y(0), y(v)) - 4; return [cxOf(i) - tw / 2, ty - 10, cxOf(i) + tw / 2, ty + 3]; });
  const refPos = placeRefLabels((props.ref || []).map((r, k) => ({ y: y(r), text: props.refLabels && Number.isFinite(r) ? props.refLabels[k] || "" : "" })), L0, W - R, T, barBox, vBox.filter((_, i) => vshow[i]));
  // 與參考線名稱重疊的數值標籤省略（V2：值仍在滑鼠提示）
  const vkeep = vBox.map((b, i) => vshow[i] && !refPos.some((p) => p && hit(p.box, b)));
  return (
    <svg ref={svgRef} className="svgc" viewBox={`0 0 ${W} ${H}`} role={props.onBar ? "group" : "img"} aria-label={props.label} data-testid={props.testid} data-bars={n} data-red={red.filter(Boolean).length} data-w={W}>
      {(props.empty?.some(Boolean) || props.values.some((v) => !Number.isFinite(v))) && (
        <defs>
          <pattern id={hatchId} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width={6} height={6} className="na-bg" />
            <line x1={0} y1={0} x2={0} y2={6} className="na-line" />
          </pattern>
        </defs>
      )}
      <YAxis lo={lo} hi={hi} y={y} x0={L0} x1={W - R} h={H - T - B} title={props.yTitle} />
      {props.band != null && (
        <>
          <line x1={L0} x2={W - R} y1={y(props.band)} y2={y(props.band)} className="lim" />
          <line x1={L0} x2={W - R} y1={y(-props.band)} y2={y(-props.band)} className="lim" />
        </>
      )}
      {vals.map((v, i) => {
        const cx = cxOf(i), y0 = y(0), y1 = y(v);
        const vt = vtxt[i];
        const isEmpty = !!props.empty?.[i] || !Number.isFinite(props.values[i]);
        const tip = props.tips?.[i] ?? (isEmpty ? `${props.labels[i]}\n無資料` : `${props.labels[i]}\n${props.yTitle ?? "數值"} ${fmt(props.values[i], props.digits ?? 3)}${red[i] ? "\n越過界限" : ""}${props.onBarHint ? "\n" + props.onBarHint : ""}`);
        return (
          <g key={i}>
            <rect x={cx - bw / 2} y={isEmpty ? y0 - 14 : Math.min(y0, y1)} width={bw} height={isEmpty ? 14 : Math.max(1, Math.abs(y1 - y0))} rx={Math.min(3, bw / 4)} fill={isEmpty ? `url(#${hatchId})` : undefined} className={(isEmpty ? "na-bar" : props.tones ? props.tones[i] : red[i] ? "bad" : "bar") + (props.onBar ? " hit" : "") + (props.picked != null && props.picked === props.labels[i] ? " on" : "")} data-lab={props.labels[i]} data-empty={isEmpty || undefined} tabIndex={props.onBar ? 0 : undefined} role={props.onBar ? "button" : undefined} aria-label={props.onBar ? `${props.labels[i]} ${fmt(props.values[i], props.digits ?? 3)}` : undefined} onKeyDown={props.onBar ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); props.onBar!(props.labels[i]); } } : undefined} data-tip={tip} onClick={props.onBar ? () => props.onBar!(props.labels[i]) : undefined} />
            {/* A10：命中區＝整個槽寬 × 繪圖區高（長條可窄至 2px、高 1px，觸控點不到） */}
            <rect x={L0 + i * slot} y={T} width={slot} height={H - T - B} className="hit-area" aria-hidden="true" data-tip={tip} onClick={props.onBar ? () => props.onBar!(props.labels[i]) : undefined} />
            {vkeep[i] && <text x={cx} y={Math.min(y0, y1) - 4} className="vlab" textAnchor="middle">{vt}</text>}
          </g>
        );
      })}
      <XTicks xs={vals.map((_, i) => L0 + i * slot + slot / 2)} labels={props.labels} w={W} y={H - B + 16} />
      <XTitle x={(L0 + W - R) / 2} h={H} title={props.xTitle} />
      <line x1={L0} x2={W - R} y1={y(0)} y2={y(0)} className="axis" />
      {/* 參考線在長條之上，名稱最後畫，才不會被長條蓋住 */}
      {(props.ref || []).map((r, i) => <line key={"r" + i} x1={L0} x2={W - R} y1={y(r)} y2={y(r)} className={props.refKinds?.[i] ?? "lim"} />)}
      {refPos.map((p, k) => (p ? <text key={"rl" + k} x={p.x} y={p.y} className={"rlab" + (props.refKinds?.[k] === "ref" ? " rref" : "")} textAnchor={p.anchor}>{props.refLabels![k]}</text> : null))}
    </svg>
  );
}

/** 折線圖：每點一個值與一條界限（界限可每點不同），超出界限或 flag 為真的點標紅 */
export function LineLimit(props: { labels: string[]; values: number[]; yRange?: [number, number]; err?: (number | null)[]; limit?: number[]; center?: number; centerLabel?: string; limitLabel?: string; flag?: boolean[]; label: string; testid?: string; digits?: number; yTitle?: string; xTitle?: string; onPoint?: (lab: string) => void; link?: boolean }) {
  const [svgRef, W] = useFitWidth();
  // 板序連動：放大時只畫範圍內的板，指到的板畫垂直參考線
  const ctx = useContext(LinkCtx), link = props.link ? ctx : null;
  const keep = props.labels.map((_, i) => i).filter((i) => inRange(link, props.labels[i]));
  const labels = keep.map((i) => props.labels[i]), values = keep.map((i) => props.values[i]);
  const limit = props.limit && keep.map((i) => props.limit![i]), flag = props.flag && keep.map((i) => props.flag![i]);
  const hov = link && link.lab != null ? labels.indexOf(link.lab) : -1;
  const H = CHART_H, L0 = L + (props.yTitle ? YT : 0);
  const fin = (a: number[]) => a.filter(Number.isFinite);
  const all = [...fin(values), ...fin(limit || []), ...(props.center != null && Number.isFinite(props.center) ? [props.center] : [])];
  let lo = Math.min(...all), hi = Math.max(...all);
  if (!all.length) { lo = 0; hi = 1; }
  const pad = (hi - lo) * 0.08 || 1;
  lo = clampLo(lo - pad, all); hi += pad;
  if (props.yRange) [lo, hi] = props.yRange; // A8：跨圖共用 y 範圍，可直接比較
  const y = scale(lo, hi, T, H - B), n = values.length;
  const x = (i: number) => L0 + ((W - L0 - R) * (n > 1 ? i / (n - 1) : 0.5));
  const red = values.map((v, i) => (flag ? flag[i] : limit ? v > limit[i] : false));
  const path = (vs: number[]) => vs.map((v, i) => (Number.isFinite(v) ? `${i && Number.isFinite(vs[i - 1]) ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}` : "")).join("");
  const r0 = nodeR(n);
  return (
    <svg ref={svgRef} className="svgc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.label} data-testid={props.testid} data-points={n} data-red={red.filter(Boolean).length} data-w={W}>
      <YAxis lo={lo} hi={hi} y={y} x0={L0} x1={W - R} h={H - T - B} title={props.yTitle} />
      {props.center != null && Number.isFinite(props.center) && <line x1={L0} x2={W - R} y1={y(props.center)} y2={y(props.center)} className="ref" />}
      {limit && <path d={path(limit)} className="lim" fill="none" />}
      {hov >= 0 && <line x1={x(hov)} x2={x(hov)} y1={T} y2={H - B} className="hov" />}
      <path d={path(values)} className="ln" fill="none" />
      {props.err && values.map((v, i) => (Number.isFinite(v) && props.err![i] != null && Number.isFinite(props.err![i]) ? <g key={"e" + i} className="errbar"><line x1={x(i)} x2={x(i)} y1={y(v - props.err![i]!)} y2={y(v + props.err![i]!)} /><line x1={x(i) - 4} x2={x(i) + 4} y1={y(v - props.err![i]!)} y2={y(v - props.err![i]!)} /><line x1={x(i) - 4} x2={x(i) + 4} y1={y(v + props.err![i]!)} y2={y(v + props.err![i]!)} /></g> : null))}
      {values.map((v, i) => {
        if (!Number.isFinite(v)) return null;
        const tip = `${labels[i]}\n${props.yTitle ?? "數值"} ${fmt(v, props.digits ?? 3)}${limit ? `\n${props.limitLabel ? props.limitLabel.replace(/\s*[-\d.,]+$/, "") : "界限"} ${fmt(limit[i], props.digits ?? 3)}` : ""}${red[i] ? "\n越過界限" : ""}`;
        // A10：命中區寬＝相鄰點距（上限 44px、不與鄰點重疊）、高＝繪圖區；可見點只有 7px
        const hw = Math.min(HIT_R * 2, n > 1 ? (W - L0 - R) / (n - 1) : HIT_R * 2);
        return (
          <g key={i}>
            <circle cx={x(i)} cy={y(v)} r={red[i] ? 5 : r0} className={(red[i] ? "bad" : "pt") + (i === hov ? " on" : "")} data-lab={labels[i]} onPointerEnter={link ? () => link.setLab(labels[i]) : undefined} onPointerLeave={link ? () => link.setLab(null) : undefined} data-tip={tip} onClick={props.onPoint ? () => props.onPoint!(labels[i]) : undefined} />
            <rect x={x(i) - hw / 2} y={T} width={hw} height={H - T - B} className="hit-area" aria-hidden="true" data-tip={tip} onPointerEnter={link ? () => link.setLab(labels[i]) : undefined} onPointerLeave={link ? () => link.setLab(null) : undefined} onClick={props.onPoint ? () => props.onPoint!(labels[i]) : undefined} />
          </g>
        );
      })}
      {props.center != null && Number.isFinite(props.center) && props.centerLabel && <RefLabel y={y(props.center)} x1={W - R} top={T} kind="ref" text={props.centerLabel} />}
      {limit && props.limitLabel && Number.isFinite(limit[limit.length - 1]) && <RefLabel y={y(limit[limit.length - 1])} x1={W - R} top={T} text={props.limitLabel} />}
      <XTicks xs={labels.map((_, i) => x(i))} labels={labels} w={W} y={H - B + 16} maxChars={6} />
      <XTitle x={(L0 + W - R) / 2} h={H} title={props.xTitle} />
    </svg>
  );
}

/** 散佈圖：x、y 兩組值；hl 為真的點標紅；可加參考線（refX／refY＝灰實線，refXs／refYs＝紅虛線界限） */
export function Scatter(props: { xs: number[]; ys: number[]; hl?: boolean[]; cls?: string[]; names?: string[]; xLabel: string; yLabel: string; label: string; refX?: number; refY?: number; refYLabel?: string; refXs?: number[]; refXLabels?: string[]; refYs?: number[]; refYLabels?: string[]; line?: [number, number, number, number]; xRange?: [number, number]; yRange?: [number, number]; testid?: string; square?: boolean; paths?: { pts: { x: number; y: number }[]; cls: string; under?: boolean }[]; marks?: { x: number; y: number; cls: string; label: string }[]; onPoint?: (i: number) => void; pointHint?: string; ids?: string[] }) {
  const [svgRef, W] = useFitWidth();
  const L0 = L + YT;
  const ptsAll = props.xs.map((x, i) => [x, props.ys[i], props.hl ? props.hl[i] : false, props.cls ? props.cls[i] : "", i] as const).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
  // A11：DOM 點數上限；軸範圍仍由全部點決定，不良/標記點（hl、bad、z-warn）全留，圖下揭露原始/顯示
  const pts = sampleIndices(ptsAll.length, CHART_POINT_CAP, ptsAll.flatMap((p, i) => (p[2] || p[3] === "bad" || p[3] === "z-warn" ? [i] : []))).map((i) => ptsAll[i]);
  const xsv = ptsAll.map((p) => p[0]), ysv = ptsAll.map((p) => p[1]);
  // 參考線一律畫進範圍（例如 AR 0.66、規格上下限），否則圖說提到的線看不到
  const rxs = [props.refX ?? NaN, ...(props.refXs || [])].filter(Number.isFinite), rys = [props.refY ?? NaN, ...(props.refYs || [])].filter(Number.isFinite);
  let x0 = Math.min(...xsv, ...rxs), x1 = Math.max(...xsv, ...rxs), y0 = Math.min(...ysv, ...rys), y1 = Math.max(...ysv, ...rys);
  if (!ptsAll.length) { x0 = 0; x1 = 1; y0 = 0; y1 = 1; }
  if (props.square) { const m = Math.max(Math.abs(x0), Math.abs(x1), Math.abs(y0), Math.abs(y1)); x0 = y0 = -m; x1 = y1 = m; }
  if (props.xRange) [x0, x1] = props.xRange;
  if (props.yRange) [y0, y1] = props.yRange;
  // 高度（S3）：一般散佈高寬比 0.55、限 240–380；兩軸同單位（square 或範圍相同）時繪圖區正方形、置中
  const same = props.square || (props.xRange && props.yRange && props.xRange[0] === props.yRange[0] && props.xRange[1] === props.yRange[1]);
  const side = Math.min(360, W - L0 - R);
  const H = same ? side + T + B : Math.round(Math.min(380, Math.max(240, W * 0.55)));
  const pl = same ? L0 + Math.max(0, (W - L0 - R - side) / 2) : L0, pr = same ? pl + side : W - R;
  const px = (x1 - x0) * 0.05 || 1, py = (y1 - y0) * 0.05 || 1;
  const sx = (v: number) => pl + ((v - (x0 - px)) / (x1 - x0 + 2 * px)) * (pr - pl);
  const sy = scale(y0 - py, y1 + py, T, H - B);
  const pathOf = (a: { x: number; y: number }[]) => a.map((q, j) => `${j ? "L" : "M"}${sx(q.x).toFixed(1)},${sy(q.y).toFixed(1)}`).join("");
  const xt = niceTicks(x0 - px, x1 + px, Math.max(3, Math.min(8, Math.round((pr - pl) / 90))));
  // 點的大小與透明度（M4）：≤ 200 點不透明 7px，更多點 5px、0.6 透明度看得出密度
  const dense = pts.length > 200;
  // 直立參考線名稱（T4）：寫在線右側、上緣；右邊放不下時改寫在線左側；和前一個名稱重疊時往下一列
  const rxPlaced: { x0: number; x1: number; y: number }[] = [];
  const rxl = (props.refXs || []).map((v, i) => {
    const t = props.refXLabels && props.refXLabels[i];
    if (!t || !Number.isFinite(v)) return null;
    const tw = textWidth(t), flip = sx(v) + 4 + tw > W - 2;
    const x = flip ? sx(v) - 4 : sx(v) + 4, x0 = flip ? x - tw : x, x1 = x0 + tw;
    let y = T + 12;
    while (rxPlaced.some((p) => p.x0 < x1 + 4 && x0 < p.x1 + 4 && Math.abs(p.y - y) < 13)) y += 14;
    rxPlaced.push({ x0, x1, y });
    return { t, x, y, x0, x1, anchor: (flip ? "end" : "start") as "end" | "start" };
  });
  const rN = dense ? 2.5 : 3.5;
  // 可點的散佈點也能用鍵盤選（健檢 M14）；點太多時逐點 Tab 不實用，只在 300 點以內給每點一個停駐點
  const kbd = pts.length <= 300;
  return (
    <>
    <svg ref={svgRef} className={"svgc" + (dense ? " dense" : "")} viewBox={`0 0 ${W} ${H}`} role={props.onPoint ? "group" : "img"} aria-label={props.label} data-testid={props.testid} data-points={pts.length} data-points-total={ptsAll.length} data-w={W}>
      <YAxis lo={y0 - py} hi={y1 + py} y={sy} x0={pl} x1={pr} h={H - T - B} />
      {xt.ticks.map((v) => <line key={"gx" + v} x1={sx(v)} x2={sx(v)} y1={T} y2={H - B} className="grid" />)}
      {scatterXTicks(xt.ticks.map((v) => ({ x: sx(v), t: fmt(v, xt.digits) })), pl, pr).map((k) => (
        <text key={"x" + k.t} x={k.x} y={H - B + 16} className="tick" textAnchor={k.anchor}>{k.t}</text>
      ))}
      <text x={(pl + pr) / 2} y={H - 5} className="atitle" textAnchor="middle">{props.xLabel}</text>
      <text x={pl - 57} y={(T + H - B) / 2} className="atitle" textAnchor="middle" transform={`rotate(-90 ${pl - 57} ${(T + H - B) / 2})`}>{props.yLabel}</text>
      {props.refX != null && <line x1={sx(props.refX)} x2={sx(props.refX)} y1={T} y2={H - B} className="ref" />}
      {props.refY != null && <line x1={pl} x2={pr} y1={sy(props.refY)} y2={sy(props.refY)} className="ref" />}
      {(props.refXs || []).map((v, i) => <line key={"rx" + i} x1={sx(v)} x2={sx(v)} y1={T} y2={H - B} className="lim" />)}
      {(props.refYs || []).map((v, i) => <line key={"ry" + i} x1={pl} x2={pr} y1={sy(v)} y2={sy(v)} className="lim" />)}
      {props.line && <line x1={sx(props.line[0])} y1={sy(props.line[1])} x2={sx(props.line[2])} y2={sy(props.line[3])} className="ref" />}
      {(props.paths || []).filter((pa) => pa.under).map((pa, i) => <path key={"u" + i} d={pathOf(pa.pts)} className={pa.cls} fill="none" />)}
      {pts.map(([a, b, h, c, k], i) => (
        c === "bad" || c === "z-warn" ? (
          // A5：風險＝▲、注意＝◆（形狀冗餘，不只靠顏色）；透明 circle 保留命中區/鍵盤/完整提示
          <g key={i}>
            <polygon data-shape={c === "bad" ? "triangle" : "diamond"} points={c === "bad" ? `${sx(a)},${sy(b) - 6} ${sx(a) - 5.5},${sy(b) + 4.5} ${sx(a) + 5.5},${sy(b) + 4.5}` : `${sx(a)},${sy(b) - 6} ${sx(a) + 5},${sy(b)} ${sx(a)},${sy(b) + 6} ${sx(a) - 5},${sy(b)}`} className={c} pointerEvents="none" />
            <circle cx={sx(a)} cy={sy(b)} r={props.onPoint ? HIT_R : 12} fill="transparent" className={(props.onPoint ? "hit " : "") + "hit-area"} data-i={k} data-tip={`${props.ids && props.ids[k] ? props.ids[k] + "\n" : props.names && props.names[k] ? props.names[k] + "\n" : ""}${props.xLabel} ${fmt(a, 2)}\n${props.yLabel} ${fmt(b, 2)}${props.onPoint && props.pointHint ? "\n" + props.pointHint : ""}`} onClick={props.onPoint ? () => props.onPoint!(k) : undefined} {...(props.onPoint && kbd ? { tabIndex: 0, role: "button", "aria-label": `${props.ids && props.ids[k] ? props.ids[k] : props.names && props.names[k] ? props.names[k] : "第 " + (k + 1) + " 點"}：${props.xLabel} ${fmt(a, 2)}，${props.yLabel} ${fmt(b, 2)}`, onKeyDown: (e: RKeyboardEvent<SVGCircleElement>) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); props.onPoint!(k); } } } : {})} />
          </g>
        ) : (
        <g key={i}>
          <circle data-shape="circle" cx={sx(a)} cy={sy(b)} r={h ? 4.5 : c ? 4 : rN} className={(c || (h ? "bad" : "dot")) + (props.onPoint ? " hit" : "")} data-i={k} data-tip={`${props.ids && props.ids[k] ? props.ids[k] + "\n" : props.names && props.names[k] ? props.names[k] + "\n" : ""}${props.xLabel} ${fmt(a, 2)}\n${props.yLabel} ${fmt(b, 2)}${props.onPoint && props.pointHint ? "\n" + props.pointHint : ""}`} onClick={props.onPoint ? () => props.onPoint!(k) : undefined} {...(props.onPoint && kbd ? { tabIndex: 0, role: "button", "aria-label": `${props.ids && props.ids[k] ? props.ids[k] : props.names && props.names[k] ? props.names[k] : "第 " + (k + 1) + " 點"}：${props.xLabel} ${fmt(a, 2)}，${props.yLabel} ${fmt(b, 2)}`, onKeyDown: (e: RKeyboardEvent<SVGCircleElement>) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); props.onPoint!(k); } } } : {})} />
          {/* A10：可點散佈點透明命中圓 r=22（44px）；只看 tooltip 時 r=12；點太多（>300）不加，避免 DOM 膨脹與誤選鄰點 */}
          {kbd && <circle cx={sx(a)} cy={sy(b)} r={props.onPoint ? HIT_R : 12} className="hit-area" aria-hidden="true" data-tip={`${props.ids && props.ids[k] ? props.ids[k] + "\n" : props.names && props.names[k] ? props.names[k] + "\n" : ""}${props.xLabel} ${fmt(a, 2)}\n${props.yLabel} ${fmt(b, 2)}${props.onPoint && props.pointHint ? "\n" + props.pointHint : ""}`} onClick={props.onPoint ? () => props.onPoint!(k) : undefined} />}
        </g>
        )
      ))}
      {props.names && ptsAll.length <= 12 && placeLabels(pts.map(([a, b, , , k]) => ({ x: sx(a), y: sy(b), t: props.names![k] || "" })), pr, [...(props.refY != null && props.refYLabel ? [{ x0: pr - 2 - textWidth(props.refYLabel), x1: pr - 2, y: refLabelY(sy(props.refY), T) }] : []), ...rxl.flatMap((l) => (l ? [{ x0: l.x0, x1: l.x1, y: l.y }] : []))]).map((l, i) => (l.t ? <text key={"n" + i} x={l.x} y={l.y} className="plab" textAnchor={l.anchor}>{l.t}</text> : null))}
      {/* 橢圓、規格框與質心疊在密集散點上：先畫一層底色光暈，線才分得出來（C4） */}
      {(props.paths || []).filter((pa) => !pa.under).map((pa, i) => {
        const d = pathOf(pa.pts);
        return (
          <g key={"p" + i}>
            <path d={d} className="halo" fill="none" />
            <path d={d} className={pa.cls} fill="none" />
          </g>
        );
      })}
      {(props.marks || []).map((mk, i) => {
        const d = `M${sx(mk.x) - 6},${sy(mk.y) - 6}L${sx(mk.x) + 6},${sy(mk.y) + 6}M${sx(mk.x) - 6},${sy(mk.y) + 6}L${sx(mk.x) + 6},${sy(mk.y) - 6}`;
        return (
          <g key={"m" + i}>
            <path d={d} className="halo" fill="none" />
            <g className={mk.cls} data-tip={mk.label}>
              <path d={d} />
            </g>
          </g>
        );
      })}
      {props.refY != null && props.refYLabel && <RefLabel y={sy(props.refY)} x1={pr} top={T} kind="ref" text={props.refYLabel} />}
      {(props.refYs || []).map((v, i) => (props.refYLabels && props.refYLabels[i] ? <RefLabel key={"ryl" + i} y={sy(v)} x1={pr} top={T} text={props.refYLabels[i]} /> : null))}
      {rxl.map((l, i) => (l ? <text key={"rxl" + i} x={l.x} y={l.y} className="rlab" textAnchor={l.anchor}>{l.t}</text> : null))}
    </svg>
    <SampleNote total={ptsAll.length} shown={pts.length} unit="點" testid={props.testid} />
    </>
  );
}

/** 盒鬚圖：每組五數（最小、Q1、中位、Q3、最大）；可加上下規格線。
    table：資料表內容覆寫（借用盒形畫平均±信賴區間時，五數表頭會誤標，呼叫端須傳正確表頭與列） */
export function Boxes(props: { labels: string[]; q: [number, number, number, number, number][]; hl?: boolean[]; lsl?: number | null; usl?: number | null; label: string; testid?: string; yTitle?: string; tip?: (i: number) => string; table?: ChartTableData }) {
  const [svgRef, W] = useFitWidth();
  const H = CHART_H, L0 = L + (props.yTitle ? YT : 0);
  const all = props.q.flat().filter(Number.isFinite).concat([props.lsl, props.usl].filter((v): v is number => v != null && Number.isFinite(v)));
  let lo = Math.min(...all), hi = Math.max(...all);
  if (!all.length) { lo = 0; hi = 1; }
  const pad = (hi - lo) * 0.08 || 1;
  const y = scale(lo - pad, hi + pad, T, H - B), n = props.q.length, slot = (W - L0 - R) / Math.max(1, n);
  const table = props.table || { head: ["", "最小", "Q1", "中位", "Q3", "最大"], rows: props.q.map((q, i) => [props.labels[i] || "", ...q.map((v) => (Number.isFinite(v) ? fmt(v, 1) : "無資料"))]) };
  return (
    <>
    <svg ref={svgRef} className="svgc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.label} data-testid={props.testid} data-boxes={n} data-red={(props.hl || []).filter(Boolean).length} data-w={W}>
      <YAxis lo={lo - pad} hi={hi + pad} y={y} x0={L0} x1={W - R} h={H - T - B} title={props.yTitle} />
      {props.q.map(([mn, q1, md, q3, mx], i) => {
        const cx = L0 + i * slot + slot / 2, w = Math.max(4, Math.min(40, slot * 0.55));
        return (
          <g key={i}>
            <line x1={cx} x2={cx} y1={y(mx)} y2={y(mn)} className="whisk" />
            <rect x={cx - w / 2} y={y(q3)} width={w} height={Math.max(1, y(q1) - y(q3))} className={props.hl && props.hl[i] ? "box boxbad" : "box"} data-tip={props.tip ? props.tip(i) : `${props.labels[i]}\n${props.yTitle ? props.yTitle + "\n" : ""}中位 ${fmt(md, 1)}\nQ1 ${fmt(q1, 1)}、Q3 ${fmt(q3, 1)}\n範圍 ${fmt(mn, 1)}–${fmt(mx, 1)}`} />
            <line x1={cx - w / 2} x2={cx + w / 2} y1={y(md)} y2={y(md)} className="med" />
            {/* A10：命中區＝整個槽寬 × 繪圖區高（盒可窄至 4px） */}
            <rect x={L0 + i * slot} y={T} width={slot} height={H - T - B} className="hit-area" aria-hidden="true" data-tip={props.tip ? props.tip(i) : `${props.labels[i]}\n${props.yTitle ? props.yTitle + "\n" : ""}中位 ${fmt(md, 1)}\nQ1 ${fmt(q1, 1)}、Q3 ${fmt(q3, 1)}\n範圍 ${fmt(mn, 1)}–${fmt(mx, 1)}`} />
          </g>
        );
      })}
      <XTicks xs={props.q.map((_, i) => L0 + i * slot + slot / 2)} labels={props.labels} w={W} y={H - B + 16} maxChars={6} />
      {props.lsl != null && Number.isFinite(props.lsl) && <line x1={L0} x2={W - R} y1={y(props.lsl)} y2={y(props.lsl)} className="lim" />}
      {props.usl != null && Number.isFinite(props.usl) && <line x1={L0} x2={W - R} y1={y(props.usl)} y2={y(props.usl)} className="lim" />}
      {props.lsl != null && Number.isFinite(props.lsl) && <RefLabel y={y(props.lsl)} x1={W - R} top={T} text={`LSL ${fmt(props.lsl, 1)}`} />}
      {props.usl != null && Number.isFinite(props.usl) && <RefLabel y={y(props.usl)} x1={W - R} top={T} text={`USL ${fmt(props.usl, 1)}`} />}
    </svg>
    <ChartTable label={props.label} testid={props.testid} table={table} />
    </>
  );
}

/** 圖下方的圖例列 */
/** 圖表即時提示：任何圖裡帶 data-tip 的元素（點、長條、盒子、焊墊），滑鼠移上去立刻顯示；
    手機與觸控筆點一下顯示、點別處收起；捲動或按 Esc 收起。整頁只掛一個（App 最外層）。
    內容是純文字，用「\n」分行。取代原生 <title>（要停約 1 秒才出現，觸控裝置看不到）。 */
export function ChartTip() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const pinned = useRef(false);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const find = (t: EventTarget | null) => (t && (t as Element).closest ? (t as Element).closest("svg [data-tip]") : null);
    const touchy = (e: Event) => { const k = (e as PointerEvent).pointerType; return k === "touch" || k === "pen"; };
    const show = (el: Element, e: MouseEvent) => setTip({ text: el.getAttribute("data-tip") || "", x: e.clientX, y: e.clientY });
    const over = (e: Event) => {
      if (touchy(e)) return;
      const el = find(e.target);
      if (el) { pinned.current = false; show(el, e as MouseEvent); } else if (!pinned.current) setTip(null);
    };
    const move = (e: Event) => {
      if (touchy(e) || pinned.current) return;
      const el = find(e.target);
      if (el) show(el, e as MouseEvent);
    };
    const out = (e: Event) => {
      if (touchy(e) || pinned.current) return;
      if (!find((e as MouseEvent).relatedTarget)) setTip(null);
    };
    const down = (e: Event) => {
      if (!touchy(e)) return;
      const el = find(e.target);
      if (el) { pinned.current = true; show(el, e as MouseEvent); } else { pinned.current = false; setTip(null); }
    };
    const hide = () => { pinned.current = false; setTip(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerout", out);
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", hide, true);
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", hide, true);
    };
  }, []);
  // 放在指標右下方；超出視窗時改放左邊或上方
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !tip) return;
    const w = el.offsetWidth, h = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight, gap = 14;
    let left = tip.x + gap, top = tip.y + gap;
    if (left + w > vw - 8) left = Math.max(8, tip.x - gap - w);
    if (top + h > vh - 8) top = Math.max(8, tip.y - gap - h);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [tip]);
  if (!tip || !tip.text) return null;
  return (
    <div ref={box} className="ctip" role="tooltip" data-testid="chart-tip" style={{ left: tip.x + 14, top: tip.y + 14 }}>
      {tip.text.split("\n").map((l, i) => (i === 0 ? <b key={i}>{l}</b> : <span key={i}>{l}</span>))}
    </div>
  );
}

export function Legend(props: { children: ReactNode }) {
  return <p className="legend small">{props.children}</p>;
}

/** 多條折線：同一組 x 標籤，每條一個 class（p1–p7 分類色、ci 信賴界限虛線） */
export function Lines(props: { labels: string[]; yRange?: [number, number]; directLabels?: boolean; series: { name: string; values: (number | null)[]; cls: string; dash?: string; err?: (number | null)[] }[]; label: string; testid?: string; digits?: number; yTitle?: string; xTitle?: string }) {
  const [svgRef, W] = useFitWidth();
  const H = CHART_H, L0 = L + (props.yTitle ? YT : 0);
  const all = props.series.flatMap((s) => s.values).filter((v): v is number => v != null && Number.isFinite(v));
  let lo = Math.min(...all), hi = Math.max(...all);
  if (!all.length) { lo = 0; hi = 1; }
  const pad = (hi - lo) * 0.08 || 1;
  lo = clampLo(lo - pad, all); hi += pad;
  if (props.yRange) [lo, hi] = props.yRange; // A8：跨圖共用 y 範圍，可直接比較
  const y = scale(lo, hi, T, H - B), n = props.labels.length;
  const x = (i: number) => L0 + ((W - L0 - R) * (n > 1 ? i / (n - 1) : 0.5));
  const ok = (v: number | null): v is number => v != null && Number.isFinite(v);
  const path = (vs: (number | null)[]) => vs.map((v, i) => (ok(v) ? `${i && ok(vs[i - 1]) ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}` : "")).join("");
  const r0 = nodeR(n);
  const dg = props.digits ?? 2;
  const table = { head: ["", ...props.series.map((s) => s.name)], rows: props.labels.map((lab, i) => [lab, ...props.series.map((s) => { const v = s.values[i], e = s.err && s.err[i]; return ok(v) ? fmt(v, dg) + (e != null && Number.isFinite(e) ? ` ± ${fmt(e, dg)}` : "") : "無資料"; })]) };
  return (
    <>
    <svg ref={svgRef} className="svgc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.label} data-testid={props.testid} data-points={n} data-series={props.series.length} data-w={W}>
      <YAxis lo={lo} hi={hi} y={y} x0={L0} x1={W - R} h={H - T - B} title={props.yTitle} />
      {props.series.map((s, k) => (
        <g key={k} className={s.cls}>
          <path d={path(s.values)} fill="none" strokeDasharray={(s.dash ?? (props.directLabels ? seriesStyle(k).dash : "")) || undefined} />
          {s.err && s.values.map((v, i) => (ok(v) && s.err![i] != null && Number.isFinite(s.err![i]) ? <line key={"e" + i} className="errbar" x1={x(i)} x2={x(i)} y1={y(v - s.err![i]!)} y2={y(v + s.err![i]!)} /> : null))}
          {s.values.map((v, i) => (ok(v) ? (
            <g key={i}>
              <circle cx={x(i)} cy={y(v)} r={r0} data-tip={`${props.labels[i]}\n${s.name} ${fmt(v, props.digits ?? 2)}${props.yTitle ? "（" + props.yTitle + "）" : ""}`} />
              <circle cx={x(i)} cy={y(v)} r={12} className="hit-area" aria-hidden="true" data-tip={`${props.labels[i]}\n${s.name} ${fmt(v, props.digits ?? 2)}${props.yTitle ? "（" + props.yTitle + "）" : ""}`} />
            </g>
          ) : null))}
          {props.directLabels && (() => { const i = s.values.length - 1, v = s.values[i]; return ok(v) ? <text x={x(i) - 4} y={y(v) - 6} className="plab" textAnchor="end">{s.name}</text> : null; })()}
        </g>
      ))}
      <XTicks xs={props.labels.map((_, i) => x(i))} labels={props.labels} w={W} y={H - B + 16} maxChars={7} />
      <XTitle x={(L0 + W - R) / 2} h={H} title={props.xTitle} />
    </svg>
    <ChartTable label={props.label} testid={props.testid} table={table} />
    </>
  );
}

/** 偏移向量圖：每點一支箭頭（偏移 × k），main 為整板平移的粗箭頭；bad 為真畫紅色。維持板面實際長寬比（S4） */
export function Vectors(props: { pts: { x: number; y: number; dx: number; dy: number; bad: boolean }[]; k: number; main?: { x: number; y: number; dx: number; dy: number } | null; label: string; testid?: string }) {
  const [svgRef, W] = useFitWidth();
  // A6：空資料不產 NaN 幾何，寫明無資料
  if (props.pts.length === 0) return <p className="mute small" data-testid={props.testid} role="img" aria-label={props.label}>無資料，無法繪製偏移向量圖</p>;
  const xs = props.pts.map((p) => p.x), ys = props.pts.map((p) => p.y);
  const x0 = Math.min(...xs) - 3, x1 = Math.max(...xs) + 3, y0 = Math.min(...ys) - 3, y1 = Math.max(...ys) + 3;
  const P = 16, bw = Math.max(x1 - x0, 1e-6), bh = Math.max(y1 - y0, 1e-6);
  const HH = Math.round(Math.min(460, Math.max(220, ((W - 2 * P) * bh) / bw + 2 * P)));
  const sc = Math.min((W - 2 * P) / bw, (HH - 2 * P) / bh);
  const ox = (W - bw * sc) / 2, oy = (HH - bh * sc) / 2;
  const px = (x: number, y: number) => [ox + (x - x0) * sc, oy + (y1 - y) * sc] as const;
  const arrow = (x: number, y: number, dx: number, dy: number, cls: string, key: string) => {
    const [ax, ay] = px(x, y), [bx, by] = px(x + dx * props.k, y + dy * props.k);
    const an = Math.atan2(by - ay, bx - ax), hl = Math.min(7, Math.hypot(bx - ax, by - ay) * 0.4);
    return <path key={key} className={cls} d={`M${ax.toFixed(1)},${ay.toFixed(1)}L${bx.toFixed(1)},${by.toFixed(1)}M${bx.toFixed(1)},${by.toFixed(1)}L${(bx - hl * Math.cos(an - 0.45)).toFixed(1)},${(by - hl * Math.sin(an - 0.45)).toFixed(1)}M${bx.toFixed(1)},${by.toFixed(1)}L${(bx - hl * Math.cos(an + 0.45)).toFixed(1)},${(by - hl * Math.sin(an + 0.45)).toFixed(1)}`} fill="none" />;
  };
  // A11：箭頭 DOM 上限，不良全留，圖下揭露原始/顯示；範圍仍由全部點決定
  const shown = sampleIndices(props.pts.length, CHART_POINT_CAP, props.pts.flatMap((p, i) => (p.bad ? [i] : []))).map((i) => props.pts[i]);
  return (
    <>
    <svg ref={svgRef} className="svgc" viewBox={`0 0 ${W} ${HH}`} role="img" aria-label={props.label} data-testid={props.testid} data-points={shown.length} data-points-total={props.pts.length} data-red={props.pts.filter((p) => p.bad).length} data-w={W}>
      <rect className="frame" x={ox - 6} y={oy - 6} width={bw * sc + 12} height={bh * sc + 12} rx={4} />
      <text x={ox + (bw * sc) / 2} y={HH - 2} className="atitle" textAnchor="middle">X (mm) →</text>
      <text x={8} y={oy + (bh * sc) / 2} className="atitle" textAnchor="middle" transform={`rotate(-90 8 ${oy + (bh * sc) / 2})`}>Y (mm) ↑（上為 +Y）</text>
      <text x={ox + bw * sc} y={Math.max(10, oy - 9)} className="tick" textAnchor="end">箭頭：偏移 ×{fmt(props.k * 1000, 0)}</text>
      {shown.map((p, i) => arrow(p.x, p.y, p.dx, p.dy, p.bad ? "vbad" : "vec", "a" + i))}
      {props.main && arrow(props.main.x, props.main.y, props.main.dx, props.main.dy, "vmain", "main")}
    </svg>
    <SampleNote total={props.pts.length} shown={shown.length} unit="點" testid={props.testid} />
    </>
  );
}

/** Parallel brush 的數字輸入替代（A4）：拖曳刷選的鍵盤等價操作。
    離開欄位或按 Enter 套用；兩欄都空＝清除該軸，只填一邊時另一邊補 0／100 並顯示出來；
    下限大於上限自動對調，超出 0–100 夾回範圍，非數字回復原值 */
function BrushNum(props: { axis: string; range?: [number, number]; onApply: (r: [number, number] | null) => void }) {
  const init: [string, string] = props.range ? [String(Math.round(props.range[0])), String(Math.round(props.range[1]))] : ["", ""];
  const [lo, setLo] = useState(init[0]);
  const [hi, setHi] = useState(init[1]);
  const commit = () => {
    if (lo.trim() === "" && hi.trim() === "") { if (props.range) props.onApply(null); return; }
    const a = lo.trim() === "" ? 0 : Number(lo), b = hi.trim() === "" ? 100 : Number(hi);
    if (!Number.isFinite(a) || !Number.isFinite(b)) { setLo(init[0]); setHi(init[1]); return; }
    const clamp = (v: number) => Math.max(0, Math.min(100, v));
    props.onApply([clamp(Math.min(a, b)), clamp(Math.max(a, b))]);
  };
  const field = (v: string, set: (s: string) => void, which: string) => (
    <input
      type="number" className="num-in" min={0} max={100} step={1} value={v}
      aria-label={`${props.axis} 篩選${which} %`}
      onChange={(e) => set(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
    />
  );
  return (
    <span className="brush-num">
      {props.axis} {field(lo, setLo, "下限")}–{field(hi, setHi, "上限")} %
    </span>
  );
}

/** 平行座標：每條線一筆量測，各軸 0–100%；bad 為真畫紅色 */
export function Parallel(props: { axes: string[]; series: { label: string; data: number[]; bad: boolean }[]; label: string; testid?: string }) {
  const [svgRef, W] = useFitWidth();
  const H = CHART_H, n = props.axes.length, y = scale(0, 100, T, H - B);
  // 左右各留半個軸名寬，第一、最後一軸的名稱不被切
  const half = Math.max(...props.axes.map(textWidth), 0) / 2 + 4;
  const x0 = Math.max(L, half), x1 = W - Math.max(R, half);
  const x = (i: number) => x0 + ((x1 - x0) * (n > 1 ? i / (n - 1) : 0.5));
  // 軸上刷選（標準 I12）：在軸上直向拖曳選一段範圍，只留每個有範圍的軸都落在範圍內的線；在軸上短按清除該軸
  const [brush, setBrush] = useState<Record<number, [number, number]>>({});
  const [drag, setDrag] = useState<{ i: number; a: number; b: number } | null>(null);
  const dragRef = useRef<{ i: number; a: number; b: number } | null>(null);
  const put = (v: { i: number; a: number; b: number } | null) => { dragRef.current = v; setDrag(v); };
  const inv = (py: number) => Math.max(0, Math.min(100, (100 * (py - y(0))) / (y(100) - y(0))));
  const toY = (clientY: number) => {
    const el = svgRef.current, r = el ? el.getBoundingClientRect() : null;
    return r && r.height > 0 ? ((clientY - r.top) * H) / r.height : clientY;
  };
  const endDrag = () => {
    const dg = dragRef.current;
    put(null);
    if (!dg) return;
    const nb = { ...brush };
    if (Math.abs(dg.b - dg.a) < 4) delete nb[dg.i];
    else { const v0 = inv(dg.a), v1 = inv(dg.b); nb[dg.i] = [Math.min(v0, v1), Math.max(v0, v1)]; }
    setBrush(nb);
  };
  const active = Object.keys(brush).map(Number);
  const pass = (s: { data: number[] }) => active.every((i) => s.data[i] >= brush[i][0] && s.data[i] <= brush[i][1]);
  const nPass = props.series.filter(pass).length;
  // A11：線 DOM 上限，不良全留；刷選符合數仍以全部線計算，圖下揭露原始/顯示
  const shownIdx = new Set(sampleIndices(props.series.length, PARALLEL_CAP, props.series.flatMap((s, i) => (s.bad ? [i] : []))));
  const order = props.series.map((s, i) => ({ s, i })).filter(({ i }) => shownIdx.has(i)).sort((a, b) => Number(pass(a.s)) - Number(pass(b.s)) || Number(a.s.bad) - Number(b.s.bad)).map(({ s }) => s);
  const keep = props.series.filter(pass);
  const setAxis = (i: number, r: [number, number] | null) => { const nb = { ...brush }; if (r) nb[i] = r; else delete nb[i]; setBrush(nb); };
  const table = { head: ["", ...props.axes], rows: props.series.filter((_, i) => shownIdx.has(i)).map((s) => [s.label, ...props.axes.map((_, i) => (Number.isFinite(s.data[i]) ? fmt(s.data[i], 1) + "%" : "無資料"))]) };
  return (
    <>
      <svg ref={svgRef} className="svgc par" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.label} data-testid={props.testid} data-series={order.length} data-points-total={props.series.length} data-red={props.series.filter((s) => s.bad).length} data-pass={nPass} data-w={W} onPointerMove={(e) => { const dg = dragRef.current; if (dg) put({ ...dg, b: toY(e.clientY) }); }} onPointerUp={endDrag} onPointerCancel={() => put(null)}>
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={x0} x2={x1} y1={y(v)} y2={y(v)} className="grid" />
            <text x={x0 - 5} y={y(v) + 4} className="tick" textAnchor="end">{v}%</text>
          </g>
        ))}
        {props.axes.map((a, i) => (
          <g key={a}>
            <line x1={x(i)} x2={x(i)} y1={T} y2={H - B} className="axis" />
            <text x={x(i)} y={H - B + 16} className="atitle" textAnchor="middle">{a}</text>
          </g>
        ))}
        {order.map((s, k) => (
          <path key={k} className={(s.bad ? "pbad" : "pok") + (active.length && !pass(s) ? " out" : "")} fill="none" d={s.data.map((v, i) => (Number.isFinite(v) ? `${i && Number.isFinite(s.data[i - 1]) ? "L" : "M"}${x(i).toFixed(1)},${y(Math.max(0, Math.min(100, v))).toFixed(1)}` : "")).join("")} data-tip={`${s.label}\n${props.axes.map((a, i) => `${a} ${Number.isFinite(s.data[i]) ? fmt(s.data[i], 1) + "%" : "無資料"}`).join("\n")}`} />
        ))}
        {active.map((i) => (
          <rect key={"b" + i} className="pbrush" x={x(i) - 7} width={14} y={y(brush[i][1])} height={Math.max(2, y(brush[i][0]) - y(brush[i][1]))} />
        ))}
        {drag && <rect className="pbrush" x={x(drag.i) - 7} width={14} y={Math.min(drag.a, drag.b)} height={Math.max(1, Math.abs(drag.b - drag.a))} />}
        {props.axes.map((a, i) => (
          <rect
            key={"h" + a}
            className="phit"
            data-axis={i}
            x={x(i) - 12}
            width={24}
            y={T}
            height={H - B - T}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              const py = toY(e.clientY);
              put({ i, a: py, b: py });
              const el = svgRef.current as (SVGSVGElement & { setPointerCapture?: (id: number) => void }) | null;
              if (el && el.setPointerCapture && e.pointerId != null) { try { el.setPointerCapture(e.pointerId); } catch { /* 測試環境沒有指標 */ } }
            }}
          />
        ))}
      </svg>
      <p className="zoombar small" data-testid={props.testid ? props.testid + "-brush" : undefined}>
        {active.length ? (
          <>
            <span>
              {active.map((i) => `${props.axes[i]} ${fmt(brush[i][0], 0)}–${fmt(brush[i][1], 0)}%`).join("、")}：符合 {nPass} / {props.series.length} 條
              {keep.length > 0 && keep.length <= 8 ? `（${keep.map((s) => s.label).join("、")}）` : ""}
            </span>
            <button type="button" className="link" onClick={() => setBrush({})}>
              清除篩選
            </button>
          </>
        ) : (
          <span className="mute">各軸 100%＝基準（規格目標）、0%＝零；在任一軸上直向拖曳，或以數字篩選，可只看落在那段範圍的線</span>
        )}
      </p>
      <details className="small" data-testid={props.testid ? props.testid + "-brush-num" : undefined}>
        <summary>以數字篩選</summary>
        <p className="zoombar small">
          {props.axes.map((a, i) => (
            <BrushNum key={a + (brush[i] ? `-${brush[i][0]}-${brush[i][1]}` : "")} axis={a} range={brush[i]} onApply={(r) => setAxis(i, r)} />
          ))}
        </p>
      </details>
      <SampleNote total={props.series.length} shown={order.length} unit="條" testid={props.testid} />
      <ChartTable label={props.label} testid={props.testid} table={table} />
    </>
  );
}

/** 雷達圖：各軸以基準為 100%，每條一個實體（板或焊墊），依分類色盤 p1–p7 上色 */
export function Radar(props: { axes: string[]; series: { label: string; data: number[] }[]; label: string; testid?: string }) {
  const [svgRef, W] = useFitWidth();
  const HH = 280, cx = W / 2, cy = HH / 2 + 4, n = props.axes.length;
  // 半徑：軸名（寫在 1.1 倍半徑處、置中）左右都要留在圖內（T4）；窄圖時縮小雷達圖
  const ang = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const rad = Math.max(40, Math.min(HH / 2 - 30, ...props.axes.map((a, i) => { const c = Math.abs(Math.cos(ang(i))); return c < 1e-6 ? Infinity : (W / 2 - 4 - textWidth(a) / 2) / (1.1 * c); })));
  const mx = Math.max(110, ...props.series.flatMap((s) => s.data).filter(Number.isFinite)) * 1.05;
  const at = (i: number, v: number) => { const a = ang(i), r = (Math.max(0, v) / mx) * rad; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const; };
  const ring = (v: number) => props.axes.map((_, i) => at(i, v).map((q) => q.toFixed(1)).join(",")).join(" ");
  return (
    <svg ref={svgRef} className="svgc" viewBox={`0 0 ${W} ${HH}`} role="img" aria-label={props.label} data-testid={props.testid} data-series={props.series.length} data-w={W}>
      <polygon points={ring(50)} className="grid" fill="none" />
      <polygon points={ring(100)} className="refpoly" fill="none" />
      {props.axes.map((a, i) => {
        const [ex, ey] = at(i, mx), [lx, ly] = at(i, mx * 1.1);
        return (
          <g key={a}>
            <line x1={cx} y1={cy} x2={ex} y2={ey} className="grid" />
            <text x={Math.min(Math.max(lx, 2 + textWidth(a) / 2), W - 2 - textWidth(a) / 2)} y={ly + 4} className="atitle" textAnchor="middle">{a}</text>
          </g>
        );
      })}
      <text x={cx + 4} y={at(0, 100)[1] - 3} className="tick">100%</text>
      <text x={cx + 4} y={at(0, 50)[1] - 3} className="tick">50%</text>
      {props.series.map((s, k) => (
        <polygon key={k} points={s.data.map((v, i) => at(i, v).map((q) => q.toFixed(1)).join(",")).join(" ")} className={"rs p" + ((k % 7) + 1)} strokeDasharray={DASHES[k % DASHES.length] || undefined} data-tip={`${s.label}\n${props.axes.map((a, i) => `${a} ${fmt(s.data[i], 1)}%`).join("\n")}`} />
      ))}
      {placeLabels(props.series.map((s, k) => { const i = n ? k % n : 0, [x, y] = at(i, Number.isFinite(s.data[i]) ? s.data[i] : 0); return { x, y, t: s.label }; }), W - 2, [{ x0: cx + 4, x1: cx + 4 + textWidth("100%"), y: at(0, 100)[1] - 3 }, { x0: cx + 4, x1: cx + 4 + textWidth("50%"), y: at(0, 50)[1] - 3 }, ...props.axes.map((a, i) => { const [lx, ly] = at(i, mx * 1.1); return { x0: lx - textWidth(a) / 2, x1: lx + textWidth(a) / 2, y: ly + 4 }; })]).map((l, k) => (
        <text key={"sl" + k} x={l.x} y={l.y} className="plab" textAnchor={l.anchor}>{l.t}</text>
      ))}
    </svg>
  );
}

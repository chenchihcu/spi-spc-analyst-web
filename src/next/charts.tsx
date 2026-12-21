/* 展示層：新版面共用的小型 SVG 圖（長條、折線、散佈、盒鬚）。只畫傳進來的數字，不做統計。
   顏色用 CSS 變數（.svgc 下的 class），深淺色主題自動跟著換。 */
import type { ReactNode } from "react";
import { tickPlan } from "../app/ticks.mts";
export { tickPlan };

const fmt = (v: number, d = 2) => (Number.isFinite(v) ? v.toLocaleString("zh-Hant", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—");
const W = 560, H = 220, L = 50, R = 10, T = 12, B = 40;

function scale(lo: number, hi: number, a: number, b: number) {
  const span = hi - lo || 1;
  return (v: number) => b - ((v - lo) / span) * (b - a);
}


/** 整齊刻度：在 [lo, hi] 內取 1／2／5 × 10^k 間距的刻度（約 n 個），回傳刻度值與建議小數位數 */
export function niceTicks(lo: number, hi: number, n = 5): { ticks: number[]; digits: number } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return { ticks: Number.isFinite(lo) ? [lo] : [], digits: 1 };
  const raw = (hi - lo) / Math.max(1, n), mag = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / mag;
  const step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * mag;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return { ticks, digits: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
}

/** Y 軸：整齊刻度與淡格線（取代只標最大、最小值） */
function YAxis(props: { lo: number; hi: number; y: (v: number) => number; x0?: number; x1?: number; digits?: number }) {
  const { ticks, digits } = niceTicks(props.lo, props.hi);
  const x0 = props.x0 ?? L, x1 = props.x1 ?? W - R;
  return (
    <g className="yaxis">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={x0} x2={x1} y1={props.y(v)} y2={props.y(v)} className="grid" />
          <text x={x0 - 4} y={props.y(v) + 4} className="tick" textAnchor="end">{fmt(v, props.digits ?? digits)}</text>
        </g>
      ))}
    </g>
  );
}

/** 參考線的名稱與數值，寫在線的右端上方 */
function RefLabel(props: { y: number; text: string; cls?: string; x1?: number }) {
  return <text x={(props.x1 ?? W - R) - 2} y={props.y - 3} className={"rlab " + (props.cls ?? "")} textAnchor="end">{props.text}</text>;
}

/** 點旁的名稱：依 x 排序，與前一個標籤太近時改放下方，再不行就往下疊，避免文字互相蓋住 */
function placeLabels(items: { x: number; y: number; t: string }[]) {
  const out = items.map((it) => ({ x: it.x + 6, y: it.y - 6, t: it.t, anchor: "start" as "start" | "end" }));
  const order = items.map((_, i) => i).sort((a, b) => items[a].x - items[b].x);
  const placed: { x0: number; x1: number; y: number }[] = [];
  for (const i of order) {
    const w = out[i].t.length * 11;
    if (out[i].x + w > W - R) { out[i].anchor = "end"; out[i].x = items[i].x - 6; }
    const x0 = out[i].anchor === "end" ? out[i].x - w : out[i].x, x1 = x0 + w;
    const cands = [items[i].y - 6, items[i].y + 16, items[i].y - 20, items[i].y + 30];
    for (const cy of cands) {
      if (!placed.some((p) => p.x0 < x1 && x0 < p.x1 && Math.abs(p.y - cy) < 13)) { out[i].y = cy; break; }
    }
    placed.push({ x0, x1, y: out[i].y });
  }
  return out;
}

/** 資料全為非負時，下緣留白不跨到負數 */
function clampLo(lo: number, data: number[]) {
  return lo < 0 && data.length && Math.min(...data) >= 0 ? 0 : lo;
}

/** 長條圖：可加對稱的 ±band 虛線（例如自相關的 95% 信賴帶），超過 band 或 flag 為真的長條標紅 */
export function Bars(props: { labels: string[]; values: number[]; band?: number; lo?: number; hi?: number; flag?: boolean[]; tones?: string[]; ref?: number[]; refLabels?: string[]; label: string; testid?: string; digits?: number; valueLabels?: boolean; onBar?: (lab: string) => void }) {
  const vals = props.values.map((v) => (Number.isFinite(v) ? v : 0));
  // 參考線一律畫進範圍（例如 Cpk 1.00、1.33），否則全部長條都低於參考線時看不出差多少
  const refs = (props.ref || []).filter(Number.isFinite);
  const lo = props.lo ?? Math.min(0, ...vals, ...refs), hi = props.hi ?? Math.max(0, ...vals, props.band ?? 0, ...refs) * (props.hi == null ? 1.06 : 1);
  const y = scale(lo, hi, T, H - B);
  const n = vals.length, bw = (W - L - R) / Math.max(1, n), { step, txt } = tickPlan(props.labels, bw);
  const red = vals.map((v, i) => (props.flag ? props.flag[i] : props.band != null && Math.abs(v) > props.band));
  return (
    <svg className="svgc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.label} data-testid={props.testid} data-bars={n} data-red={red.filter(Boolean).length}>
      <YAxis lo={lo} hi={hi} y={y} />
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} className="axis" />
      {(props.ref || []).map((r, i) => (
        <g key={"r" + i}>
          <line x1={L} x2={W - R} y1={y(r)} y2={y(r)} className="lim" />
        </g>
      ))}
      {props.band != null && (
        <>
          <line x1={L} x2={W - R} y1={y(props.band)} y2={y(props.band)} className="lim" />
          <line x1={L} x2={W - R} y1={y(-props.band)} y2={y(-props.band)} className="lim" />
        </>
      )}
      {vals.map((v, i) => {
        const x = L + i * bw + bw * 0.15, y0 = y(0), y1 = y(v);
        return (
          <g key={i}>
            <rect x={x} y={Math.min(y0, y1)} width={bw * 0.7} height={Math.max(1, Math.abs(y1 - y0))} className={props.tones ? props.tones[i] : red[i] ? "bad" : "bar"} onClick={props.onBar ? () => props.onBar!(props.labels[i]) : undefined}>
              <title>{`${props.labels[i]}：${fmt(props.values[i], props.digits ?? 3)}`}</title>
            </rect>
            {props.valueLabels && Number.isFinite(props.values[i]) && <text x={x + bw * 0.35} y={Math.min(y0, y1) - 3} className="vlab" textAnchor="middle">{fmt(props.values[i], props.digits ?? 2)}</text>}
            {i % step === 0 && (
              <text x={x + bw * 0.35} y={H - B + 14} className="tick" textAnchor="middle">{txt[i]}</text>
            )}
          </g>
        );
      })}
      {/* 參考線名稱最後畫，才不會被長條蓋住 */}
      {(props.ref || []).map((r, k) => (props.refLabels && props.refLabels[k] ? <RefLabel key={"rl" + k} y={y(r)} text={props.refLabels[k]} /> : null))}
    </svg>
  );
}

/** 折線圖：每點一個值與一條界限（界限可每點不同），超出界限或 flag 為真的點標紅 */
export function LineLimit(props: { labels: string[]; values: number[]; limit?: number[]; center?: number; centerLabel?: string; limitLabel?: string; flag?: boolean[]; label: string; testid?: string; digits?: number; onPoint?: (lab: string) => void }) {
  const fin = (a: number[]) => a.filter(Number.isFinite);
  const all = [...fin(props.values), ...fin(props.limit || []), ...(props.center != null && Number.isFinite(props.center) ? [props.center] : [])];
  let lo = Math.min(...all), hi = Math.max(...all);
  if (!all.length) { lo = 0; hi = 1; }
  const pad = (hi - lo) * 0.08 || 1;
  lo = clampLo(lo - pad, all); hi += pad;
  const y = scale(lo, hi, T, H - B), n = props.values.length;
  const x = (i: number) => L + ((W - L - R) * (n > 1 ? i / (n - 1) : 0.5));
  const red = props.values.map((v, i) => (props.flag ? props.flag[i] : props.limit ? v > props.limit[i] : false));
  const path = (vs: number[]) => vs.map((v, i) => (Number.isFinite(v) ? `${i && Number.isFinite(vs[i - 1]) ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}` : "")).join("");
  const { step, txt } = tickPlan(props.labels, (W - L - R) / Math.max(1, n - 1), 6);
  return (
    <svg className="svgc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.label} data-testid={props.testid} data-points={n} data-red={red.filter(Boolean).length}>
      <YAxis lo={lo} hi={hi} y={y} />
      {props.center != null && Number.isFinite(props.center) && <line x1={L} x2={W - R} y1={y(props.center)} y2={y(props.center)} className="cl" />}
      {props.center != null && Number.isFinite(props.center) && props.centerLabel && <RefLabel y={y(props.center)} text={props.centerLabel} cls="rcl" />}
      {props.limit && <path d={path(props.limit)} className="lim" fill="none" />}
      {props.limit && props.limitLabel && Number.isFinite(props.limit[props.limit.length - 1]) && <RefLabel y={y(props.limit[props.limit.length - 1])} text={props.limitLabel} />}
      <path d={path(props.values)} className="ln" fill="none" />
      {props.values.map((v, i) =>
        Number.isFinite(v) ? (
          <circle key={i} cx={x(i)} cy={y(v)} r={red[i] ? 4.5 : 3} className={red[i] ? "bad" : "pt"} onClick={props.onPoint ? () => props.onPoint!(props.labels[i]) : undefined}>
            <title>{`${props.labels[i]}：${fmt(v, props.digits ?? 3)}${props.limit ? `（界限 ${fmt(props.limit[i], props.digits ?? 3)}）` : ""}`}</title>
          </circle>
        ) : null,
      )}
      {props.labels.map((l, i) => (i % step === 0 ? <text key={"t" + i} x={x(i)} y={H - B + 14} className="tick" textAnchor="middle">{txt[i]}</text> : null))}
    </svg>
  );
}

/** 散佈圖：x、y 兩組值；hl 為真的點標紅；可加參考線（x＝refX、y＝refY） */
export function Scatter(props: { xs: number[]; ys: number[]; hl?: boolean[]; cls?: string[]; names?: string[]; xLabel: string; yLabel: string; label: string; refX?: number; refY?: number; refYLabel?: string; refXs?: number[]; refYs?: number[]; refYLabels?: string[]; line?: [number, number, number, number]; xRange?: [number, number]; yRange?: [number, number]; testid?: string; square?: boolean; paths?: { pts: { x: number; y: number }[]; cls: string }[]; marks?: { x: number; y: number; cls: string; label: string }[] }) {
  const pts = props.xs.map((x, i) => [x, props.ys[i], props.hl ? props.hl[i] : false, props.cls ? props.cls[i] : ""] as const).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
  const xsv = pts.map((p) => p[0]), ysv = pts.map((p) => p[1]);
  let x0 = Math.min(...xsv, props.refX ?? Infinity), x1 = Math.max(...xsv, props.refX ?? -Infinity), y0 = Math.min(...ysv, props.refY ?? Infinity), y1 = Math.max(...ysv, props.refY ?? -Infinity);
  if (!pts.length) { x0 = 0; x1 = 1; y0 = 0; y1 = 1; }
  if (props.square) { const m = Math.max(Math.abs(x0), Math.abs(x1), Math.abs(y0), Math.abs(y1)); x0 = y0 = -m; x1 = y1 = m; }
  if (props.xRange) [x0, x1] = props.xRange;
  if (props.yRange) [y0, y1] = props.yRange;
  const px = (x1 - x0) * 0.05 || 1, py = (y1 - y0) * 0.05 || 1;
  const sx = (v: number) => L + ((v - (x0 - px)) / (x1 - x0 + 2 * px)) * (W - L - R);
  const sy = scale(y0 - py, y1 + py, T, H - B);
  return (
    <svg className="svgc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.label} data-testid={props.testid} data-points={pts.length}>
      <YAxis lo={y0 - py} hi={y1 + py} y={sy} />
      {niceTicks(x0 - px, x1 + px).ticks.map((v, i, a) => (
        <text key={"x" + v} x={sx(v)} y={H - B + 14} className="tick" textAnchor={i === 0 && sx(v) - L < 20 ? "start" : i === a.length - 1 && W - R - sx(v) < 20 ? "end" : "middle"}>{fmt(v, niceTicks(x0 - px, x1 + px).digits)}</text>
      ))}
      <text x={(L + W) / 2} y={H - 6} className="tick" textAnchor="middle">{props.xLabel}</text>
      <text x={12} y={(T + H - B) / 2} className="tick" textAnchor="middle" transform={`rotate(-90 12 ${(T + H - B) / 2})`}>{props.yLabel}</text>
      {props.refX != null && <line x1={sx(props.refX)} x2={sx(props.refX)} y1={T} y2={H - B} className="cl" />}
      {props.refY != null && <line x1={L} x2={W - R} y1={sy(props.refY)} y2={sy(props.refY)} className="cl" />}
      {props.refY != null && props.refYLabel && <RefLabel y={sy(props.refY)} text={props.refYLabel} cls="rcl" />}
      {(props.refXs || []).map((v, i) => <line key={"rx" + i} x1={sx(v)} x2={sx(v)} y1={T} y2={H - B} className="lim" />)}
      {(props.refYs || []).map((v, i) => <line key={"ry" + i} x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} className="lim" />)}
      {(props.refYs || []).map((v, i) => (props.refYLabels && props.refYLabels[i] ? <RefLabel key={"ryl" + i} y={sy(v)} text={props.refYLabels[i]} /> : null))}
      {props.line && <line x1={sx(props.line[0])} y1={sy(props.line[1])} x2={sx(props.line[2])} y2={sy(props.line[3])} className="cl" />}
      {pts.map(([a, b, h, c], i) => (
        <circle key={i} cx={sx(a)} cy={sy(b)} r={h || c ? 3.5 : 2.2} className={c || (h ? "bad" : "dot")}>
          {props.names && props.names[i] && <title>{props.names[i]}</title>}
        </circle>
      ))}
      {props.names && pts.length <= 12 && placeLabels(pts.map(([a, b], i) => ({ x: sx(a), y: sy(b), t: props.names![i] || "" }))).map((l, i) => (l.t ? <text key={"n" + i} x={l.x} y={l.y} className="plab" textAnchor={l.anchor}>{l.t}</text> : null))}
      {(props.paths || []).map((pa, i) => (
        <path key={"p" + i} d={pa.pts.map((q, j) => `${j ? "L" : "M"}${sx(q.x).toFixed(1)},${sy(q.y).toFixed(1)}`).join("")} className={pa.cls} fill="none" />
      ))}
      {(props.marks || []).map((mk, i) => (
        <g key={"m" + i} className={mk.cls}>
          <path d={`M${sx(mk.x) - 6},${sy(mk.y) - 6}L${sx(mk.x) + 6},${sy(mk.y) + 6}M${sx(mk.x) - 6},${sy(mk.y) + 6}L${sx(mk.x) + 6},${sy(mk.y) - 6}`} />
          <title>{mk.label}</title>
        </g>
      ))}
    </svg>
  );
}

/** 盒鬚圖：每組五數（最小、Q1、中位、Q3、最大）；可加上下規格線 */
export function Boxes(props: { labels: string[]; q: [number, number, number, number, number][]; hl?: boolean[]; lsl?: number | null; usl?: number | null; label: string; testid?: string; tip?: (i: number) => string }) {
  const all = props.q.flat().filter(Number.isFinite).concat([props.lsl, props.usl].filter((v): v is number => v != null && Number.isFinite(v)));
  let lo = Math.min(...all), hi = Math.max(...all);
  if (!all.length) { lo = 0; hi = 1; }
  const pad = (hi - lo) * 0.06 || 1;
  const y = scale(lo - pad, hi + pad, T, H - B), n = props.q.length, bw = (W - L - R) / Math.max(1, n), { step, txt } = tickPlan(props.labels, bw, 6);
  return (
    <svg className="svgc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.label} data-testid={props.testid} data-boxes={n} data-red={(props.hl || []).filter(Boolean).length}>
      <YAxis lo={lo - pad} hi={hi + pad} y={y} />
      {props.lsl != null && Number.isFinite(props.lsl) && <line x1={L} x2={W - R} y1={y(props.lsl)} y2={y(props.lsl)} className="lim" />}
      {props.lsl != null && Number.isFinite(props.lsl) && <RefLabel y={y(props.lsl)} text={`LSL ${fmt(props.lsl, 1)}`} />}
      {props.usl != null && Number.isFinite(props.usl) && <line x1={L} x2={W - R} y1={y(props.usl)} y2={y(props.usl)} className="lim" />}
      {props.usl != null && Number.isFinite(props.usl) && <RefLabel y={y(props.usl)} text={`USL ${fmt(props.usl, 1)}`} />}
      {props.q.map(([mn, q1, md, q3, mx], i) => {
        const cx = L + i * bw + bw / 2, w = Math.max(2, bw * 0.55);
        return (
          <g key={i}>
            <line x1={cx} x2={cx} y1={y(mx)} y2={y(mn)} className="whisk" />
            <rect x={cx - w / 2} y={y(q3)} width={w} height={Math.max(1, y(q1) - y(q3))} className={props.hl && props.hl[i] ? "box boxbad" : "box"}>
              <title>{props.tip ? props.tip(i) : `${props.labels[i]}：中位 ${fmt(md, 1)}，Q1 ${fmt(q1, 1)}，Q3 ${fmt(q3, 1)}，範圍 ${fmt(mn, 1)}–${fmt(mx, 1)}`}</title>
            </rect>
            <line x1={cx - w / 2} x2={cx + w / 2} y1={y(md)} y2={y(md)} className="med" />
            {i % step === 0 && <text x={cx} y={H - B + 14} className="tick" textAnchor="middle">{txt[i]}</text>}
          </g>
        );
      })}
    </svg>
  );
}

/** 圖下方的圖例列 */
export function Legend(props: { children: ReactNode }) {
  return <p className="legend small">{props.children}</p>;
}

/** 多條折線：同一組 x 標籤，每條一個 class（例如 s1 實線、ci 虛線） */
export function Lines(props: { labels: string[]; series: { name: string; values: (number | null)[]; cls: string }[]; label: string; testid?: string; digits?: number }) {
  const all = props.series.flatMap((s) => s.values).filter((v): v is number => v != null && Number.isFinite(v));
  let lo = Math.min(...all), hi = Math.max(...all);
  if (!all.length) { lo = 0; hi = 1; }
  const pad = (hi - lo) * 0.08 || 1;
  lo = clampLo(lo - pad, all); hi += pad;
  const y = scale(lo, hi, T, H - B), n = props.labels.length;
  const x = (i: number) => L + ((W - L - R) * (n > 1 ? i / (n - 1) : 0.5));
  const ok = (v: number | null): v is number => v != null && Number.isFinite(v);
  const path = (vs: (number | null)[]) => vs.map((v, i) => (ok(v) ? `${i && ok(vs[i - 1]) ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}` : "")).join("");
  const { step, txt } = tickPlan(props.labels, (W - L - R) / Math.max(1, n - 1), 7);
  return (
    <svg className="svgc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.label} data-testid={props.testid} data-points={n} data-series={props.series.length}>
      <YAxis lo={lo} hi={hi} y={y} />
      {props.series.map((s, k) => (
        <g key={k} className={s.cls}>
          <path d={path(s.values)} fill="none" />
          {s.values.map((v, i) => (ok(v) ? <circle key={i} cx={x(i)} cy={y(v)} r={2.4}><title>{`${s.name} ${props.labels[i]}：${fmt(v, props.digits ?? 2)}`}</title></circle> : null))}
        </g>
      ))}
      {props.labels.map((l, i) => (i % step === 0 ? <text key={"t" + i} x={x(i)} y={H - B + 14} className="tick" textAnchor="middle">{txt[i]}</text> : null))}
    </svg>
  );
}

/** 偏移向量圖：每點一支箭頭（偏移 × k），main 為整板平移的粗箭頭；bad 為真畫紅色 */
export function Vectors(props: { pts: { x: number; y: number; dx: number; dy: number; bad: boolean }[]; k: number; main?: { x: number; y: number; dx: number; dy: number } | null; label: string; testid?: string }) {
  const xs = props.pts.map((p) => p.x), ys = props.pts.map((p) => p.y);
  const x0 = Math.min(...xs) - 3, x1 = Math.max(...xs) + 3, y0 = Math.min(...ys) - 3, y1 = Math.max(...ys) + 3;
  const HH = 320, P = 16, sc = Math.min((W - 2 * P) / Math.max(x1 - x0, 1e-6), (HH - 2 * P) / Math.max(y1 - y0, 1e-6));
  const px = (x: number, y: number) => [P + (x - x0) * sc, P + (y1 - y) * sc] as const;
  const arrow = (x: number, y: number, dx: number, dy: number, cls: string, key: string) => {
    const [ax, ay] = px(x, y), [bx, by] = px(x + dx * props.k, y + dy * props.k);
    const an = Math.atan2(by - ay, bx - ax), hl = Math.min(7, Math.hypot(bx - ax, by - ay) * 0.4);
    return <path key={key} className={cls} d={`M${ax.toFixed(1)},${ay.toFixed(1)}L${bx.toFixed(1)},${by.toFixed(1)}M${bx.toFixed(1)},${by.toFixed(1)}L${(bx - hl * Math.cos(an - 0.45)).toFixed(1)},${(by - hl * Math.sin(an - 0.45)).toFixed(1)}M${bx.toFixed(1)},${by.toFixed(1)}L${(bx - hl * Math.cos(an + 0.45)).toFixed(1)},${(by - hl * Math.sin(an + 0.45)).toFixed(1)}`} fill="none" />;
  };
  return (
    <svg className="svgc" viewBox={`0 0 ${W} ${HH}`} role="img" aria-label={props.label} data-testid={props.testid} data-points={props.pts.length} data-red={props.pts.filter((p) => p.bad).length}>
      {props.pts.map((p, i) => arrow(p.x, p.y, p.dx, p.dy, p.bad ? "vbad" : "vec", "a" + i))}
      {props.main && arrow(props.main.x, props.main.y, props.main.dx, props.main.dy, "vmain", "main")}
    </svg>
  );
}

/** 平行座標：每條線一筆量測，各軸 0–100%；bad 為真畫紅色 */
export function Parallel(props: { axes: string[]; series: { label: string; data: number[]; bad: boolean }[]; label: string; testid?: string }) {
  const n = props.axes.length, y = scale(0, 100, T, H - B);
  const x = (i: number) => L + ((W - L - R) * (n > 1 ? i / (n - 1) : 0.5));
  const order = [...props.series].sort((a, b) => Number(a.bad) - Number(b.bad));
  return (
    <svg className="svgc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={props.label} data-testid={props.testid} data-series={props.series.length} data-red={props.series.filter((s) => s.bad).length}>
      <text x={L - 4} y={y(100) + 4} className="tick" textAnchor="end">100%</text>
      <text x={L - 4} y={y(0) + 4} className="tick" textAnchor="end">0%</text>
      {props.axes.map((a, i) => (
        <g key={a}>
          <line x1={x(i)} x2={x(i)} y1={T} y2={H - B} className="axis" />
          <text x={x(i)} y={H - B + 14} className="tick" textAnchor="middle">{a}</text>
        </g>
      ))}
      {order.map((s, k) => (
        <path key={k} className={s.bad ? "pbad" : "pok"} fill="none" d={s.data.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")}>
          <title>{s.label}</title>
        </path>
      ))}
    </svg>
  );
}

/** 雷達圖：各軸以基準為 100%，每條一個實體（板或焊墊） */
export function Radar(props: { axes: string[]; series: { label: string; data: number[] }[]; label: string; testid?: string }) {
  const HH = 260, cx = W / 2, cy = HH / 2 + 4, rad = HH / 2 - 26, n = props.axes.length;
  const mx = Math.max(110, ...props.series.flatMap((s) => s.data).filter(Number.isFinite)) * 1.05;
  const at = (i: number, v: number) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n, r = (Math.max(0, v) / mx) * rad; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const; };
  const ring = (v: number) => props.axes.map((_, i) => at(i, v).map((q) => q.toFixed(1)).join(",")).join(" ");
  return (
    <svg className="svgc" viewBox={`0 0 ${W} ${HH}`} role="img" aria-label={props.label} data-testid={props.testid} data-series={props.series.length}>
      <polygon points={ring(100)} className="axis" fill="none" />
      <polygon points={ring(50)} className="axis" fill="none" />
      {props.axes.map((a, i) => {
        const [ex, ey] = at(i, mx), [lx, ly] = at(i, mx * 1.08);
        return (
          <g key={a}>
            <line x1={cx} y1={cy} x2={ex} y2={ey} className="axis" />
            <text x={lx} y={ly + 4} className="tick" textAnchor="middle">{a}</text>
          </g>
        );
      })}
      <text x={cx + 3} y={at(0, 100)[1] - 2} className="tick">100%</text>
      {props.series.map((s, k) => (
        <polygon key={k} points={s.data.map((v, i) => at(i, v).map((q) => q.toFixed(1)).join(",")).join(" ")} className={"rs rs" + (k % 6)}>
          <title>{`${s.label}：${s.data.map((v) => fmt(v, 1) + "%").join("、")}`}</title>
        </polygon>
      ))}
    </svg>
  );
}

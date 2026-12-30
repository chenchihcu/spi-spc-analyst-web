/* 展示層：管制圖與其延伸（自相關、多變量） */
import { useContext, useState, useRef } from "react";
import type { MouseEvent as RMouseEvent, PointerEvent as RPointerEvent } from "react";
import type { ChartPanel, RuleHit } from "../app/item.mts";
import type { ControlExt } from "./engine.mjs";
import { Bars, Legend, LineLimit, useFitWidth, LinkCtx, inRange, xLabels, HIT_R } from "./charts.tsx";
import { fmt } from "../app/format.mts";

const T2_DIMS: readonly [string, string][] = [
  ["area,height", "面積 + 高度"],
  ["volume,height", "體積 + 高度"],
  ["volume,area,height", "體積 + 面積 + 高度"],
];

/** 滑動 Ppk 的水準結論：先說幾個視窗低於 1.00／1.33，再說趨勢，避免全部不合格卻只寫「趨勢平穩」 */
export function rollLevel(cpks: (number | null)[]) {
  const v = cpks.filter((c): c is number => c != null && Number.isFinite(c));
  if (!v.length) return "";
  const lt1 = v.filter((c) => c < 1).length, lt133 = v.filter((c) => c < 1.33).length;
  if (lt1 === v.length) return `全部 ${v.length} 個視窗的 Ppk 都低於 1.00（最低 ${fmt(Math.min(...v))}）。`;
  if (lt1) return `${v.length} 個視窗中 ${lt1} 個低於 1.00（最低 ${fmt(Math.min(...v))}）。`;
  if (lt133) return `${v.length} 個視窗都在 1.00 以上，其中 ${lt133} 個低於 1.33。`;
  return `全部 ${v.length} 個視窗的 Ppk 都達到 1.33。`;
}

/** 自相關結論：整體檢定（Ljung-Box）與個別落後期一起說，避免「p＝0.023 卻寫沒有自相關」這類互相矛盾的句子 */
function acfVerdict(lbP: number | null | undefined, sigLags: number[]) {
  const lags = sigLags.length ? `Lag ${sigLags.slice(0, 5).join("、")} 超出信賴帶` : "各落後期都在 95% 信賴帶內";
  if (lbP != null && lbP < 0.01) return `板序有顯著自相關（${lags}），前後板互相影響，管制圖的獨立性假設可能不成立。`;
  if (lbP != null && lbP < 0.05) return `板序有自相關跡象（p < 0.05，未達 0.01；${lags}），前後板可能互相影響，判異結果請保守解讀。`;
  return sigLags.length ? `整體沒有顯著自相關；${lags}，可能是偶然。` : "板序沒有顯著自相關，各落後期都在 95% 信賴帶內。";
}

/** 板序自相關（ACF）與偏自相關（PACF）：各板平均的序列，超出 95% 信賴帶的落後期標紅 */
export function AcfCard(props: { ext: ControlExt; label: string }) {
  const a = props.ext.acf;
  const labs = a.acf.map((_, i) => `Lag ${i + 1}`);
  return (
    <div className="card" data-testid="acf">
      <div className="card-head">
        <h2>板序自相關與偏自相關</h2>
        <span className="mute small">{props.label}</span>
      </div>
      {a.insufficient ? (
        <p className="mute">{a.reason || "板數不足，無法計算自相關"}</p>
      ) : (
        <>
          <p className="small" data-testid="acf-summary">
            {a.n} 片板{a.missingN ? `（缺板 ${a.missingN} 片，lag 以板序距離計，未壓縮）` : ""}，Ljung-Box Q＝{fmt(a.lbQ ?? NaN, 2)}（p {a.lbP != null && a.lbP < 0.001 ? "< 0.001" : `＝${fmt(a.lbP ?? NaN, 3)}`}）。
            {acfVerdict(a.lbP, a.sigLags)}
          </p>
          <h3 className="sub">ACF</h3>
          <Bars labels={labs} values={a.acf} band={a.ci95} lo={-1} hi={1} yTitle="自相關" xTitle="落後期" label={`${props.label} 板序自相關`} testid="acf-bars" />
          <h3 className="sub">PACF</h3>
          <Bars labels={labs} values={a.pacf} band={a.ci95} lo={-1} hi={1} yTitle="偏自相關" xTitle="落後期" label={`${props.label} 板序偏自相關`} testid="pacf-bars" />
          <Legend>虛線是 ±95% 信賴帶（±{fmt(a.ci95 ?? NaN, 3)}），紅色長條超出信賴帶</Legend>
        </>
      )}
    </div>
  );
}

/** 多變量 Hotelling T² 管制圖：各板平均的多個量測項目一起看，超過 UCL 的板標紅；全板計算，不隨元件範圍變動 */
export function T2Card(props: { ext: ControlExt; dims: string; setDims: (d: string) => void; onBoard: (b: string) => void }) {
  const t = props.ext.t2;
  const n = t.pts.filter((p) => p.ooc).length;
  return (
    <div className="card" data-testid="t2">
      <div className="card-head">
        <h2>多變量 Hotelling T² 管制圖</h2>
        <span className="charts">
          <label>
            維度
            <select value={props.dims} onChange={(e) => props.setDims(e.target.value)} aria-label="T² 維度">
              {T2_DIMS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </span>
      </div>
      <p className="mute small">全板分析，不隨元件範圍變動</p>
      {t.rejected ? (
        <p className="note" data-testid="t2-reason">未啟用：{t.reason}</p>
      ) : (
        <>
          <p className="small" data-testid="t2-summary">
            <span className={"pill " + (n ? "ng" : "ok")}>{n ? `異常 ${n} 片板` : "全數受控"}</span> 維度 {t.p} 個，{t.m} 片板，UCL＝{fmt(t.uclPhase1, 3)}
          </p>
          <LineLimit labels={t.pts.map((p) => p.board)} values={t.pts.map((p) => p.T2)} limit={t.pts.map((p) => p.ucl)} limitLabel={`UCL ${fmt(t.pts.length ? t.pts[t.pts.length - 1].ucl : NaN)}`} flag={t.pts.map((p) => p.ooc)} yTitle="T²" xTitle="板號" label="Hotelling T² 各板統計量" testid="t2-chart" digits={2} onPoint={props.onBoard} link />
          <Legend>實線是各板 T²，虛線是 UCL，紅點超過 UCL；點一下開到「3 板與焊墊細節」</Legend>
        </>
      )}
    </div>
  );
}

/** 管制圖：資料點、中心線、每點的上下界限（界限可能每板不同），超出界限的點標紅，在界限內但排列有規律的判異點畫空心 */
/** 管制圖點的提示：板號、數值、界限；判異點列出觸發的規則 */
function ctlTip(panel: ChartPanel, p: ChartPanel["pts"][number], rules?: RuleHit[]) {
  const val = panel.names ? `${panel.names[0]} ${fmt(p.v)}、${panel.names[1]} ${fmt(p.v2 ?? NaN)}` : `${fmt(p.v)}`;
  const lim = [Number.isFinite(p.ucl) ? `UCL ${fmt(p.ucl)}` : "", Number.isFinite(p.lcl) ? `LCL ${fmt(p.lcl)}` : ""].filter(Boolean).join("／");
  const hits = p.flagged ? (rules || []).filter((r) => r.boards.includes(p.lab)).map((r) => r.name) : [];
  return [p.lab, `${val}${panel.unit ? " " + panel.unit : ""}`, lim, p.flagged ? `判異（${p.out ? "超出界限" : "在界限內，排列有規律"}）${hits.length ? "：" + hits.join("、") : ""}` : ""].filter(Boolean).join("\n");
}

export function ChartSvg(props: { panel: ChartPanel; testid: string; small?: boolean; onPoint?: (lab: string) => void; rules?: RuleHit[]; brush?: boolean }) {
  const { panel } = props;
  // 座標寬＝容器實際寬（docs/chart-standard.md S1）；左邊界要放得下「UCL 105.03」這類 12px 標字與直書單位
  const [svgRef, W] = useFitWidth(680);
  // 板序連動（標準 I4、I5）：放大時只畫範圍內的板；指到的板在同頁各圖畫同一條垂直參考線
  const link = useContext(LinkCtx);
  // 拖曳位置同時放在 ref：連續的移動事件可能比重畫早到，不能只讀 state
  const [drag, setDrag] = useState<{ a: number; b: number } | null>(null);
  const dragRef = useRef<{ a: number; b: number } | null>(null);
  const suppressClick = useRef(false);
  const putDrag = (v: { a: number; b: number } | null) => { dragRef.current = v; setDrag(v); };
  const unitT = panel.unit ? 16 : 0;
  const H = props.small ? 150 : 220, L = 82 + unitT, R = 14, T = 12, B = 26;
  const pts = panel.pts.filter((p) => inRange(link, p.lab));
  const ys: number[] = [panel.cl];
  for (const p of pts) ys.push(p.v, p.ucl, p.lcl, p.v2 ?? NaN, p.cl ?? NaN);
  const perCl = pts.some((p) => p.cl != null && Number.isFinite(p.cl));
  const fin = ys.filter(Number.isFinite);
  if (!pts.length || !fin.length) return <p className="mute">沒有可畫的點</p>;
  let lo = Math.min(...fin), hi = Math.max(...fin);
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.06;
  lo -= pad; hi += pad;
  const x = (i: number) => L + (pts.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (pts.length - 1));
  const y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const path = (get: (p: (typeof pts)[number]) => number | undefined) => {
    let d = "", pen = false;
    pts.forEach((p, i) => {
      const v = get(p);
      if (v == null || !Number.isFinite(v)) { pen = false; return; }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const last = pts[pts.length - 1];
  // 縱軸只標 UCL／CL／LCL 三條線的數值（SPC 慣例，標準 A1 例外）；界限名紅字、中心線灰字
  const tick = (v: number | undefined, name: string) => (v != null && Number.isFinite(v) ? <text x={L - 6} y={y(v) + 4} textAnchor="end" className={name === "CL" ? "tc" : "tl"}>{`${name} ${fmt(v)}`}</text> : null);
  const hov = link && link.lab != null ? pts.findIndex((p) => p.lab === link.lab) : -1;

  // 框選放大：在圖上左右拖曳一段（超過 8px）就放大到那段板序；短按仍是點選
  const canBrush = !!(props.brush && link && pts.length > 2);
  const toX = (clientX: number) => {
    const el = svgRef.current, r = el ? el.getBoundingClientRect() : null;
    return r && r.width > 0 ? ((clientX - r.left) * W) / r.width : clientX;
  };
  const idxAt = (sx: number) => Math.max(0, Math.min(pts.length - 1, Math.round(((sx - L) / (W - L - R)) * (pts.length - 1))));
  const brushEnd = () => {
    const dg = dragRef.current;
    putDrag(null);
    if (!dg || !link) return;
    const a = Math.min(dg.a, dg.b), b = Math.max(dg.a, dg.b);
    if (b - a < 8) return;
    suppressClick.current = true; // A10：刷選放開後的 click 不得誤觸點選跳頁（指標被圖擷取時 click 落在圖上，不在點上，所以在圖上攔）
    const i0 = idxAt(a), i1 = idxAt(b);
    const o0 = link.order.get(pts[i0].lab), o1 = link.order.get(pts[i1].lab);
    if (o0 == null || o1 == null || o1 - o0 < 1) return;
    link.setRange([o0, o1]);
  };
  const brushProps = canBrush
    ? {
        onPointerDown: (e: RPointerEvent<SVGSVGElement>) => {
          suppressClick.current = false; // 上一次框選沒有等到 click 時不留到這一次
          if (e.button !== 0) return;
          const sx = toX(e.clientX);
          putDrag({ a: sx, b: sx });
          const el = e.currentTarget as Element & { setPointerCapture?: (id: number) => void };
          if (el.setPointerCapture && e.pointerId != null) { try { el.setPointerCapture(e.pointerId); } catch { /* 沒有指標可擷取（測試環境） */ } }
        },
        onPointerMove: (e: RPointerEvent<SVGSVGElement>) => { const dg = dragRef.current; if (dg) putDrag({ a: dg.a, b: toX(e.clientX) }); },
        onPointerUp: brushEnd,
        onPointerCancel: () => putDrag(null),
        onClickCapture: (e: RMouseEvent<SVGSVGElement>) => { if (suppressClick.current) { suppressClick.current = false; e.stopPropagation(); } },
      }
    : {};

  const nFlag = pts.filter((p) => p.flagged).length, nOut = pts.filter((p) => p.out).length;
  return (
    <svg ref={svgRef} className={"ctl" + (canBrush ? " brushable" : "")} viewBox={`0 0 ${W} ${H}`} role="img" data-testid={props.testid} data-points={pts.length} data-flagged={nFlag} data-out={nOut} data-w={W} aria-label={`${panel.title}：${pts.length} 點，判異 ${nFlag} 點（超出界限 ${nOut} 點）`} {...brushProps}>
      <path className="lim" d={path((p) => p.ucl)} />
      <path className="lim" d={path((p) => p.lcl)} />
      {perCl ? <path className="cl" d={path((p) => p.cl)} /> : Number.isFinite(panel.cl) && <line className="cl" x1={L} x2={W - R} y1={y(panel.cl)} y2={y(panel.cl)} />}
      {hov >= 0 && <line className="hov" x1={x(hov)} x2={x(hov)} y1={T} y2={H - B} />}
      {panel.names && <path className="v2" d={path((p) => p.v2)} />}
      <path className="val" d={path((p) => p.v)} />
      {pts.map((p, i) => {
        // CUSUM 有 C+、C− 兩條線：判異點畫在真正越界的那條線上
        const onV2 = p.flagged && panel.names && p.v2 != null && Number.isFinite(p.v2) && Number.isFinite(p.ucl) && p.v2 >= p.ucl && !(p.v >= p.ucl);
        const vv = onV2 ? (p.v2 as number) : p.v;
        if (!Number.isFinite(vv)) return null;
        const hw = Math.min(HIT_R * 2, pts.length > 1 ? (W - L - R) / (pts.length - 1) : HIT_R * 2);
        const click = props.onPoint ? () => props.onPoint!(p.lab) : undefined;
        return (
          <g key={p.lab + i}>
            <circle
              className={(p.out ? "flag" : p.flagged ? "pat" : "") + (props.onPoint ? " hit" : "") + (i === hov ? " on" : "")}
              cx={x(i)}
              cy={y(vv)}
              r={p.out ? 5 : p.flagged ? 4 : pts.length <= 60 ? 3.5 : 2.5}
              data-lab={p.lab}
              data-tip={ctlTip(panel, p, props.rules)}
              onPointerEnter={link ? () => link.setLab(p.lab) : undefined}
              onPointerLeave={link ? () => link.setLab(null) : undefined}
              onClick={click}
            />
            {/* A10：命中區寬＝相鄰點距（上限 44px）、高＝繪圖區；可見點只有 7px */}
            <rect x={x(i) - hw / 2} y={T} width={hw} height={H - T - B} className="hit-area" aria-hidden="true" data-tip={ctlTip(panel, p, props.rules)} onPointerEnter={link ? () => link.setLab(p.lab) : undefined} onPointerLeave={link ? () => link.setLab(null) : undefined} onClick={click} />
          </g>
        );
      })}
      {drag && Math.abs(drag.b - drag.a) >= 1 && <rect className="brush" data-testid="ctl-brush" x={Math.min(drag.a, drag.b)} y={T} width={Math.abs(drag.b - drag.a)} height={H - T - B} />}
      <g className="ticks">
        {tick(last ? last.ucl : NaN, "UCL")}
        {tick(perCl && last ? last.cl : panel.cl, "CL")}
        {tick(last ? last.lcl : NaN, "LCL")}
      </g>
      <g className="xl">
        {xLabels(pts.map((_, i) => x(i)), pts.map((p) => p.lab), 2, W - 2).map((l) => (
          <text key={l.i} x={l.x} y={H - 8} textAnchor="middle">
            {l.t !== l.full && <title>{l.full}</title>}
            {l.t}
          </text>
        ))}
      </g>
      {panel.unit && <text x={13} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 13 ${(T + H - B) / 2})`}>{panel.unit}</text>}
    </svg>
  );
}

/** 板序放大列：放大時寫出目前範圍與「顯示全部」；沒放大時提示可以拖曳 */
export function ZoomBar(props: { order: string[] }) {
  const link = useContext(LinkCtx);
  if (!link) return null;
  const r = link.range;
  return (
    <p className="zoombar small" data-testid="ctl-zoom">
      {r ? (
        <>
          <span>
            放大：{props.order[r[0]]}–{props.order[r[1]]}（{r[1] - r[0] + 1} / {props.order.length} 片，管制圖、滑動視窗 Ppk、T² 同步）
          </span>
          <button type="button" className="link" onClick={() => link.setRange(null)}>
            顯示全部
          </button>
        </>
      ) : (
        <span className="mute">在管制圖上左右拖曳，可放大一段板序</span>
      )}
    </p>
  );
}

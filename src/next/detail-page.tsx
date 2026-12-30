/* 展示層：第 3 層「板與焊墊細節」——板面位置圖、逐板與單一焊墊 */
import { useRef, useState, useEffect, useMemo } from "react";
import type { PointerEvent as RPointerEvent, KeyboardEvent as RKeyboardEvent } from "react";
import type { MetricSummary } from "../app/overview.mts";
import type { DetailView, MapPoint } from "../app/detail.mts";
import { mapFill } from "../app/detail.mts";
import type { LayoutInfo, IssueExt, StatsList, Run, Scope, LayoutShape } from "./engine.mjs";
import { layoutShapes } from "./engine.mjs";
import { StatsCards } from "./deep.tsx";
import { fmtInt, fmt } from "../app/format.mts";
import { spotName } from "../app/spot.mts";
import { BOARD_MAP_CAP, downsampleNote, sampleIndices } from "../app/downsample.mts";
import { DiagCards } from "./diag-cards.tsx";
import type { DiagSel } from "./diag-cards.tsx";
import { Spark } from "./overview-page.tsx";

/* ── 第 3 層「細節」 ─────────────────────────────────────────── */

export function DetailPage(props: {
  layout?: LayoutInfo;
  detail: DetailView;
  metrics: MetricSummary[];
  setMetric: (m: string) => void;
  setBoard: (b: string | null) => void;
  setSpot: (k: string | null) => void;
  mode: string | null;
  setMode: (m: string | null) => void;
  issx: IssueExt | null;
  diagSel: DiagSel;
  setDiagSel: (d: DiagSel) => void;
  stats: StatsList | null;
  run: Run;
  scope: Scope;
  onOpen3d?: () => void;
}) {
  const { detail: d } = props;
  // −1 是「全部板」：上一片走到底會回到全部板
  const bi = d.boards.findIndex((b) => b.board === d.board);
  return (
    <section className="page l3" aria-labelledby="h-l3">
      <h1 id="h-l3" className="sr">
        3 板與焊墊細節
      </h1>
      <div className="tabs" role="tablist" aria-label="量測項目">
        {props.metrics.map((m) => (
          <button key={m.key} type="button" role="tab" aria-selected={d.metric === m.key} className={"tab" + (d.metric === m.key ? " on" : "")} onClick={() => props.setMetric(m.key)}>
            {m.label}
          </button>
        ))}
      </div>
      <div className="charts">
        <label>
          板
          <select value={d.board ?? ""} onChange={(e) => props.setBoard(e.target.value || null)} aria-label="選擇板">
            <option value="">全部板（各板平均）</option>
            {d.boards.map((b) => (
              <option key={b.board} value={b.board}>
                {b.board}
              </option>
            ))}
          </select>
        </label>
        <span className="row" role="group" aria-label="逐片切換">
          <button type="button" className="btn sm" disabled={bi < 0} onClick={() => props.setBoard(bi > 0 ? d.boards[bi - 1].board : null)} data-testid="board-prev">‹ 上一片</button>
          <button type="button" className="btn sm" disabled={bi >= d.boards.length - 1} onClick={() => props.setBoard(d.boards[bi + 1].board)} data-testid="board-next">下一片 ›</button>
        </span>
        {d.pad && (
          <button type="button" className="btn ghost" onClick={() => props.setSpot(null)}>
            取消選取 {d.pad.label}
          </button>
        )}
        {props.onOpen3d && (
          <button type="button" className="btn sm" onClick={props.onOpen3d} data-testid="detail-open-3d">
            在 3D 檢視
          </button>
        )}
      </div>

      <div className="two wide-first">
        <BoardMap detail={d} layout={props.layout} onSpot={props.setSpot} mode={props.mode} setMode={props.setMode} />
        <PadCard detail={d} />
      </div>

      {props.issx && <DiagCards x={props.issx.diag} sel={props.diagSel} setSel={props.setDiagSel} onBoard={props.setBoard} spec={(props.metrics.find((m) => m.key === d.metric) || { spec: null }).spec} unit={d.unit} pfm={props.stats?.pfm ?? null} />}
      {props.stats && <StatsCards s={props.stats} onBoard={props.setBoard} />}

      <div className="card">
        <div className="card-head">
          <h2>逐板統計（{d.label}）</h2>
        </div>
        <div className="scroll">
          <table aria-label="逐板統計" data-testid="boards">
            <thead>
              <tr>
                <th>板</th>
                <th className="num">筆數</th>
                <th className="num">平均</th>
                <th className="num">σ</th>
                <th className="num">不良焊墊</th>
                <th className="num">不良率</th>
              </tr>
            </thead>
            <tbody>
              {d.boards.map((b) => (
                <tr key={b.board} className={d.board === b.board ? "sel" : undefined}>
                  <th scope="row">
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        props.setBoard(d.board === b.board ? null : b.board);
                        const el = typeof document !== "undefined" ? document.querySelector("[data-testid=bmap]") : null;
                        if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ behavior: "smooth", block: "nearest" });
                      }}
                    >
                      {b.board}
                    </button>
                  </th>
                  <td className="num">{fmtInt(b.n)}</td>
                  <td className="num">{fmt(b.mean, 1)}</td>
                  <td className="num">{fmt(b.sd, 1)}</td>
                  <td className="num">{fmtInt(b.defects)}</td>
                  <td className="num">{Number.isFinite(b.p) ? `${fmt(b.p * 100, 1)} %` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <RawTable
        detail={d}
        onSpot={(k) => {
          props.setSpot(k);
          const el = typeof document !== "undefined" ? document.querySelector("[data-testid=pad]") : null;
          if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }}
      />
    </section>
  );
}

/** 板面位置圖的縮放與平移（標準 I6）：以 viewBox 放大，倍率 1–12。
    ＋／－／重設按鈕（鍵盤、手機都能用）；⌘ 或 Ctrl 加滾輪、觸控板雙指在指標處縮放；放大後拖曳平移、雙指捏合縮放。
    拖曳超過 4px 時不當成點選。key 改變（換了板面範圍）就回到全板。 */
function useMapView(W: number, H: number, key: string) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [v, setV] = useState({ s: 1, x: 0, y: 0, key });
  const view = v.key === key ? v : { s: 1, x: 0, y: 0, key };
  const vRef = useRef(view);
  vRef.current = view;
  const moved = useRef(false);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ x: number; y: number; vx: number; vy: number; dist: number; s: number } | null>(null);
  const clamp = (s: number, x: number, y: number) => {
    const ss = Math.max(1, Math.min(12, s)), vw = W / ss, vh = H / ss;
    return { s: ss, x: Math.max(0, Math.min(W - vw, x)), y: Math.max(0, Math.min(H - vh, y)), key };
  };
  const set = (s: number, x: number, y: number) => setV(clamp(s, x, y));
  // 螢幕座標 → 目前 viewBox 座標（量不到大小時取中心）
  const toSvg = (cx: number, cy: number) => {
    const c = vRef.current, r = svgRef.current ? svgRef.current.getBoundingClientRect() : null;
    if (!r || !r.width || !r.height) return { x: c.x + W / c.s / 2, y: c.y + H / c.s / 2 };
    return { x: c.x + ((cx - r.left) / r.width) * (W / c.s), y: c.y + ((cy - r.top) / r.height) * (H / c.s) };
  };
  const zoomAt = (f: number, px?: number, py?: number) => {
    const c = vRef.current, ns = Math.max(1, Math.min(12, c.s * f));
    const ax = px ?? c.x + W / c.s / 2, ay = py ?? c.y + H / c.s / 2;
    set(ns, ax - (ax - c.x) * (c.s / ns), ay - (ay - c.y) * (c.s / ns));
  };
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const p = toSvg(e.clientX, e.clientY);
      zoomAt(Math.exp(-e.deltaY * 0.01), p.x, p.y);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  const handlers = {
    onPointerDown: (e: RPointerEvent<SVGSVGElement>) => {
      ptrs.current.set(e.pointerId ?? 0, { x: e.clientX, y: e.clientY });
      moved.current = false;
      const c = vRef.current, ps = [...ptrs.current.values()];
      const dist = ps.length > 1 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : 0;
      start.current = { x: e.clientX, y: e.clientY, vx: c.x, vy: c.y, dist, s: c.s };
    },
    onPointerMove: (e: RPointerEvent<SVGSVGElement>) => {
      if (!ptrs.current.has(e.pointerId ?? 0) || !start.current) return;
      ptrs.current.set(e.pointerId ?? 0, { x: e.clientX, y: e.clientY });
      const st = start.current, ps = [...ptrs.current.values()];
      if (ps.length > 1 && st.dist > 0) {
        // 雙指捏合：以兩指中點縮放
        const dist = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y), mid = toSvg((ps[0].x + ps[1].x) / 2, (ps[0].y + ps[1].y) / 2);
        moved.current = true;
        const c = vRef.current, ns = Math.max(1, Math.min(12, (st.s * dist) / st.dist));
        set(ns, mid.x - (mid.x - c.x) * (c.s / ns), mid.y - (mid.y - c.y) * (c.s / ns));
        return;
      }
      if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > 4) moved.current = true;
      const c = vRef.current;
      if (c.s <= 1 || !moved.current) return;
      const r = svgRef.current ? svgRef.current.getBoundingClientRect() : null;
      const kx = r && r.width ? W / c.s / r.width : 1 / c.s, ky = r && r.height ? H / c.s / r.height : 1 / c.s;
      set(c.s, st.vx - (e.clientX - st.x) * kx, st.vy - (e.clientY - st.y) * ky);
    },
    onPointerUp: (e: RPointerEvent<SVGSVGElement>) => { ptrs.current.delete(e.pointerId ?? 0); if (!ptrs.current.size) start.current = null; },
    onPointerCancel: (e: RPointerEvent<SVGSVGElement>) => { ptrs.current.delete(e.pointerId ?? 0); if (!ptrs.current.size) start.current = null; },
  };
  return {
    svgRef,
    view,
    viewBox: `${view.x.toFixed(1)} ${view.y.toFixed(1)} ${(W / view.s).toFixed(1)} ${(H / view.s).toFixed(1)}`,
    handlers,
    zoomIn: () => zoomAt(1.6),
    zoomOut: () => zoomAt(1 / 1.6),
    reset: () => set(1, 0, 0),
    /** 剛才是拖曳（或捏合），這次 click 不算點選 */
    wasDrag: () => { const m = moved.current; moved.current = false; return m; },
  };
}

/** 實際焊墊的外形（SVG path）；座標換算由呼叫端提供 */
function padPath(list: LayoutShape[], X: (x: number) => number, Y: (y: number) => number, k: number) {
  const n = (v: number) => v.toFixed(2);
  return list
    .map((p) => {
      if (p.c) { const r = n(p.c[2] * k), d = n(p.c[2] * 2 * k); return `M${n(X(p.c[0]) - p.c[2] * k)} ${n(Y(p.c[1]))}a${r} ${r} 0 1 0 ${d} 0a${r} ${r} 0 1 0 -${d} 0z`; }
      return "M" + (p.q || []).map(([x, y]) => `${n(X(x))} ${n(Y(y))}`).join("L") + "z";
    })
    .join("");
}
/** 放大到這個倍率以上，元件改用實際焊墊外形上色；全板時焊墊太小，維持方塊才看得到、點得到 */
const REAL_PAD_ZOOM = 2.5;

function BoardMap(props: { detail: DetailView; layout?: LayoutInfo; onSpot: (k: string) => void; mode?: string | null; setMode?: (m: string | null) => void }) {
  const { detail: d } = props;
  const { points, level } = d.map;
  const tgtName = d.map.basis === "mean" ? "範圍內平均" : "目標"; // 沒有設定目標時以範圍內平均當基準，不寫成目標
  const [showPads, setShowPads] = useState(true);
  const geo = useMemo(() => layoutShapes(props.layout), [props.layout]);
  const shapes = showPads && level !== "none" ? geo : null;
  const box = shapes ? [Math.min(d.map.box[0], shapes.box[0]), Math.min(d.map.box[1], shapes.box[1]), Math.max(d.map.box[2], shapes.box[2]), Math.max(d.map.box[3], shapes.box[3])] : d.map.box;
  const title = d.board ? `板面位置圖：${d.label}（${d.board}）` : `板面位置圖：${d.label}（各板平均）`;
  const W = 680, P = 14;
  const bw = Math.max(box[2] - box[0], 1), bh = Math.max(box[3] - box[1], 1);
  const H = Math.round(Math.min(460, Math.max(220, (W * bh) / bw)));
  const mv = useMapView(W, H, box.join(","));
  const k = Math.min((W - 2 * P) / bw, (H - 2 * P) / bh);
  const ox = (W - bw * k) / 2, oy = (H - bh * k) / 2;
  const X = (x: number) => ox + (x - box[0]) * k;
  const Y = (y: number) => oy + (box[3] - y) * k;
  // 整塊板的焊墊只在圖檔或板面範圍改變時重畫
  const bg = useMemo(
    () => (shapes ? { pads: padPath(shapes.pads, X, Y, k), outline: shapes.outline.map((q) => `M${X(q[0]).toFixed(2)} ${Y(q[1]).toFixed(2)}L${X(q[2]).toFixed(2)} ${Y(q[3]).toFixed(2)}`).join("") } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shapes, box.join(","), k],
  );
  const real = shapes && level === "comp" && mv.view.s >= REAL_PAD_ZOOM ? shapes : null;
  if (level === "none" || !points.length) {
    return (
      <div className="card">
        <div className="card-head">
          <h2>{title}</h2>
        </div>
        <p className="mute" data-testid="map-none">
          不適用（缺座標）— 無法做空間分析
        </p>
      </div>
    );
  }
  const fill = (p: MapPoint) => mapFill(p.t);
  const sel = d.pad ? d.pad.key : null;
  const nBad = points.filter((p) => p.bad).length;
  // 失效模式篩選（標準 I7）：其他位置淡化，留著看相對位置
  const modes = d.map.modes, modeLabel = new Map(modes.map((m) => [m.code, m.label]));
  const mode = props.mode ?? null, nMode = mode ? points.filter((p) => p.codes.includes(mode)).length : 0;
  // A11：位置 DOM 上限；不良/選取/失效模式命中全留，圖下揭露原始/顯示（統計與判定仍用全部）
  const shownPoints = sampleIndices(points.length, BOARD_MAP_CAP, points.flatMap((p, i) => (p.bad || sel === p.key || (mode && p.codes.includes(mode)) ? [i] : []))).map((i) => points[i]);
  const sampleNote = downsampleNote(points.length, shownPoints.length, "個位置");
  return (
    <div className="card">
      <div className="card-head">
        <h2>{title}</h2>
        <span className="mute small">
          {points.length} 個{level === "comp" ? "元件（元件中心座標）" : "焊墊"}，{nBad} 個有不良
        </span>
        {props.setMode && (modes.length > 0 || mode) && (
          <span className="charts">
            <label>
              失效模式
              <select value={mode ?? ""} onChange={(e) => props.setMode && props.setMode(e.target.value || null)} data-testid="bmap-mode">
                <option value="">全部位置</option>
                {mode && !modeLabel.has(mode) && <option value={mode}>{mode}（0 個位置）</option>}
                {modes.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.label}（{m.count} 個位置）
                  </option>
                ))}
              </select>
            </label>
          </span>
        )}
      </div>
      {mode && (
        <p className="zoombar small" data-testid="bmap-mode-note">
          <span>{nMode ? `只標出有「${modeLabel.get(mode) ?? mode}」的 ${nMode} 個位置，其他位置淡化` : `這個範圍沒有「${modeLabel.get(mode) ?? mode}」的位置`}</span>
          <button type="button" className="link" onClick={() => props.setMode && props.setMode(null)}>
            顯示全部位置
          </button>
        </p>
      )}
      <div className="zoombar small" role="group" aria-label="板面位置圖縮放">
        <button type="button" className="btn sm" onClick={mv.zoomIn} disabled={mv.view.s >= 12} aria-label="放大">＋</button>
        <button type="button" className="btn sm" onClick={mv.zoomOut} disabled={mv.view.s <= 1} aria-label="縮小">－</button>
        <button type="button" className="btn sm" onClick={mv.reset} disabled={mv.view.s <= 1}>全板</button>
        {geo && (
          <label>
            <input type="checkbox" checked={showPads} onChange={(e) => setShowPads(e.target.checked)} data-testid="bmap-pads" /> 顯示實際焊墊
          </label>
        )}
        <span className="mute" data-testid="bmap-zoom">{mv.view.s > 1 ? `放大 ${fmt(mv.view.s, 1)} 倍，拖曳移動` : "⌘／Ctrl＋滾輪或雙指縮放"}</span>
      </div>
      <svg ref={mv.svgRef} className={"bmap" + (mv.view.s > 1 ? " zoomed" : "")} viewBox={mv.viewBox} role="group" data-testid="bmap" data-points={shownPoints.length} data-points-total={points.length} data-bad={nBad} data-zoom={mv.view.s.toFixed(2)} aria-label={`${title}：${points.length} 個位置，${nBad} 個有不良`} {...mv.handlers}>
        <rect className="board" x={1} y={1} width={W - 2} height={H - 2} rx={6} />
        {bg && shapes && (
          <g className="gerber" data-testid="bmap-gerber" data-pads={shapes.pads.length} aria-hidden="true">
            {bg.outline && <path className="edge" d={bg.outline} />}
            <path className="pads" d={bg.pads} />
          </g>
        )}
        {shownPoints.map((p) => {
          const w = Math.max(p.w * k * 1.6, 6), h = Math.max(p.d * k * 1.6, 6);
          const cls = "spot" + (shapes ? " geo" : "") + (p.bad ? " bad" : "") + (sel === p.key ? " on" : "") + (mode && !p.codes.includes(mode) ? " dim" : "");
          const tip = `${p.label}（${p.group}）\n${d.label} ${fmt(p.v, 1)} ${d.unit}\n比${tgtName}${p.v >= d.map.tgt ? "高" : "低"} ${fmt(Math.abs(p.v - d.map.tgt), 1)}${p.bad ? (d.board ? "\n這片板在此判為不良" : `\n${d.map.nBoards} 片板中有 ${p.badBoards} 片在此判為不良`) : ""}${p.codes.length ? `\n失效模式：${p.codes.map((c) => modeLabel.get(c) ?? c).join("、")}` : ""}`;
          // 鍵盤與讀屏器也能選位置：Tab 移到方塊、Enter／空白鍵選取（健檢 M14）；
          // A11/D10：顯示位置多時逐點 Tab 不實用，只給不良/選取/模式命中停駐點，其餘仍可點選
          const a11y = {
            tabIndex: shownPoints.length <= 300 || p.bad || sel === p.key || (mode && p.codes.includes(mode)) ? 0 : undefined,
            role: "button",
            "aria-label": `${p.label}（${p.group}）${d.label} ${fmt(p.v, 1)} ${d.unit}${p.bad ? "，有不良" : ""}`,
            "aria-pressed": sel === p.key,
            onKeyDown: (e: RKeyboardEvent<SVGElement>) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                props.onSpot(p.key);
              }
            },
          } as const;
          const own = real ? real.refs[spotName(p.key)] : undefined;
          if (real && own) {
            // 點選範圍仍是整顆元件的方塊，焊墊之間的空隙也點得到
            const xs = own.flatMap((i) => { const s = real.pads[i]; return s.c ? [s.c[0] - s.c[2], s.c[0] + s.c[2]] : (s.q || []).map((q) => q[0]); });
            const ys = own.flatMap((i) => { const s = real.pads[i]; return s.c ? [s.c[1] - s.c[2], s.c[1] + s.c[2]] : (s.q || []).map((q) => q[1]); });
            const x0 = X(Math.min(...xs)), x1 = X(Math.max(...xs)), y0 = Y(Math.max(...ys)), y1 = Y(Math.min(...ys));
            return (
              <g key={p.key} className={cls} style={{ fill: fill(p) }} data-key={p.key} data-tip={tip} onClick={() => !mv.wasDrag() && props.onSpot(p.key)} {...a11y}>
                <rect className="grab" x={x0 - 2} y={y0 - 2} width={x1 - x0 + 4} height={y1 - y0 + 4} />
                <path d={padPath(own.map((i) => real.pads[i]), X, Y, k)} />
              </g>
            );
          }
          return p.round ? (
            <circle key={p.key} className={cls} cx={X(p.x)} cy={Y(p.y)} r={w / 2} style={{ fill: fill(p) }} data-key={p.key} data-tip={tip} onClick={() => !mv.wasDrag() && props.onSpot(p.key)} {...a11y} />
          ) : (
            <rect key={p.key} className={cls} x={X(p.x) - w / 2} y={Y(p.y) - h / 2} width={w} height={h} style={{ fill: fill(p) }} data-key={p.key} data-tip={tip} onClick={() => !mv.wasDrag() && props.onSpot(p.key)} {...a11y} />
          );
        })}
      </svg>
      <p className="small" data-testid="bmap-how">
        每個方塊是一個{level === "comp" ? "元件" : "焊墊"}，放在板上的實際位置（上方為板的 Y 軸正向）。顏色是{d.board ? "這片板" : "各板平均"}的{d.label}和{tgtName}差多少：越藍越低、越橘越高，接近底色表示接近{tgtName}。{d.map.basis === "mean" && `規格沒有設定目標，改用範圍內平均當基準。`}
        紅框表示{d.board ? "這片板在此位置判為不良" : `至少一片板在此位置判為不良（滑鼠移上去或點一下，看 ${d.map.nBoards} 片中有幾片）`}，所以平均接近{tgtName}的位置也可能有紅框。點一下方塊看右側的單一焊墊數值。
        {shapes && `底圖是板面圖檔的 ${shapes.pads.length.toLocaleString("zh-Hant")} 個焊墊${level === "comp" ? `；放大到 ${REAL_PAD_ZOOM} 倍以上，元件改以自己的實際焊墊上色，同一顆元件的焊墊同色（座標檔只有元件位置，分不出是哪一腳）` : ""}。`}
        {sampleNote && <span data-testid="bmap-sample"> {sampleNote}，不良/選取位置全留，未顯示位置仍可在原始資料表選取。</span>}
      </p>
      <p className="legend">
        <span className="sw lo" /> ≤ {fmt(d.map.tgt - d.map.span * 0.6, 1)}（偏低） <span className="sw mid" /> {tgtName} {fmt(d.map.tgt, 1)} <span className="sw hi" /> ≥ {fmt(d.map.tgt + d.map.span * 0.6, 1)}（偏高）{" "}
        <span className="sw badline" /> {d.board ? "此板判為不良" : "曾判為不良"} · {d.label}，單位 {d.unit}
      </p>
    </div>
  );
}

function PadCard(props: { detail: DetailView }) {
  const p = props.detail.pad;
  const d = props.detail;
  return (
    <div className="card" data-testid="pad">
      <div className="card-head">
        <h2>{p ? `${p.level === "comp" ? "元件" : "焊墊"} ${p.label}` : "單一焊墊"}</h2>
        {p && (
          <span className="mute small">
            {p.group}
            {p.comp && p.level === "pad" ? ` · ${p.comp}` : ""} · {d.board ? d.board : "各板平均"}
          </span>
        )}
      </div>
      {!p && <p className="mute">點位置圖上的焊墊，或原始資料表的焊墊名稱</p>}
      {p && (
        <>
          <table className="kv kv-multi" aria-label="6 項數值">
            <tbody>
              {p.values.map((v) => (
                <tr key={v.key} data-metric={v.key} className={v.out ? "out" : undefined}>
                  <th>{v.label}</th>
                  <td className="num">
                    {fmt(v.v, 1)} <span className="mute small">{v.unit}</span>
                  </td>
                  <td className="mute small">{specOf(v.spec)}</td>
                  <td>{v.out ? <span className="badge">超規</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small">不良：{p.defects.length ? p.defects.join("、") : "無"}</p>
          <div className="trend">
            <span className="mute small">
              {d.label}在各板的值（{p.trend.length} 片）
            </span>
            <Spark values={p.trend.map((t) => t.v)} />
          </div>
        </>
      )}
    </div>
  );
}

function specOf(s: { lsl?: number | null; usl?: number | null } | null) {
  if (!s) return "—";
  const lo = typeof s.lsl === "number" ? s.lsl : null, hi = typeof s.usl === "number" ? s.usl : null;
  if (lo != null && hi != null) return `${lo}–${hi}`;
  if (lo != null) return `≥ ${lo}`;
  if (hi != null) return `≤ ${hi}`;
  return "—";
}

function RawTable(props: { detail: DetailView; onSpot: (k: string) => void }) {
  const { detail: d } = props;
  const what = d.pad ? `${d.pad.label} 在各板` : d.board ? d.board : "範圍內全部";
  return (
    <div className="card">
      <div className="card-head">
        <h2>原始資料（{what}）</h2>
        <span className="mute small" data-testid="raw-count">
          {d.rawTotal > d.raw.length ? `顯示前 ${d.raw.length} 筆，共 ${d.rawTotal.toLocaleString("zh-Hant")} 筆` : `${d.rawTotal.toLocaleString("zh-Hant")} 筆`}
        </span>
      </div>
      <div className="scroll">
        <table className="raw" aria-label="原始資料">
          <thead>
            <tr>
              <th>板</th>
              <th>焊墊</th>
              <th>元件</th>
              <th>群組</th>
              {d.rawCols.map((c) => (
                <th key={c.key} className="num">
                  {c.label}
                </th>
              ))}
              <th>不良</th>
            </tr>
          </thead>
          <tbody>
            {d.raw.map((r, i) => (
              <tr key={i}>
                <td>{r.board}</td>
                <td>
                  <button type="button" className="link" onClick={() => props.onSpot(r.key)}>
                    {r.pad}
                  </button>
                </td>
                <td>{r.comp}</td>
                <td>{r.group}</td>
                {r.vals.map((v, j) => (
                  <td key={j} className="num">
                    {fmt(v, 1)}
                  </td>
                ))}
                <td className={r.defects.length ? "bad" : undefined}>{r.defects.join("、")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

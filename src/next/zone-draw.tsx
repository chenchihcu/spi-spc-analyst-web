/* 展示層：在板圖上拖曳框出階梯鋼板的區域。按「框選」才進入框選，平常不擋手機捲動；座標也可以在下方表格直接輸入。 */
import { useMemo, useRef, useState } from "react";
import type { PointerEvent as RPointerEvent } from "react";
import type { Run, ZoneRect } from "./engine.mjs";
import { withZoneDrawn, zoneMap } from "./engine.mjs";
import { fmt } from "../app/format.mts";

const W = 640, PAD = 10;

export function ZoneDraw(props: { run: Run; onApply: (next: Run, note: string) => void }) {
  const m = useMemo(() => zoneMap(props.run), [props.run]);
  const [on, setOn] = useState(false);
  const [target, setTarget] = useState("new");
  const [drag, setDrag] = useState<ZoneRect | null>(null);
  const svg = useRef<SVGSVGElement | null>(null);
  const b = m.box;
  const k = b ? Math.min((W - 2 * PAD) / (b.x1 - b.x0), 460 / (b.y1 - b.y0)) : 1;
  const H = b ? (b.y1 - b.y0) * k + 2 * PAD : 0, ox = b ? (W - (b.x1 - b.x0) * k) / 2 : 0;
  const X = (x: number) => ox + (x - (b ? b.x0 : 0)) * k, Y = (y: number) => PAD + ((b ? b.y1 : 0) - y) * k;
  const dots = useMemo(() => m.pts.map(([x, y]) => `M${(X(x) - 1).toFixed(1)} ${(Y(y) - 1).toFixed(1)}h2v2h-2z`).join(""), [m]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!b) return <p className="mute small" data-testid="zone-nomap">這份資料沒有座標，不能在板圖上框選；請用「元件群組」指定範圍。</p>;

  const at = (e: RPointerEvent<SVGSVGElement>) => {
    const r = svg.current ? svg.current.getBoundingClientRect() : null, s = r && r.width ? W / r.width : 1;
    const x = b.x0 + ((e.clientX - (r ? r.left : 0)) * s - ox) / k, y = b.y1 - ((e.clientY - (r ? r.top : 0)) * s - PAD) / k;
    return { x: Math.max(b.x0, Math.min(b.x1, x)), y: Math.max(b.y0, Math.min(b.y1, y)) };
  };
  const down = (e: RPointerEvent<SVGSVGElement>) => {
    if (!on) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 有些瀏覽器在觸控取消後不給捕捉，拖曳仍可用 */ }
    const p = at(e);
    setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  };
  const move = (e: RPointerEvent<SVGSVGElement>) => { if (drag) { const p = at(e); setDrag({ ...drag, x1: p.x, y1: p.y }); } };
  const up = () => {
    if (!drag) return;
    setDrag(null);
    const i = target === "new" ? null : m.rects.findIndex((z) => String(z.id) === target);
    if (i === -1) return;
    const next = withZoneDrawn(props.run, i, drag);
    if (next === props.run) return; // 太小，當作誤觸
    setOn(false);
    props.onApply(next, i === null ? "已新增框選的區域，請在表格填厚度" : `${m.rects[i].name} 的範圍已更新`);
  };
  const box = (r: ZoneRect) => ({ x: X(Math.min(r.x0, r.x1)), y: Y(Math.max(r.y0, r.y1)), width: Math.abs(r.x1 - r.x0) * k, height: Math.abs(r.y1 - r.y0) * k });
  const originIn = b.x0 <= 0 && 0 <= b.x1 && b.y0 <= 0 && 0 <= b.y1;

  return (
    <div data-testid="zone-draw">
      <div className="row">
        <label className="small">
          框選給{" "}
          <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="框選給哪個區域" data-testid="zone-target">
            <option value="new">新的區域</option>
            {m.rects.map((z) => <option key={z.id} value={String(z.id)}>{z.name}</option>)}
          </select>
        </label>
        <button type="button" className={"btn sm" + (on ? " primary" : "")} aria-pressed={on} onClick={() => { setOn(!on); setDrag(null); }} data-testid="zone-pen">{on ? "取消框選" : "在板圖上框選"}</button>
        <span className="mute small" role="status">{drag ? `${fmt(Math.abs(drag.x1 - drag.x0), 1)} × ${fmt(Math.abs(drag.y1 - drag.y0), 1)} mm` : on ? "在圖上按住拖曳出範圍" : ""}</span>
      </div>
      <svg ref={svg} className={"zmap" + (on ? " draw" : "")} viewBox={`0 0 ${W} ${H.toFixed(0)}`} role="img" aria-label={`板圖：${m.pts.length} 個${m.level === "comp" ? "元件" : "焊墊"}位置、${m.rects.filter((z) => z.r).length} 個階梯區域`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} data-testid="zone-map">
        <path className="pts" d={dots} />
        {m.rects.map((z) => z.r && (
          <g key={z.id}>
            <rect className="zone" {...box(z.r)} />
            <text x={X(Math.min(z.r.x0, z.r.x1)) + 3} y={Y(Math.max(z.r.y0, z.r.y1)) - 4 < 12 ? Y(Math.min(z.r.y0, z.r.y1)) + 14 : Y(Math.max(z.r.y0, z.r.y1)) - 4}>{z.name} {z.t} µm</text>
          </g>
        ))}
        {drag && <rect className="new" {...box(drag)} />}
        <text x={W - PAD} y={H - 2} textAnchor="end">X →</text>
        <text x={PAD} y={14}>Y ↑</text>
        {originIn && (
          <g>
            <circle className="origin" cx={X(0)} cy={Y(0)} r={3} />
            <text x={Math.min(X(0) + 5, W - 92)} y={Math.max(Y(0) - 5, 12)}>原點 (0, 0)</text>
          </g>
        )}
      </svg>
      <p className="mute small">板圖方向：X 向右增加、Y 向上增加；原點與量測資料相同（X＝0、Y＝0），不在板圖左上角{originIn ? "，圖上已標原點" : "，原點不在目前板圖範圍內"}。</p>
      {m.level === "comp" && <p className="mute small">座標檔只有元件中心，元件中心在框內就整顆算進這個區域。</p>}
    </div>
  );
}

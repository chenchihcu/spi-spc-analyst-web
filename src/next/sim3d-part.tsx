/* 展示層：3D 錫膏模擬下方的讀值——零件特寫（三個項目、各焊墊範圍、逐板走勢）、焊墊量測值、剖面、差最多的零件與不良清單。 */
import { useEffect, useState } from "react";
import type { Run, Sim3dPart, Sim3dTerrain, Sim3dView } from "./engine.mjs";
import { DEFECTS } from "../domain/state.mjs";
import type { Spec } from "../domain/state.mjs";
import { POS_TEXT, SIZE_TEXT, pasteShape } from "../app/sim3d.mts";
import type { SimItem, SimValue, TerrainMetric } from "../app/sim3d.mts";
import { fmt } from "../app/format.mts";
import { DEFECT_PAGE, windowShown } from "../app/downsample.mts";
import { LineLimit, niceTicks, useFitWidth, yTickN } from "./charts.tsx";

export const METRIC = { volume: ["體積", "%"], height: ["高度", "µm"], area: ["面積", "%"] } as const;
const signed = (v: number, d = 1) => (v > 0 ? "+" : "") + fmt(v, d);

export function Seg<K extends string>(props: { label: string; value: K; opts: readonly (readonly [K, string])[]; set: (v: K) => void; disabled?: boolean }) {
  return (
    <div className="seg3" role="group" aria-label={props.label}>
      <span className="mute small">{props.label}</span>
      {props.opts.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={props.value === k} disabled={props.disabled} onClick={() => props.set(k)}>
          {l}
        </button>
      ))}
    </div>
  );
}

const pct = (n: number) => `${fmt(n, 1)}%`;
export function Readout(props: { v: Sim3dView; item: SimItem | null; val: SimValue | null }) {
  const { item: it, val, v } = props;
  if (!it || !val) {
    return (
      <div className="subpanel" data-testid="sim3d-read">
        <h3>量測值</h3>
        <p className="mute small">點選 3D 上的錫膏，或點下方不良清單的焊墊</p>
      </div>
    );
  }
  const multi = v.use.length > 1, range = it.kind === "block" || multi ? (a: number, b: number, d = 1) => `（${fmt(a, d)}～${fmt(b, d)}）` : () => "";
  return (
    <div className="subpanel" data-testid="sim3d-read">
      <h3>
        {it.label} <small>{v.name} · {it.group}{it.kind === "block" ? ` · ${it.n} 個焊墊的平均（最低～最高）` : multi ? "（最低～最高）" : ""}</small>
      </h3>
      <dl className="stats">
        <dt>體積</dt>
        <dd>{pct(val.v)}{range(val.vMin, val.vMax)}</dd>
        <dt>高度</dt>
        <dd>{fmt(val.h, 1)} µm{range(val.hMin, val.hMax)}</dd>
        <dt>高度 %</dt>
        <dd>{pct(val.hp)}（鋼板 {fmt(it.thk, 0)} µm）</dd>
        <dt>面積</dt>
        <dd>{pct(val.a)}</dd>
        {v.model.has.offset && it.kind === "pad" && (
          <>
            <dt>偏移 X／Y</dt>
            <dd>{fmt(val.dx, 0)}／{fmt(val.dy, 0)} µm</dd>
          </>
        )}
        {val.peak != null && (
          <>
            <dt>拉尖</dt>
            <dd>{fmt(val.peak, 1)} µm</dd>
          </>
        )}
        <dt>判定</dt>
        <dd>{val.codes.length ? val.codes.map((c) => (DEFECTS as Record<string, string>)[c] ?? c).join("、") + (multi ? `（${val.nBoards} 片中 ${val.badBoards} 片）` : "") : "規格內"}</dd>
        <dt>位置</dt>
        <dd>{it.kind === "pad" ? POS_TEXT[it.pos] : "只有零件中心，方塊大小是示意"}</dd>
        {it.kind === "pad" && (
          <>
            <dt>尺寸</dt>
            <dd>{fmt(it.L, 2)}{it.round ? "" : ` × ${fmt(it.W, 2)}`} mm，{SIZE_TEXT[it.size]}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

/** 焊墊剖面：底寬與平均高度是量到的，頂面一律平頂（檔案沒有形狀資料） */
export function Profile(props: { v: Sim3dView; item: SimItem | null; val: SimValue | null; run: Run }) {
  const { item: it, val } = props;
  const [axis, setAxis] = useState<"X" | "Y">("X");
  const [ref, W] = useFitWidth();
  const H = 200, L = 54, R = 12, T = 18, B = 40;
  const g = it && val && it.kind === "pad" ? { it, val, s: pasteShape(it, val) } : null;
  const specsG = (props.run.cfg as { specsG?: Record<string, Record<string, Spec>> }).specsG;
  const sp = (it && specsG && specsG[it.group] && specsG[it.group].height) || props.run.cfg.specs.height;
  const step = Boolean((props.run.cfg as { step?: { on?: boolean } }).step?.on);
  if (!g) {
    return (
      <div className="subpanel" data-testid="sim3d-profile">
        <h3>焊墊剖面（推估）</h3>
        <p className="mute small">{it ? "這顆零件沒有腳位與焊墊尺寸，無法畫剖面" : "選一個焊墊後顯示"}</p>
      </div>
    );
  }
  const ap = (axis === "X" ? g.it.L : g.it.W) * 1000, w = (axis === "X" ? g.s.w : g.s.d) * 1000, off = axis === "X" ? g.val.dx : g.val.dy, h = g.s.h;
  const lim = step ? [] : [["LSL", sp?.lsl, "rl"], ["USL", sp?.usl, "rl"]].filter((q): q is [string, number, string] => typeof q[1] === "number" && Number.isFinite(q[1]));
  const half = Math.max(ap / 2, w / 2 + Math.abs(off)) * 1.25, top = Math.max(h, g.it.thk, ...lim.map((q) => q[1])) * 1.2;
  const x = (u: number) => L + ((u + half) / (2 * half)) * (W - L - R), y = (u: number) => H - B - (u / top) * (H - B - T);
  const yt = niceTicks(0, top, yTickN(H - B - T)), xt = niceTicks(-half, half, 4);
  return (
    <div className="subpanel" data-testid="sim3d-profile">
      <div className="card-head">
        <h3>焊墊剖面（推估）</h3>
        <Seg label="方向" value={axis} opts={[["X", "X"], ["Y", "Y"]] as const} set={setAxis} />
      </div>
      <svg ref={ref} className="svgc" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`${g.it.label} ${axis} 方向剖面（非等比例）：寬 ${fmt(w, 0)} µm，平均高度 ${fmt(h, 1)} µm${step ? "；階梯區域依區域厚度判定，未畫規格線" : ""}`}>
        {yt.ticks.map((t) => (
          <g key={"y" + t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" />
            <text x={L - 5} y={y(t) + 4} className="tick" textAnchor="end">{fmt(t, yt.digits)}</text>
          </g>
        ))}
        {xt.ticks.map((t) => (
          <text key={"x" + t} x={x(t)} y={H - B + 16} className="tick" textAnchor="middle">{fmt(t, 0)}</text>
        ))}
        <text x={(L + W - R) / 2} y={H - 6} className="atitle" textAnchor="middle">{axis} 方向（µm）</text>
        <text x={13} y={(H - B + T) / 2} className="atitle" textAnchor="middle" transform={`rotate(-90 13 ${(H - B + T) / 2})`}>高度（µm）</text>
        <rect x={x(off - w / 2)} y={y(h)} width={Math.max(1, x(off + w / 2) - x(off - w / 2))} height={y(0) - y(h)} className="paste3" data-tip={`${g.it.label}\n寬 ${fmt(w, 0)} µm\n平均高度 ${fmt(h, 1)} µm`} />
        <rect x={x(-ap / 2)} y={y(g.it.thk)} width={x(ap / 2) - x(-ap / 2)} height={y(0) - y(g.it.thk)} className="ap3" />
        <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} className="axis" />
        {lim.map(([n, u]) => (
          <g key={n}>
            <line x1={L} x2={W - R} y1={y(u)} y2={y(u)} className="lim" />
            <text x={W - R - 2} y={y(u) - 4} className="rlab" textAnchor="end">{n} {fmt(u, 0)}</text>
          </g>
        ))}
      </svg>
      <p className="legend3">
        <span><i className="sq paste3" />寬與平均高度由量測值換算，頂面形狀沒有資料，畫成平頂</span>
        <span><i className="sq ln ap3" />鋼板開孔（{SIZE_TEXT[g.it.size]}）</span>
        <span>非等比例：橫軸寬與縱軸高度各自縮放，長度不可直接相比，請看軸刻度</span>
        {step && <span>階梯區域依區域厚度判定，未畫規格線</span>}
      </p>
    </div>
  );
}

export function Defects(props: { v: Sim3dView; onPick: (i: number) => void }) {
  const { v } = props, off = v.model.has.offset, multi = v.use.length > 1;
  // D10：視窗化渲染——只畫顯示列，逐列按鈕的 Tab 停駐隨顯示列數有界；排序不變，可逐步展開，揭露顯示/總數
  const [shown, setShown] = useState(DEFECT_PAGE);
  useEffect(() => setShown(DEFECT_PAGE), [v]);
  const rows = v.defects.slice(0, shown);
  return (
    <>
    <div className="scroll tbl3">
      <table aria-label="不良焊墊" data-testid="sim3d-def" data-shown={rows.length} data-total={v.defects.length}>
        <thead>
          <tr>
            <th>焊墊</th>
            <th>判定</th>
            {multi && <th className="num">超出規格的板數</th>}
            <th className="num">體積 %</th>
            <th className="num">高度 µm</th>
            <th className="num">面積 %</th>
            {off && <th className="num">偏移 X／Y µm</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.comp + "|" + d.pad + "|" + (d.figure || "")}>
              <td>
                {d.item != null ? (
                  <button type="button" className="link" onClick={() => props.onPick(d.item as number)}>{d.pad}{d.figure ? ` · 子板 ${d.figure}` : ""}</button>
                ) : <>{d.pad}{d.figure ? ` · 子板 ${d.figure}` : ""}</>}
              </td>
              <td>{d.text}</td>
              {multi && <td className="num">{d.n}</td>}
              <td className="num">{fmt(d.v, 1)}</td>
              <td className="num">{fmt(d.h, 1)}</td>
              <td className="num">{fmt(d.a, 1)}</td>
              {off && <td className="num">{fmt(d.dx, 0)}／{fmt(d.dy, 0)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {v.defects.length > DEFECT_PAGE && (
      <p className="zoombar small" data-testid="sim3d-def-window">
        <span>顯示 {rows.length.toLocaleString("zh-Hant")} / 共 {v.defects.length.toLocaleString("zh-Hant")} 列（依原排序，完整清單仍在匯出）</span>
        {rows.length < v.defects.length && (
          <button type="button" className="btn sm" onClick={() => setShown((s) => windowShown(v.defects.length, s))}>
            顯示更多（+{DEFECT_PAGE} 列）
          </button>
        )}
      </p>
    )}
    </>
  );
}

/** 一顆零件三個項目一起看：差在面積、高度還是體積 */
export function PartStats(props: { t: Sim3dTerrain; comp: number }) {
  const { t } = props, c = t.model.comps[props.comp], col = t.cols[props.comp], n = t.peers.get(c.group) ?? 0, multi = t.use.length > 1;
  return (
    <div className="scroll">
      <table aria-label={`${c.label} 三個項目`} data-testid="sim3d-stats">
        <thead>
          <tr>
            <th>項目</th>
            <th className="num">平均</th>
            <th className="num">{t.model.peer}平均</th>
            <th className="num">差</th>
            <th className="num">規格目標</th>
            {multi && <th className="num">各板最低～最高</th>}
          </tr>
        </thead>
        <tbody>
          {(Object.keys(METRIC) as TerrainMetric[]).map((k) => {
            const s = col.stats[k];
            if (!s) return null;
            return (
              <tr key={k} className={k === t.metric ? "sel" : undefined}>
                <th scope="row">{METRIC[k][0]}（{METRIC[k][1]}）</th>
                <td className="num">{fmt(s.mean, 1)}</td>
                <td className="num">{s.peer == null ? "—" : fmt(s.peer, 1)}</td>
                <td className="num">{s.peer == null ? "—" : signed(s.mean - s.peer)}</td>
                <td className="num">{fmt(s.target, 0)}</td>
                {multi && <td className="num">{fmt(s.min, 1)}～{fmt(s.max, 1)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mute small">{c.group}：{n} 顆{n < 5 ? `，不到 5 顆，不和${t.model.peer}比較` : `${t.model.peer}零件（含這一顆）`}</p>
    </div>
  );
}

/** 各焊墊在選取的板上的最低～最高（橫條）與平均（圓點）；點一列選這個焊墊。pad 是選取鍵 */
export function PadRanges(props: { p: Sim3dPart; metric: TerrainMetric; pad: string | null; onPad: (pad: string, item: number) => void }) {
  const { p, metric } = props, [ref, W] = useFitWidth(), RH = 22, L = 84, R = 16, T = 40, B = 6, H = T + p.pads.length * RH + B;
  const lims = [["LSL", p.spec?.lsl], ["USL", p.spec?.usl]].filter((q): q is [string, number] => typeof q[1] === "number" && Number.isFinite(q[1]));
  const lo0 = Math.min(...p.pads.map((q) => q.min), ...lims.map((q) => q[1])), hi0 = Math.max(...p.pads.map((q) => q.max), ...lims.map((q) => q[1])), g = (hi0 - lo0) * 0.05 || 1, lo = Math.max(0, lo0 - g), hi = hi0 + g;
  const x = (v: number) => L + ((v - lo) / (hi - lo)) * (W - L - R), tk = niceTicks(lo, hi, 5), out = (v: number) => lims.some(([n, u]) => (n === "LSL" ? v < u : v > u));
  return (
    <div className="ranges3">
      <svg ref={ref} className="svgc" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="group" aria-label={`各焊墊的${METRIC[metric][0]}範圍`} data-testid="sim3d-ranges">
        {tk.ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={T} y2={H - B} className="grid" />
            <text x={x(t)} y={T - 7} className="tick" textAnchor="middle">{fmt(t, tk.digits)}</text>
          </g>
        ))}
        {lims.map(([n, u]) => <line key={n} x1={x(u)} x2={x(u)} y1={T} y2={H - B} className="lim" />)}
        {p.pads.map((q, i) => {
          const y = T + i * RH + RH / 2, on = props.pad === q.key, bad = out(q.min) || out(q.max);
          return (
            <g key={q.pad} className={"rg3" + (on ? " on" : "")} data-pad={q.pad} role="button" tabIndex={0} aria-pressed={on} aria-label={`${q.pad} 平均 ${fmt(q.mean, 1)}，最低 ${fmt(q.min, 1)}，最高 ${fmt(q.max, 1)}`}
              onClick={() => props.onPad(q.key, q.item)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); props.onPad(q.key, q.item); } }}
              data-tip={`${q.pad}\n平均 ${fmt(q.mean, 1)} ${METRIC[metric][1]}${p.trend.length > 1 ? `\n最低 ${fmt(q.min, 1)}（${q.minBoard}）\n最高 ${fmt(q.max, 1)}（${q.maxBoard}）\n${p.trend.length} 片中 ${q.badBoards} 片超出規格` : ""}`}>
              <rect x={0} y={y - RH / 2} width={W} height={RH} className="hit3" />
              <text x={L - 8} y={y + 4} textAnchor="end" className="tick">{q.pad.length > 11 ? "…" + q.pad.slice(-10) : q.pad}</text>
              <line x1={x(q.min)} x2={x(q.max)} y1={y} y2={y} className={"bar3" + (bad ? " bad3" : "")} />
              <circle cx={x(q.mean)} cy={y} r={4} className={out(q.mean) ? "bad" : "pt"} />
            </g>
          );
        })}
        <text x={(L + W - R) / 2} y={14} className="atitle" textAnchor="middle">{METRIC[metric][0]}（{METRIC[metric][1]}）</text>
      </svg>
    </div>
  );
}

/** 零件特寫：各焊墊範圍與逐板走勢，點走勢上的板就在 3D 換成那片板 */
export function PartCharts(props: { p: Sim3dPart; metric: TerrainMetric; name: string; comp: string; pad: string | null; onPad: (pad: string, item: number) => void; onBoard: (b: string) => void }) {
  const { p, metric } = props, out = (v: number) => (typeof p.spec?.lsl === "number" && v < p.spec.lsl) || (typeof p.spec?.usl === "number" && v > p.spec.usl), all = p.trend.reduce((s, t) => s + t.mean, 0) / (p.trend.length || 1);
  return (
    <div className="two">
      <div className="subpanel">
        <h3>各焊墊的{METRIC[metric][0]} <small>{p.pads.length} 個焊墊 · {props.name}</small></h3>
        <PadRanges p={p} metric={metric} pad={props.pad} onPad={props.onPad} />
        <p className="mute small">{p.trend.length > 1 ? "橫條是最低到最高，圓點是平均" : "圓點是這片板的值"}；紅色超出規格，虛線是規格界限</p>
      </div>
      <div className="subpanel">
        <h3>逐板走勢 <small>{props.comp} 全部焊墊的平均{METRIC[metric][0]}</small></h3>
        {p.trend.length > 1 ? (
          <>
            <LineLimit labels={p.trend.map((t) => t.board)} values={p.trend.map((t) => t.mean)} flag={p.trend.map((t) => out(t.mean))} center={all} centerLabel={`平均 ${fmt(all, 1)}`} label={`${props.comp} 逐板平均${METRIC[metric][0]}`} testid="sim3d-trend" digits={1} xTitle="板號" yTitle={`${METRIC[metric][0]}（${METRIC[metric][1]}）`} onPoint={props.onBoard} />
            <p className="mute small">點一片板，3D 換成那片板</p>
          </>
        ) : (
          <p className="mute small">只選了一片板。選「全部平均」或「一段板序」看走勢</p>
        )}
      </div>
    </div>
  );
}

/** 和比較基準差最多的零件 */
export function Extremes(props: { t: Sim3dTerrain; sel: number | null; onPick: (i: number) => void }) {
  const { t } = props, u = METRIC[t.metric][1], rows = t.cols.flatMap((c, i) => (c.diff == null ? [] : [{ i, d: c.diff, s: c.stats[t.metric]! }])).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 30);
  return (
    <div className="scroll tbl3">
      <table aria-label={`和${t.ref}差最多的零件`} data-testid="sim3d-top">
        <thead>
          <tr>
            <th>零件</th>
            <th className="num">差</th>
            <th className="num">平均 {u}</th>
            <th className="num">{t.ref} {u}</th>
            <th>封裝</th>
            <th>體積和面積 × 高度</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ i, d, s }) => (
            <tr key={i} className={props.sel === i ? "sel" : undefined}>
              <td><button type="button" className="link" onClick={() => props.onPick(i)}>{t.model.comps[i].label}</button></td>
              <td className="num">{signed(d)}</td>
              <td className="num">{fmt(s.mean, 1)}</td>
              <td className="num">{fmt(s.mean - d, 1)}</td>
              <td>{t.model.comps[i].group}</td>
              <td>{t.model.comps[i].odd ? "對不上" : "相符"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

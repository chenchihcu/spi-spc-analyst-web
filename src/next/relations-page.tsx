/* 展示層：第 4 層「關聯分析」——相關矩陣、平方和佔比與多變異圖 */
import { useState } from "react";
import type { MetricSummary } from "../app/overview.mts";
import { factorResult } from "../app/relations.mts";
import type { RelationsView } from "../app/relations.mts";
import type { IssueExt, DeepExt } from "./engine.mjs";
import type { DeepSel } from "./deep.tsx";
import { DeepCards } from "./deep.tsx";
import { useFitWidth, niceTicks, yTickN, xLabels } from "./charts.tsx";
import { textWidth } from "../app/ticks.mts";
import { fmtP, fmt } from "../app/format.mts";
import { ScatterHACard, FmCard } from "./diag-cards.tsx";

/* ── 第 4 層「關聯分析」 ─────────────────────────────────────── */

const XV_LABEL: Record<string, string> = { ok: "一致", warn: "注意", ng: "異常", na: "不適用" };

export function RelationsPage(props: { big: boolean; rel: RelationsView; metrics: MetricSummary[]; setMetric: (m: string) => void; issx: IssueExt | null; deep: DeepExt | null; deepSel: DeepSel; setDeepSel: (s: DeepSel) => void; panel?: boolean; onPad?: (board: string | null, pad: string) => void }) {
  const { rel } = props;
  return (
    <section className="page l4" aria-labelledby="h-l4">
      <h1 id="h-l4" className="sr">
        4 關聯分析
      </h1>
      <div className="tabs" role="tablist" aria-label="量測項目">
        {props.metrics.map((m) => (
          <button key={m.key} type="button" role="tab" aria-selected={rel.metric === m.key} className={"tab" + (rel.metric === m.key ? " on" : "")} onClick={() => props.setMetric(m.key)}>
            {m.label}
          </button>
        ))}
      </div>

      <div className="two">
        <CorrCard rel={rel} />
        <VarianceCard rel={rel} />
      </div>

      <div className="card">
        <div className="card-head">
          <h2>分層比較（{rel.label}）</h2>
        </div>
        <div className="scroll">
          <table aria-label="分層比較" data-testid="factors">
            <thead>
              <tr>
                <th>因素</th>
                <th>比較</th>
                <th className="num">p 值</th>
                <th>結果</th>
              </tr>
            </thead>
            <tbody>
              {rel.factors.map((f) => (
                <tr key={f.key} data-factor={f.key}>
                  <th scope="row">{f.name}</th>
                  <td className="wrap">{f.reason ?? f.detail}</td>
                  <td className="num">{fmtP(f.p)}</td>
                  <td className="wrap"><FactorResult f={f} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {posConfound(rel) && (
          <p className="note" data-testid="pos-confound">
            {posConfound(rel)}
          </p>
        )}
      </div>

      <MultiVariCard rel={rel} />

      <div className="card">
        <div className="card-head">
          <h2>交叉驗證</h2>
          <span className="mute small">{rel.label}</span>
        </div>
        {rel.checks.length === 0 && <p className="mute">沒有資料</p>}
        <ul className="xv" data-testid="checks">
          {rel.checks.map((c, i) => (
            <li key={i} data-st={c.st}>
              <span className={"pill " + c.st}>{XV_LABEL[c.st]}</span>
              <b>{c.k}</b>
              <span className="mute small">{c.src}</span>
              <span className="ev">{c.ev}</span>
            </li>
          ))}
        </ul>
      </div>
      {props.issx && (
        <div className="two">
          <ScatterHACard sc={props.issx.scatter} onPad={props.onPad} />
          <FmCard fm={props.issx.fm} />
        </div>
      )}
      {props.deep && <DeepCards big={props.big} x={props.deep} sel={props.deepSel} setSel={props.setDeepSel} panel={props.panel} onPad={props.onPad} />}
    </section>
  );
}

function CorrCard(props: { rel: RelationsView }) {
  const { corr, metric } = props.rel;
  return (
    <div className="card">
      <div className="card-head">
        <h2>量測項目相關矩陣</h2>
        <span className="mute small">{corr.n.toLocaleString("zh-Hant")} 筆焊墊（各項目都有值）</span>
      </div>
      {corr.keys.length < 2 ? (
        <p className="mute">量測項目不足</p>
      ) : (
        <div className="scroll">
          <table className="corr" aria-label="量測項目相關矩陣" data-testid="corr" data-nosort>
            <thead>
              <tr>
                <th />
                {corr.labels.map((l) => (
                  <th key={l} scope="col" className="num">
                    {l}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {corr.m.map((row, i) => (
                <tr key={corr.keys[i]} className={corr.keys[i] === metric ? "sel" : undefined}>
                  <th scope="row">{corr.labels[i]}</th>
                  {row.map((r, j) => (
                    <td key={j} className="num" style={i === j || !Number.isFinite(r) ? undefined : { background: `color-mix(in srgb, ${r < 0 ? "var(--lo)" : "var(--hi)"} ${Math.round(Math.min(1, Math.abs(r)) * 55)}%, transparent)` }}>
                      {fmt(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="legend">皮爾森相關係數 r，−1 到 1{corr.zeroVar && corr.zeroVar.length ? `；${corr.zeroVar.join("、")} 零變異無法計算相關係數（格內「—」）` : ""}</p>
    </div>
  );
}

/** 板面位置有顯著差異、同時元件群組間差異也明顯時，位置效應多半是「哪種元件放在哪裡」造成的，提醒讀者改看單一群組 */
function FactorResult(props: { f: RelationsView["factors"][number] }) {
  const r = factorResult(props.f);
  return <span className={r.tone === "sig" ? "badge" : r.tone === "small" ? undefined : "mute"}>{r.text}</span>;
}

function posConfound(rel: RelationsView) {
  const pos = rel.factors.filter((f) => f.key.startsWith("pos") && !f.reason && f.p < 0.05);
  const g = (rel.variance.layers ?? []).find((l) => l.label.startsWith("元件群組"));
  if (!pos.length || !g || !(g.pct >= 6)) return "";
  return `板面位置的差異可能來自不同元件群組擺在不同位置（元件群組間占總平方和 ${fmt(g.pct, 1)} %），不一定是刮刀或板面造成；下方「板面 X／Y 剖面」同理。請把分析範圍縮到單一元件群組再判斷。`;
}

function VarianceCard(props: { rel: RelationsView }) {
  const v = props.rel.variance;
  const layers = v.layers ?? [];
  return (
    <div className="card">
      <div className="card-head">
        <h2>平方和佔比（{props.rel.label}）</h2>
      </div>
      {v.insufficient || !layers.length ? (
        <p className="mute">{v.reason || "資料不足"}</p>
      ) : (
        <>
          <div className="stack" aria-hidden="true">
            {layers.map((l, i) => (
              <span key={l.key} className={"seg s" + (i % 8)} style={{ width: `${Math.max(0, l.pct)}%` }} />
            ))}
          </div>
          <ul className="layers" data-testid="variance">
            {layers.map((l, i) => (
              <li key={l.key} className={v.dominant && v.dominant.key === l.key ? "dom" : undefined}>
                <span className={"key s" + (i % 8)} />
                <span>{l.label}{l.pct < 0.5 ? "（未達 0.5%，切片較小）" : ""}</span>
                <span className="num">{fmt(l.pct, 1)} %</span>
              </li>
            ))}
          </ul>
          <p className="small mute">合計 100%，分項經四捨五入至小數一位，加總可能為 99.9% 或 100.1%。</p>
          {v.dominant && <p className="small">平方和佔比最大：{v.dominant.label}（{fmt(v.dominant.pct, 1)} %）。此為平方和佔比，非變異成分估計，自由度未校正，殘差層天然偏大。</p>}
        </>
      )}
    </div>
  );
}

function MultiVariCard(props: { rel: RelationsView }) {
  const mv = props.rel.multiVari;
  // 分類色盤只有 7 色（docs/chart-standard.md C5），超過的群組寫「另 N 個未畫出」
  const strata = (mv.strata ?? []).slice(0, 7);
  const [svgRef, W] = useFitWidth(680);
  // 圖例切換（標準 I9）：點圖例隱藏／顯示一條線，縱軸依顯示中的線重算；指到圖例或線時其他線淡化
  const [hidden, setHidden] = useState<string[]>([]);
  const [focus, setFocus] = useState<string | null>(null);
  const shown = strata.filter((st) => !hidden.includes(st.key));
  const toggle = (k: string) => setHidden((h) => (h.includes(k) ? h.filter((x) => x !== k) : [...h, k]));
  const boards = mv.boards ?? [];
  const head = (
    <div className="card-head">
      <h2>多變異圖（各板平均，依元件群組）</h2>
      {!mv.insufficient && <span className="mute small">{mv.subsampled ? `取 ${boards.length} 片，共 ${mv.totalBoards} 片` : `${boards.length} 片板`}</span>}
    </div>
  );
  if (mv.insufficient || !boards.length || !strata.length) {
    return (
      <div className="card">
        {head}
        <p className="mute">{mv.reason || "資料不足"}</p>
      </div>
    );
  }
  const vals: number[] = [];
  for (const s of shown.length ? shown : strata) for (const p of s.pts) if (Number.isFinite(p.mean)) vals.push(p.mean);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) { hi += 1; lo -= 1; }
  { const pd = (hi - lo) * 0.06; lo -= pd; hi += pd; }
  // 線端直接標群組名（C6：橘、青、黃、粉對底色低於 3:1，要有名稱）；右側留出名稱寬度
  const lastPt = (st: (typeof strata)[number]) => [...st.pts].reverse().find((p) => Number.isFinite(p.mean));
  const R = Math.min(140, Math.max(14, ...shown.map((st) => textWidth(st.key) + 18)));
  const H = 240, L = 54 + 16, T = 12, B = 26;
  const bi = new Map(boards.map((b, i) => [b, i]));
  const x = (b: string) => L + ((bi.get(b) ?? 0) * (W - L - R)) / Math.max(1, boards.length - 1);
  const y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const yt = niceTicks(lo, hi, yTickN(H - T - B));
  // 線端名稱：依端點高度排序，相鄰至少隔 14px；被推開時畫一小段引線連回線端
  const ends = strata
    .map((st, i) => { const p = lastPt(st); return p && !hidden.includes(st.key) ? { i, key: st.key, x: x(p.board), y0: y(p.mean), y: y(p.mean) } : null; })
    .filter((e): e is { i: number; key: string; x: number; y0: number; y: number } => !!e)
    .sort((a, b) => a.y0 - b.y0);
  for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 14) ends[k].y = ends[k - 1].y + 14;
  const over = ends.length ? ends[ends.length - 1].y - (H - B) : 0;
  if (over > 0) for (const e of ends) e.y = Math.max(T + 6, e.y - over);

  return (
    <div className="card">
      {head}
      <svg ref={svgRef} className="ctl mv" viewBox={`0 0 ${W} ${H}`} role="img" data-testid="multivari" data-strata={strata.length} data-w={W} aria-label={`多變異圖：${strata.length} 個群組、${boards.length} 片板`}>
        {yt.ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" />
            <text x={L - 6} y={y(t) + 4} textAnchor="end">
              {fmt(t, yt.digits)}
            </text>
          </g>
        ))}
        <text x={13} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 13 ${(T + H - B) / 2})`}>{`各板平均（${props.rel.unit}）`}</text>
        {strata.map((s, i) => {
          if (hidden.includes(s.key)) return null;
          const pts = s.pts.filter((p) => Number.isFinite(p.mean)).map((p) => `${x(p.board).toFixed(1)},${y(p.mean).toFixed(1)}`).join(" ");
          return (
            <g key={s.key} className={focus && focus !== s.key ? "dim" : undefined} data-key={s.key}>
              <polyline className={"mvl s" + i} points={pts} />
              {/* 線只有 2px：疊一條透明的 12px 寬線，滑鼠好指到 */}
              <polyline className="mvhit" points={pts} data-tip={`${s.key}\n${s.pts.filter((p) => Number.isFinite(p.mean)).length} 片板`} onPointerEnter={() => setFocus(s.key)} onPointerLeave={() => setFocus(null)} />
            </g>
          );
        })}
        {ends.map((e) => (
          <g key={"e" + e.key} className={focus && focus !== e.key ? "dim" : undefined}>
            {Math.abs(e.y - e.y0) > 3 && <line x1={e.x + 2} y1={e.y0} x2={e.x + 8} y2={e.y} className="grid" />}
            <text x={e.x + 10} y={e.y + 4} className="elab">{e.key}</text>
          </g>
        ))}
        {xLabels(boards.map((b) => x(b)), boards, 2, W - R, 6).map((l) => (
          <text key={"x" + l.i} x={l.x} y={H - 8} textAnchor="middle">
            {l.t !== l.full && <title>{l.full}</title>}
            {l.t}
          </text>
        ))}
      </svg>
      <p className="legend" data-testid="multivari-legend">
        {strata.map((s, i) => (
          <button
            key={s.key}
            type="button"
            className={"lg lgbtn" + (hidden.includes(s.key) ? " off" : "")}
            aria-pressed={!hidden.includes(s.key)}
            title={hidden.includes(s.key) ? "點一下顯示這條線" : "點一下隱藏這條線"}
            onClick={() => toggle(s.key)}
            onPointerEnter={() => setFocus(s.key)}
            onPointerLeave={() => setFocus(null)}
            onFocus={() => setFocus(s.key)}
            onBlur={() => setFocus(null)}
          >
            <span className={"key s" + i} /> {s.key}
          </button>
        ))}
        {hidden.length > 0 && (
          <button type="button" className="link" onClick={() => setHidden([])}>
            全部顯示
          </button>
        )}
        {(mv.strata ?? []).length > strata.length && <span className="mute">另 {(mv.strata ?? []).length - strata.length} 個群組未畫出</span>}
        {mv.strataBy === "group" && props.rel.groupCount > (mv.strata ?? []).length && <span className="mute">只畫筆數最多的 {(mv.strata ?? []).length} 個元件群組（共 {props.rel.groupCount} 個）</span>}
        <span className="mute">· 單位 {props.rel.unit}</span>
      </p>
    </div>
  );
}

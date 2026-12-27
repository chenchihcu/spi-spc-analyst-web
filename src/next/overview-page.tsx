/* 展示層：第 1 層「總覽」——判定、量測項目表、熱區圖與不良類型 */
import type { ReactNode } from "react";
import type { MetricSummary, Overview } from "../app/overview.mts";
import { cpkBand, heatRows } from "../app/overview.mts";
import { EVIDENCE_LAYER_NAME, evidenceTarget } from "../app/evidence.mts";
import type { EvidenceTarget } from "../app/evidence.mts";
import type { FocusedProblem } from "../core/issues.mjs";
import type { View } from "./engine.mjs";
import { fmtInt, fmt } from "../app/format.mts";

export function OverviewPage(props: { view: View; onGroup: (g: string, metric: string) => void; onMetric: (m: string) => void; onRelate: () => void; onEvidence: (t: EvidenceTarget) => void; onMode: (code: string) => void }) {
  const { result, overview } = props.view;
  const verdict = result.verdict;
  return (
    <section className="page l1" aria-labelledby="h-l1">
      <h1 id="h-l1" className="sr">1 總覽</h1>
      {overview.conclusion.length > 0 && (
        <div className="concl" data-testid="conclusion">
          <p className="headline">{overview.conclusion[0]}</p>
          {overview.conclusion.slice(1).map((t) => (
            <p key={t}>{t}</p>
          ))}
        </div>
      )}
      <p className={overview.conclusion.length ? "mute" : "headline"} data-testid="headline">
        {result.headline}
      </p>
      <div className="tiles">
        <Tile label="綜合判定" tone={!verdict || verdict.level === "na" ? "na" : verdict.level === "ng" ? "bad" : verdict.level === "warn" ? "warn" : "ok"}>
          {verdict && verdict.level !== "na" ? verdict.label : "無法判定"}
          <small>{result.problemCount} 個焦點問題</small>
        </Tile>
        <Tile label="實際不良 PPM">{result.defectPpm == null ? "—" : fmtInt(result.defectPpm)}</Tile>
        <Tile label="最差群組（體積 Cpk）">{overview.worstGroup ?? "—"}</Tile>
        <Tile label="資料來源">
          {overview.boards} 片板
          <small>{overview.pads.toLocaleString("zh-Hant")} 筆焊墊量測</small>
        </Tile>
      </div>

      <MetricTable metrics={overview.metrics} onMetric={props.onMetric} />

      {/* 依使用者要求上下排列，不併排：熱圖欄位多，全寬較好讀 */}
      <div className="vstack" data-testid="l1-heat-pareto">
        <Heatmap overview={overview} onGroup={props.onGroup} />
        <Pareto overview={overview} onMode={props.onMode} />
      </div>

      <div className="card">
        <div className="card-head">
          <h2>焦點問題（{result.problemCount} 個，依嚴重度）</h2>
          <span className="mute small">
            依據 {result.evidenceCount} 項統計證據，點「證據」看清單　
            <button type="button" className="link" onClick={props.onRelate}>
              到 4 關聯分析 ›
            </button>
          </span>
        </div>
        {result.problems.length === 0 && <p className="mute">未偵測到統計上顯著的問題</p>}
        <ul className="problems">
          {result.problems.map((p) => (
            <li key={p.key}>
              <span className={"dot " + p.lv} aria-label={p.lv === "ng" ? "嚴重" : p.lv === "warn" ? "警示" : "資訊"} />
              <b>{p.name}</b>
              <span className="ptitle">{p.title}</span>
              <Evidence problem={p} onEvidence={props.onEvidence} />
            </li>
          ))}
        </ul>
      </div>
      <p className="mute small">點總表的項目名稱，或熱圖的一格（同時換成該群組），會開到「2 單項分析」；點柏拉圖的一列，會開到「3 板與焊墊細節」的板面位置圖，只標出這種失效模式的位置。</p>
    </section>
  );
}

/** 一個焦點問題底下的全部統計證據：編號與「4 關聯分析」、匯出檔相同，每項可開到對應的頁面 */
function Evidence(props: { problem: FocusedProblem; onEvidence: (t: EvidenceTarget) => void }) {
  const p = props.problem;
  return (
    <details className="evid" data-testid="evidence">
      <summary>證據 {p.count} 項</summary>
      <div className="scroll">
        <table aria-label={`${p.name}的統計證據`}>
          <tbody>
            {p.members.map((f) => {
              const t = evidenceTarget(f);
              return (
                <tr key={f.id} data-ev={f.id}>
                  <td className="mute">#{f.no ?? f.id}</td>
                  <td>
                    <span className={"dot " + f.lv} role="img" aria-label={f.lv === "ng" ? "嚴重" : f.lv === "warn" ? "警示" : "資訊"} />
                  </td>
                  <td className="evt">
                    {f.title}
                    {f.facts && f.facts[0] ? <span className="mute small">{f.facts[0]}</span> : null}
                  </td>
                  <td>
                    <button type="button" className="link" onClick={() => props.onEvidence(t)}>
                      看 {EVIDENCE_LAYER_NAME[t.layer]} ›
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function Tile(props: { label: string; tone?: "bad" | "warn" | "ok" | "na"; children: ReactNode }) {
  return (
    <div className={"tile" + (props.tone ? " " + props.tone : "")}>
      <span className="tlabel">{props.label}</span>
      <span className="tval">{props.children}</span>
    </div>
  );
}

export function Spark(props: { values: number[] }) {
  const v = props.values.filter(Number.isFinite);
  if (v.length < 2) return <span className="mute">—</span>;
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = props.values
    .map((y, i) => (Number.isFinite(y) ? `${((i / (props.values.length - 1)) * 160).toFixed(1)},${(22 - ((y - lo) / span) * 20).toFixed(1)}` : ""))
    .filter(Boolean)
    .join(" ");
  return (
    <svg className="spark" viewBox="0 0 160 24" role="img" aria-label={`各板平均 ${fmt(lo)} 到 ${fmt(hi)}`}>
      <polyline points={pts} />
    </svg>
  );
}

export function specText(m: MetricSummary) {
  const s = m.spec;
  if (!s) return "—";
  const lo = typeof s.lsl === "number" ? s.lsl : null, hi = typeof s.usl === "number" ? s.usl : null;
  if (lo != null && hi != null) return lo === -hi ? `±${hi}` : `${lo}–${hi}`;
  if (lo != null) return `≥ ${lo}`;
  if (hi != null) return `≤ ${hi}`;
  return "—";
}

function MetricTable(props: { metrics: MetricSummary[]; onMetric: (m: string) => void }) {
  return (
    <div className="card">
      <div className="card-head">
        <h2>量測項目總表（{props.metrics.length} 項同時看）</h2>
        <span className="mute small">Cpk 取範圍內最差的元件群組</span>
      </div>
      <div className="scroll">
        <table className="mt" aria-label="量測項目總表">
          <thead>
            <tr>
              <th>項目</th>
              <th>規格</th>
              <th className="num">平均</th>
              <th className="num">σ</th>
              <th className="num">Cpk</th>
              <th className="num">超規</th>
              <th>趨勢（各板平均）</th>
            </tr>
          </thead>
          <tbody>
            {props.metrics.map((m) => (
              <tr key={m.key} data-metric={m.key}>
                <th scope="row">
                  <button type="button" className="link" onClick={() => props.onMetric(m.key)}>
                    {m.label}
                  </button>{" "}
                  <span className="mute small">{m.unit}</span>
                </th>
                <td>{specText(m)}</td>
                <td className="num">{fmt(m.mean, 1)}</td>
                <td className="num">{fmt(m.sd, 1)}</td>
                <td className={"num cpk " + cpkBand(m.cpk)}>
                  {fmt(m.cpk)}
                  {m.cpkGroup && <span className="mute small"> {m.cpkGroup}</span>}
                </td>
                <td className="num">{m.outPct == null ? "—" : `${fmt(m.outPct, 1)} %`}</td>
                <td>
                  <Spark values={m.trend} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Heatmap(props: { overview: Overview; onGroup: (g: string, metric: string) => void }) {
  const { overview } = props;
  return (
    <div className="card">
      <div className="card-head">
        <h2>項目 × 元件群組 Cpk</h2>
        {overview.groups.length > 1 && <span className="mute small">群組由左到右：最差項目的 Cpk 由低到高</span>}
      </div>
      <div className="scroll">
        <table className="heat" aria-label="項目乘元件群組 Cpk">
          <thead>
            <tr>
              <th />
              {overview.groups.map((g) => (
                <th key={g} scope="col">
                  {g}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {heatRows(overview).map((row) => {
              return (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  {row.cells.map((c) => (
                    <td key={c.group} className={"cell " + cpkBand(c.cpk)}>
                      <button type="button" onClick={() => props.onGroup(c.group, c.metric)} title={`${row.label} · ${c.group}：Cpk ${fmt(c.cpk)}，n=${c.n}`}>
                        {fmt(c.cpk)}
                      </button>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="legend">
        <span className="sw bad" /> Cpk &lt; 1.0 <span className="sw warn" /> 1.0–1.33 <span className="sw ok" /> ≥ 1.33
      </p>
    </div>
  );
}

function Pareto(props: { overview: Overview; onMode: (code: string) => void }) {
  const bars = props.overview.pareto;
  const max = Math.max(1, ...bars.map((b) => b.count));
  return (
    <div className="card">
      <div className="card-head">
        <h2>失效模式（柏拉圖）</h2>
        <span className="mute small">不良焊墊處數</span>
      </div>
      {bars.length === 0 && <p className="mute">範圍內沒有超出規格的焊墊</p>}
      <ul className="pareto">
        {bars.map((b) => (
          <li key={b.code}>
            <button type="button" className="prow" data-code={b.code} onClick={() => props.onMode(b.code)} aria-label={`${b.label} ${b.count} 處，在板面位置圖上看位置`}>
              <span className="plabel">{b.label}</span>
              <span className="bar" style={{ width: `${(b.count / max) * 100}%` }} />
              <span className="pval">{b.count} 處</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

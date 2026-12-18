/* 展示層（新版面預覽）：外框、分析順序列、追溯資訊列、分析範圍列、產品導覽，以及「載入」與「1 大方向」兩頁。
   畫面只讀資料接口（engine）算好的結果，不自己算統計。2 到 4 層與比較報告在之後的 PR 搬進來。 */
import { useMemo, useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import { EMPTY_TRACE, TRACE_FIELDS, checkTrace, traceLine } from "../app/trace.mts";
import type { TraceInfo } from "../app/trace.mts";
import { cpkBand } from "../app/overview.mts";
import type { MetricSummary, Overview } from "../app/overview.mts";
import { compsOf, computeView, runFacts, runFromCsv, sampleRuns } from "./engine.mjs";
import type { Run, Scope, View } from "./engine.mjs";

type Layer = "load" | "l1" | "l2" | "l3" | "l4" | "report";

const LAYERS: readonly { key: Layer; label: string }[] = [
  { key: "load", label: "載入" },
  { key: "l1", label: "1 大方向" },
  { key: "l2", label: "2 項目" },
  { key: "l3", label: "3 細節" },
  { key: "l4", label: "4 相互關係" },
  { key: "report", label: "比較與報告" },
];

const SAMPLE_TRACE: TraceInfo = { part: "範例料號", rev: "A1", side: "TOP", stencil: "120", workOrder: "W-0001", lot: "L-0001", date: "2026-12-18", time: "14:30", qty: "25" };

const fmt = (v: number, d = 2) => (Number.isFinite(v) ? v.toLocaleString("zh-Hant", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—");
const fmtInt = (v: number) => (Number.isFinite(v) ? Math.round(v).toLocaleString("zh-Hant") : "—");

export function App() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [runId, setRunId] = useState<number | null>(null);
  const [trace, setTrace] = useState<TraceInfo>(EMPTY_TRACE);
  const [started, setStarted] = useState(false);
  const [layer, setLayer] = useState<Layer>("load");
  const [scope, setScope] = useState<Scope>({ group: "ALL", comp: null, from: 1, to: 0 });
  const [loadError, setLoadError] = useState("");

  const run = runs.find((r) => r.id === runId) ?? null;
  const facts = useMemo(() => (run ? runFacts(run) : null), [run]);
  const check = checkTrace(trace, facts ? facts.boards.length : 0);
  const view = useMemo<View | null>(() => (run && started ? computeView(run, scope) : null), [run, started, scope]);

  function loadRuns(list: Run[], sample: boolean) {
    setRuns(list);
    setRunId(list[0] ? list[0].id : null);
    setScope({ group: "ALL", comp: null, from: 1, to: 0 });
    setStarted(false);
    setLoadError("");
    setTrace(sample ? { ...EMPTY_TRACE, stencil: "120" } : EMPTY_TRACE);
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      loadRuns([runFromCsv(file.name.replace(/\.[^.]+$/, ""), await file.text())], false);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }

  function go(l: Layer) {
    if (l !== "load" && !started) return;
    setLayer(l);
  }

  function pickGroup(g: string, l: Layer = layer) {
    setScope((s) => ({ ...s, group: g, comp: null }));
    go(l);
  }

  return (
    <div className="app">
      <header className="top">
        <div className="brand">SPI·SPC 分析台 <span className="preview">新版面預覽</span></div>
        <nav className="order" aria-label="分析順序">
          {LAYERS.map((l) => (
            <button
              key={l.key}
              type="button"
              className={"step" + (layer === l.key ? " on" : "") + (l.key === "report" ? " side" : "")}
              aria-current={layer === l.key ? "page" : undefined}
              disabled={l.key !== "load" && !started}
              onClick={() => go(l.key)}
            >
              {l.label}
            </button>
          ))}
        </nav>
      </header>

      {run && (
        <div className="trace" aria-label="追溯資訊">
          <b>追溯資訊</b>
          {traceLine(trace).map((t, i) => (
            <span key={i}>{t}</span>
          ))}
          <span className="mute">{run.name}</span>
        </div>
      )}

      <div className="body">
        <aside className="side-nav" aria-label="產品導覽">
          <h2>產品導覽</h2>
          {!run && <p className="mute">還沒有資料，先到「載入」。</p>}
          {run && (
            <ul className="tree">
              <li>
                ▾ {trace.part.trim() || "料號未填"}
                <ul>
                  <li>
                    ▾ {trace.side.trim() || "面別未填"}
                    <ul>
                      {runs.map((r) => (
                        <li key={r.id}>
                          <button
                            type="button"
                            className={"node" + (r.id === runId ? " on" : "")}
                            onClick={() => {
                              setRunId(r.id);
                              setScope({ group: "ALL", comp: null, from: 1, to: 0 });
                            }}
                          >
                            {r.id === runId ? "▾ " : "▸ "}
                            {r.name}
                          </button>
                          {r.id === runId && facts && (
                            <ul>
                              {facts.groups.map((g) => (
                                <li key={g}>
                                  <button
                                    type="button"
                                    className={"node leaf" + (scope.group === g ? " on" : "")}
                                    disabled={!started}
                                    onClick={() => pickGroup(g, layer === "load" ? "l1" : layer)}
                                  >
                                    {g}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      ))}
                    </ul>
                  </li>
                </ul>
              </li>
            </ul>
          )}
        </aside>

        <main className="main">
          {layer === "load" && (
            <LoadPage
              run={run}
              facts={facts}
              trace={trace}
              setTrace={setTrace}
              check={check}
              loadError={loadError}
              onSample={() => loadRuns(sampleRuns(), true)}
              onFile={onFile}
              onStart={() => {
                setStarted(true);
                setLayer("l1");
              }}
            />
          )}
          {layer !== "load" && run && view && (
            <>
              <ScopeBar run={run} scope={scope} setScope={setScope} view={view} />
              {layer === "l1" && <OverviewPage view={view} onGroup={(g) => pickGroup(g, "l2")} onRelate={() => go("l4")} />}
              {layer !== "l1" && <LaterPage layer={layer} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function LoadPage(props: {
  run: Run | null;
  facts: ReturnType<typeof runFacts> | null;
  trace: TraceInfo;
  setTrace: (t: TraceInfo) => void;
  check: ReturnType<typeof checkTrace>;
  loadError: string;
  onSample: () => void;
  onFile: (e: ChangeEvent<HTMLInputElement>) => void;
  onStart: () => void;
}) {
  const { run, facts, trace, setTrace, check } = props;
  return (
    <section className="page load" aria-labelledby="h-load">
      <h1 id="h-load">載入資料</h1>
      <p className="flow">① 載入檔案 ── ② 製程資料 ── ③ 開始分析</p>
      <div className="cols">
        <div>
          <h2>① 載入檔案</h2>
          <div className="drop">
            <b>SPI 量測紀錄（CSV）</b>
            <label className="btn">
              選擇檔案
              <input type="file" accept=".csv,.txt,.tsv" onChange={props.onFile} className="sr" aria-label="選擇 SPI 量測 CSV" />
            </label>
            <button type="button" className="btn" onClick={props.onSample}>
              載入範例資料（2 個回合）
            </button>
          </div>
          <div className="drop dim">
            <b>受控座標檔</b>
            <span className="mute">記錄庫與座標檔在下一階段接上；預覽版先用量測檔內的座標。</span>
          </div>
          {props.loadError && <p className="err">{props.loadError}</p>}
          {run && facts && (
            <ul className="readout" aria-label="讀取結果">
              <li>✓ 讀到 {facts.boards.length} 片板、{facts.pads.toLocaleString("zh-Hant")} 筆焊墊量測</li>
              <li>✓ {facts.groups.length} 個元件群組、{facts.comps} 個元件</li>
              <li>{run.sample ? "✓ 規格：內建示範規格" : "△ 規格：預覽版先用示範規格，料號規格在下一階段接上"}</li>
            </ul>
          )}
        </div>
        <div>
          <h2>
            ② 製程資料 <span className="mute small">＊必填</span>
          </h2>
          <div className="form">
            {TRACE_FIELDS.map((f) => (
              <label key={f.key} className={"field" + (f.required && !trace[f.key].trim() ? " need" : "")}>
                <span>
                  {f.label}
                  {f.required ? "＊" : ""}
                </span>
                <input
                  type={f.type}
                  value={trace[f.key]}
                  onChange={(e) => setTrace({ ...trace, [f.key]: e.target.value })}
                  aria-required={f.required}
                />
              </label>
            ))}
          </div>
          {run && run.sample && (
            <button type="button" className="btn ghost" onClick={() => setTrace(SAMPLE_TRACE)}>
              填入範例值
            </button>
          )}
          {check.qtyNote && <p className="note">{check.qtyNote}</p>}
          <p className="complete">
            追溯性完整度：必填 {check.filled}／{check.required} 已填
          </p>
          {check.missing.length > 0 && <p className="mute small">還沒填：{check.missing.join("、")}</p>}
          <button type="button" className="btn primary" disabled={!check.ready} onClick={props.onStart}>
            ③ 開始分析 →
          </button>
          {!check.ready && <p className="mute small">{run ? "必填沒填完時，開始分析的按鈕不能按" : "先載入量測檔"}</p>}
        </div>
      </div>
    </section>
  );
}

function ScopeBar(props: { run: Run; scope: Scope; setScope: (s: Scope) => void; view: View }) {
  const { run, scope, setScope, view } = props;
  const facts = runFacts(run);
  const comps = compsOf(run, scope.group);
  const [from, to] = view.boardRange;
  const parts = [
    scope.group === "ALL" ? "全部元件群組" : scope.group,
    scope.comp ? `元件 ${scope.comp}` : null,
    from === 1 && to === view.boardsTotal ? null : `第 ${from}–${to} 片`,
  ].filter(Boolean);
  const boardOpts = facts.boards.map((b, i) => (
    <option key={b} value={i + 1}>
      第 {i + 1} 片（{b}）
    </option>
  ));
  return (
    <div className="scope" aria-label="分析範圍">
      <label>
        元件群組
        <select value={scope.group} onChange={(e) => setScope({ ...scope, group: e.target.value, comp: null })}>
          <option value="ALL">全部</option>
          {facts.groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      <label>
        元件
        <select value={scope.comp ?? ""} onChange={(e) => setScope({ ...scope, comp: e.target.value || null })}>
          <option value="">全部</option>
          {comps.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        板序
        <select value={from} onChange={(e) => setScope({ ...scope, from: Number(e.target.value), to: Math.max(Number(e.target.value), to) })}>
          {boardOpts}
        </select>
        到
        <select value={to} onChange={(e) => setScope({ ...scope, to: Number(e.target.value), from: Math.min(from, Number(e.target.value)) })}>
          {boardOpts}
        </select>
      </label>
      <span className="now">
        目前範圍：{parts.join(" ∩ ")}　·　{view.overview.boards} 片板、{view.overview.pads.toLocaleString("zh-Hant")} 筆
      </span>
      <span className="mute small">區域框選、每 N 片一組、時間工單、自訂群組：之後的階段加入</span>
    </div>
  );
}

function OverviewPage(props: { view: View; onGroup: (g: string) => void; onRelate: () => void }) {
  const { result, overview } = props.view;
  const verdict = result.verdict;
  return (
    <section className="page l1" aria-labelledby="h-l1">
      <h1 id="h-l1" className="sr">1 大方向</h1>
      <p className="headline" data-testid="headline">
        {result.headline}
      </p>
      <div className="tiles">
        <Tile label="綜合判定" tone={verdict && verdict.level === "ng" ? "bad" : verdict && verdict.level === "warn" ? "warn" : "ok"}>
          {verdict ? verdict.label : "—"}
          <small>{result.problemCount} 個焦點問題</small>
        </Tile>
        <Tile label="實際不良 PPM">{result.defectPpm == null ? "—" : fmtInt(result.defectPpm)}</Tile>
        <Tile label="最差群組（體積 Cpk）">{overview.worstGroup ?? "—"}</Tile>
        <Tile label="資料來源">
          {overview.boards} 片板
          <small>{overview.pads.toLocaleString("zh-Hant")} 筆焊墊量測</small>
        </Tile>
      </div>

      <MetricTable metrics={overview.metrics} />

      <div className="two">
        <Heatmap overview={overview} onGroup={props.onGroup} />
        <Pareto overview={overview} />
      </div>

      <div className="card">
        <div className="card-head">
          <h2>焦點問題（{result.problemCount} 個，依嚴重度）</h2>
          <span className="mute small">依據 {result.evidenceCount} 項統計證據</span>
        </div>
        {result.problems.length === 0 && <p className="mute">未偵測到統計上顯著的問題</p>}
        <ul className="problems">
          {result.problems.map((p) => (
            <li key={p.key}>
              <span className={"dot " + p.lv} aria-label={p.lv === "ng" ? "嚴重" : p.lv === "warn" ? "警示" : "資訊"} />
              <b>{p.name}</b>
              <span className="ptitle">{p.title}</span>
              <span className="mute small">{p.count} 項證據</span>
              <button type="button" className="link" onClick={props.onRelate}>
                找關聯 ›
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className="mute small">熱圖每一格可以點：範圍換成該群組並開到「2 項目」。</p>
    </section>
  );
}

function Tile(props: { label: string; tone?: "bad" | "warn" | "ok"; children: ReactNode }) {
  return (
    <div className={"tile" + (props.tone ? " " + props.tone : "")}>
      <span className="tlabel">{props.label}</span>
      <span className="tval">{props.children}</span>
    </div>
  );
}

function Spark(props: { values: number[] }) {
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

function specText(m: MetricSummary) {
  const s = m.spec;
  if (!s) return "—";
  const lo = typeof s.lsl === "number" ? s.lsl : null, hi = typeof s.usl === "number" ? s.usl : null;
  if (lo != null && hi != null) return lo === -hi ? `±${hi}` : `${lo}–${hi}`;
  if (lo != null) return `≥ ${lo}`;
  if (hi != null) return `≤ ${hi}`;
  return "—";
}

function MetricTable(props: { metrics: MetricSummary[] }) {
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
                  {m.label} <span className="mute small">{m.unit}</span>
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

function Heatmap(props: { overview: Overview; onGroup: (g: string) => void }) {
  const { overview } = props;
  return (
    <div className="card">
      <div className="card-head">
        <h2>項目 × 元件群組 Cpk</h2>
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
            {overview.heat.map((row, i) => {
              const m = overview.metrics[i];
              return (
                <tr key={m ? m.key : i}>
                  <th scope="row">{m ? m.label : ""}</th>
                  {row.map((c) => (
                    <td key={c.group} className={"cell " + cpkBand(c.cpk)}>
                      <button type="button" onClick={() => props.onGroup(c.group)} title={`${m ? m.label : ""} · ${c.group}：Cpk ${fmt(c.cpk)}，n=${c.n}`}>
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

function Pareto(props: { overview: Overview }) {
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
            <span className="plabel">{b.label}</span>
            <span className="bar" style={{ width: `${(b.count / max) * 100}%` }} />
            <span className="pval">{b.count} 處</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const LATER: Record<Exclude<Layer, "load" | "l1">, { title: string; q: string; items: string[]; from: string }> = {
  l2: { title: "2 項目", q: "哪個項目、哪個群組有問題？", items: ["管制圖（判異規則）", "製程能力 Cpk、Ppk", "分佈與常態檢定", "各元件群組比較"], from: "現行的「管制圖」「製程能力」" },
  l3: { title: "3 細節", q: "哪片板、哪個位置？", items: ["板面位置圖", "單片板、單一焊墊 6 項數值", "3D 錫膏模擬", "原始資料表"], from: "現行的「製程跡象」「3D 錫膏模擬」" },
  l4: { title: "4 相互關係", q: "失效模式和哪些因素有關？", items: ["量測項目相關矩陣", "依工單、時間、群組、板面區域分層比較", "變異數分解、雙因子交互作用", "交叉驗證"], from: "現行的「製程跡象」「管制圖 › 多變量」「問題偵測 › 交叉驗證」" },
  report: { title: "比較與報告", q: "改善前後比較、報告與匯出", items: ["回合比較", "AI 診斷（標成推論）", "報告與匯出（帶追溯資訊與分析範圍）"], from: "現行的「比較與行動」「AI 診斷」「分析報告」" },
};

function LaterPage(props: { layer: Layer }) {
  if (props.layer === "load" || props.layer === "l1") return null;
  const L = LATER[props.layer];
  return (
    <section className="page later" aria-labelledby="h-later">
      <h1 id="h-later">{L.title}</h1>
      <p className="lede">{L.q}</p>
      <div className="card">
        <p>
          <b>這一層的畫面在下一個 PR 搬進來。</b>上方的分析範圍已經會帶過來。
        </p>
        <ul>
          {L.items.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <p className="mute small">來自{L.from}</p>
      </div>
    </section>
  );
}

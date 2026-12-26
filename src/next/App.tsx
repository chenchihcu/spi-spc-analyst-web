/* 展示層：外框、分析順序列、追溯資訊列、分析範圍列、產品導覽，以及「載入資料」到「比較與報告」六頁。
   畫面只讀資料接口（engine）算好的結果，不自己算統計。 */
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, KeyboardEvent as RKeyboardEvent, PointerEvent as RPointerEvent, ReactNode } from "react";
import { EMPTY_TRACE, TRACE_FIELDS, checkTrace, stencilOf, traceFromRecord, traceLine, withQty } from "../app/trace.mts";
import type { TraceInfo } from "../app/trace.mts";
import { placeLight } from "../app/place-match.mts";
import { cpkBand } from "../app/overview.mts";
import type { MetricSummary, Overview } from "../app/overview.mts";
import { CHART_KINDS, isChartKind } from "../app/item.mts";
import type { ChartKind, ChartPanel, ItemView, RuleHit } from "../app/item.mts";
import type { DetailView, MapPoint } from "../app/detail.mts";
import type { RelationsView } from "../app/relations.mts";
import { aiSetup, compLabel, compsOf, doeSampleRun, layoutShapes, layoutSummary, prepareIssues, WORKER_MIN_ROWS, legacyFile, legacyRecords, renameRun, withPartSpec, withPreservedCfg, withStencil, runFacts, placeFromRecord, runFromFile, runsFromShare, viewFromShare, sampleRuns } from "./engine.mjs";
import type { LayoutInfo, LayoutShape, LegacyRecord, PlaceRes, ReadOpt } from "./engine.mjs";
import type { Trend } from "../app/compare.mts";
import { METRICS } from "../domain/state.mjs";
import type { AiSel, AoiRow, CapExt, ControlExt, DeepExt, GrrData, NonNormalMode, NonNormalView, DiagCell, FailureMode, IssueExt, ItemPick, Run, Scope, StatsList, View } from "./engine.mjs";
import { DeepCards, StatsCards } from "./deep.tsx";
import { DfmPanel, LabPanel } from "./improve.tsx";
import type { DeepSel } from "./deep.tsx";
import { Bars, Boxes, ChartTip, Legend, LineLimit, LinkCtx, Scatter, inRange, niceTicks, useFitWidth, xLabels, yTickN } from "./charts.tsx";
import type { BoardLink } from "./charts.tsx";
import { textWidth } from "../app/ticks.mts";
import { defaultSpec, fetchBytes, listPlaces, openRecord, openShare, pageMeasurements, specNoteOf } from "./cloud.mts";
import type { CloudRecord, Opened, SavedSpec } from "./cloud.mts";
import { ExportPanel } from "./exports.tsx";
import { Sim3dCard } from "./sim3d.tsx";
import { AiPanel } from "./ai.tsx";
import type { RunSource } from "./exports.tsx";
import { SpecModal, UploadModal } from "./records-manage.tsx";
import { SettingsModal } from "./settings.tsx";
import { StencilModal } from "./stencil.tsx";
import { RecordsModal } from "./records.tsx";
import { ColumnMapModal } from "./column-map.tsx";
import { NonNormalCard } from "./nonnormal-card.tsx";
import { ErrorBoundary, ErrorCard } from "./error-boundary.tsx";
import { CalcCard, CalcNote, useCalc, useCalcs } from "./use-calc.tsx";
import { fmt, fmtInt, fmtP, fmtPEq, fmtPv, errText } from "../app/format.mts";
import { downloadBlob } from "./download.mts";

type Layer = "load" | "l1" | "l2" | "l3" | "l4" | "report";

const LAYERS: readonly { key: Layer; label: string }[] = [
  { key: "load", label: "載入資料" },
  { key: "l1", label: "1 總覽" },
  { key: "l2", label: "2 單項分析" },
  { key: "l3", label: "3 板與焊墊細節" },
  { key: "l4", label: "4 關聯分析" },
  { key: "report", label: "比較與報告" },
];

interface RunMeta {
  trace: TraceInfo;
  locked: (keyof TraceInfo)[];
  notes: string[];
  /** 雲端紀錄開啟的回合：來源紀錄（匯出前核對狀態、逐板統計的工單）與實際套用的座標檔 */
  src?: RunSource | null;
  place?: { part: string; rev: string } | null;
  /** 紀錄存檔時保存的料號規格；有保存才能在「存檔時」與「目前預設」之間切換 */
  saved?: SavedSpec | null;
}
const NO_META: RunMeta = { trace: EMPTY_TRACE, locked: [], notes: [] };
/** 厚度已知的回合：製程資料的鋼板厚度帶入計算用的值 */
const withThk = (r: Run): RunMeta => ({ ...NO_META, trace: { ...EMPTY_TRACE, stencil: String(r.cfg.stencil) } });
/** 本機量測檔要套用的受控座標檔（與現行版匯入時「受控座標檔」相同：只能選雲端已驗證的座標檔） */
interface LocalPlace { rec: CloudRecord; parsed: PlaceRes; side: "TOP" | "BOT" }
type FileOpt = ReadOpt;
/** 讀檔時要使用者回答的問題（engine 丟出的 code） */
type FileNeed = "stencil" | "height_unit" | "decimal_sep" | "date_order" | "aperture" | "columns";
const fileNeed = (e: unknown): FileNeed | null => {
  const c = e && typeof e === "object" ? (e as { code?: string }).code : "";
  return c === "stencil" || c === "height_unit" || c === "decimal_sep" || c === "date_order" || c === "aperture" || c === "columns" ? c : null;
};
/** 振順豐格式缺開孔尺寸的項目（鍵為封裝或位號） */
interface MissingAperture { ref: string; pkg?: string; key: string }
const missingOf = (e: unknown): MissingAperture[] | undefined => {
  const m = e && typeof e === "object" ? (e as { missing?: unknown }).missing : null;
  return Array.isArray(m) ? (m as MissingAperture[]) : undefined;
};
const placeNote = (p: LocalPlace) => `座標檔：${p.rec.part} ${p.rec.rev} ${p.side}（受控座標檔，位置與封裝群組依位號對應）`;
const MAX_RUNS = 6;

const SAMPLE_TRACE: TraceInfo = { part: "範例料號", rev: "A1", side: "TOP", stencil: "120", workOrder: "W-0001", lot: "L-0001", date: "2026-12-18", time: "14:30", qty: "25" };

/** 部署在正式站（有登入後端）時才顯示舊版入口與登出；claude.ai 預覽頁與本機檔案不顯示 */
// 離線版（window.SPI_OFFLINE）即使放在網站上開啟也不連雲端
declare global {
  interface Window {
    /** 離線版單檔：不連雲端 */
    SPI_OFFLINE?: boolean;
  }
}
const ON_SITE = typeof location !== "undefined" && /^https?:$/.test(location.protocol) && !/(^|\.)claude(usercontent)?\.(ai|com)$/.test(location.hostname) && !(typeof window !== "undefined" && window.SPI_OFFLINE);


export function App() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [runId, setRunId] = useState<number | null>(null);
  const [meta, setMeta] = useState<Record<number, RunMeta>>({});
  const [started, setStarted] = useState(false);
  const [layer, setLayer] = useState<Layer>("load");
  const [scope, setScope] = useState<Scope>({ group: "ALL", comp: null, from: 1, to: 0 });
  const [loadError, setLoadError] = useState("");
  const [fileAsk, setFileAsk] = useState<FileAsk | null>(null);
  /** 手動欄位對應：replaceId 是要重新讀取的本機回合；null 表示檔案還沒讀進來 */
  const [colMap, setColMap] = useState<{ name: string; bytes: Uint8Array; opt: FileOpt; place: LocalPlace | null; replaceId: number | null; why: string } | null>(null);
  const [metric, setMetric] = useState("volume");
  const [chart, setChart] = useState<ChartKind>("xbars");
  const [pad, setPad] = useState<string | null>(null);
  const [board, setBoard] = useState<string | null>(null);
  const [spot, setSpot] = useState<string | null>(null);
  // 板面位置圖只看某個失效模式（從 1 總覽的柏拉圖點進來，或在位置圖上選）
  const [mode, setMode] = useState<string | null>(null);

  // 讀檔在背景進行，期間回合可能已增減或改設定；讀完要接在當下的回合上，不是開始讀時的
  const runsNow = useRef(runs);
  runsNow.current = runs;
  const [reading, setReading] = useState("");

  const run = runs.find((r) => r.id === runId) ?? null;
  const cur = (run && meta[run.id]) || NO_META;
  const { locked, notes } = cur;
  const facts = useMemo(() => (run ? runFacts(run) : null), [run]);
  // 數量不由人工填寫：一律取目前回合量測資料的板數
  const trace = withQty(cur.trace, facts ? facts.boards.length : 0);
  const check = checkTrace(trace, facts ? facts.boards.length : 0);
  // 大量資料（範圍內超過 2 萬筆）先把問題偵測送背景執行緒算好（健檢 2-2），算好前顯示計算中、不凍結畫面；
  // 2 萬筆以下或背景失敗時走原本同步計算。key 含回合設定，改規格／鋼板等設定會重新準備。
  const detectKey = run && started ? `${run.id}|${scope.from}-${scope.to}|${JSON.stringify(run.cfg)}|${run.heightUnit || ""}` : "";
  const [detectReady, setDetectReady] = useState("");
  const [detectStage, setDetectStage] = useState("");
  const detectPending = !!run && started && run.rows.length > WORKER_MIN_ROWS && detectReady !== detectKey;
  useEffect(() => {
    if (!run || !started || run.rows.length <= WORKER_MIN_ROWS) return;
    let alive = true;
    setDetectStage("");
    prepareIssues(run, scope, (i, n, t) => { if (alive) setDetectStage(`${i}/${n}：${t}`); })
      .then((via) => { if (alive && via !== "stale") setDetectReady(detectKey); })
      .catch(() => { if (alive) setDetectReady(detectKey); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detectKey]);
  /** 計算失敗後按「重試」時加一 */
  const [calcRetry, setCalcRetry] = useState(0);
  const [dims, setDims] = useState("area,height");
  const [diagSel, setDiagSel] = useState<DiagSel>({ matrixBy: "comp", boxBy: "group", factor: "pressure" });
  const [boxBy, setBoxBy] = useState("board");
  const [win, setWin] = useState(5);
  const [nnMode, setNnMode] = useState<NonNormalMode>("");
  const [deepSel, setDeepSel] = useState<DeepSel>({ bins: 10, alignBoard: null, rel: "specScatter" });
  // 各頁只算自己要用的；超過 2 萬筆時在背景算（use-calc.tsx）
  const on = !!run && started && !detectPending;
  const l2 = on && layer === "l2", l3 = on && layer === "l3", l4 = on && layer === "l4";
  const calc = useCalcs(run ? [run] : [], {
    computeView: on ? [scope] : null,
    computeItem: l2 ? [scope, { metric, chart, pad }] : null,
    computeControlExt: l2 ? [scope, { metric, dims: dims.split(",") }] : null,
    computeCapExt: l2 ? [scope, { metric, boxBy, win }] : null,
    computeNonNormal: l2 && nnMode ? [scope, { metric, mode: nnMode }] : null,
    computeIssueExt: l2 || l3 || l4 ? [scope, { metric, ...diagSel }] : null,
    computeDetail: l3 ? [scope, { metric, board, pad: spot }] : null,
    computeStatsList: l3 ? [scope, { metric }] : null,
    computeDeepExt: l4 ? [scope, { metric, ...deepSel }] : null,
    computeRelations: l4 ? [scope, { metric }] : null,
  }, calcRetry, `${layer}|${JSON.stringify(scope)}`);
  const { computeView: view, computeItem: item, computeControlExt: ext, computeCapExt: capx, computeNonNormal: nonNormal, computeIssueExt: issx, computeDetail: detail, computeStatsList: stats, computeDeepExt: deep, computeRelations: relations } = calc.values;
  const calcErr = calc.err;
  // 直方圖點長條時才算該區間的量測列（同一份分箱）
  const nextBins = useMemo<BinsOf | undefined>(() => (run && l2 ? { run, scope, pick: { metric, chart, pad } } : undefined), [run, l2, scope, metric, chart, pad]);
  // 計算中畫面還是上一次的直方圖，點長條也要用上一次的項目
  const shownBins = useRef(nextBins);
  if (!calc.pending) shownBins.current = nextBins;

  /** 製程資料寫在目前回合；範例的兩個回合是同一批試產，一起更新 */
  function setTrace(t: TraceInfo) {
    if (!run) return;
    setMeta((m) => {
      const out = { ...m };
      for (const r of runs) if (r.id === run.id || (run.sample && r.sample)) out[r.id] = { ...(m[r.id] || NO_META), trace: t };
      return out;
    });
  }

  /** 鋼板厚度只有一個來源（run.cfg.stencil）：製程資料填好後套到回合並重算；不能用的值擋下，不拿舊厚度繼續看結果 */
  function commitStencil() {
    if (!run) return;
    const t = stencilOf(cur.trace);
    if (t == null) {
      setStarted(false);
      return;
    }
    const hit = new Set(runs.filter((r) => (r.id === run.id || (run.sample && r.sample)) && r.cfg.stencil !== t).map((r) => r.id));
    if (!hit.size) return;
    setRuns((old) => old.map((r) => (hit.has(r.id) ? withStencil(r, t) : r)));
    // 舊厚度算出的 AI 結論不留給新厚度
    setAiMap((o) => Object.fromEntries(Object.entries(o).filter(([id]) => !hit.has(Number(id)))));
  }

  /** 從「鋼板設定」改厚度：製程資料跟著改；雲端帶入的厚度改過後就不再是紀錄的值，解除鎖定 */
  function onStencilRun(next: Run) {
    setRuns((old) => old.map((r) => (r.id === next.id ? next : r)));
    if (run && next.layout !== run.layout) {
      // 面積比換了來源：舊開孔算出的 AI 結論不留，資料說明寫明目前用的圖檔
      setAiMap(({ [next.id]: _old, ...rest }) => rest);
      const L = next.layout ? layoutSummary(next.layout) : null;
      setMeta((m) => {
        const c = m[next.id] || NO_META;
        return { ...m, [next.id]: { ...c, notes: [...c.notes.filter((n) => !n.startsWith("板面圖檔：")), ...(L ? [`板面圖檔：${L.text}`] : [])] } };
      });
    }
    if (run && next.cfg.stencil === run.cfg.stencil) return;
    setAiMap(({ [next.id]: _old, ...rest }) => rest);
    setMeta((m) => {
      const c = m[next.id] || NO_META;
      return { ...m, [next.id]: { ...c, trace: { ...c.trace, stencil: String(next.cfg.stencil) }, locked: c.locked.filter((k) => k !== "stencil") } };
    });
  }

  function resetView() {
    setScope({ group: "ALL", comp: null, from: 1, to: 0 });
    setMetric("volume");
    setChart("xbars");
    setPad(null);
    setBoard(null);
    setSpot(null);
    setMode(null);
    setStarted(false);
    setLayer("load");
    setLoadError("");
  }

  /** 範例資料取代目前全部回合；本機檔案與雲端紀錄加成新回合（範例回合先移除），最多 MAX_RUNS 個 */
  function loadRuns(list: Run[], sample: boolean, m?: RunMeta | ((r: Run) => RunMeta)) {
    const keep = sample ? [] : runsNow.current.filter((r) => !r.sample);
    const next = [...keep, ...list].slice(-MAX_RUNS);
    pruneLocalSrc(next);
    setRuns(next);
    setRunId(list[0] ? list[0].id : null);
    setMeta((old) => {
      const out: Record<number, RunMeta> = {};
      for (const r of next) out[r.id] = old[r.id] || (typeof m === "function" ? m(r) : m) || (sample ? withThk(r) : NO_META);
      return out;
    });
    resetView();
  }

  function onOpened(o: Opened) {
    // 顯示計算實際用的厚度；紀錄與料號規格都沒有時留空，由使用者填
    const stencil = o.rec.stencil != null || o.run.cfg.partSpec ? Number(o.run.cfg.stencil) : null;
    const pre = traceFromRecord(o.rec, stencil);
    loadRuns([o.run], false, { trace: pre.trace, locked: pre.locked, notes: o.notes, src: { id: o.rec.id, supplierWo: o.rec.supplierWo, outsourceWo: o.rec.outsourceWo, lot: o.rec.lot, part: o.rec.part, side: o.rec.side, sha256: o.rec.sha256 }, place: o.place, saved: o.saved });
  }

  /** 只換這次分析套用的規格，雲端紀錄不改寫。回傳要給使用者看的說明（有切換時為空字串） */
  async function switchSpec(r: Run, saved: SavedSpec, toSaved: boolean): Promise<string> {
    const pick = toSaved ? saved.pick : await defaultSpec(fetch.bind(globalThis), saved.part);
    if (!pick) return `料號 ${saved.part} 目前沒有預設規格，規格維持不變`;
    if (!toSaved && saved.pick && pick.rec.sha256 === saved.pick.rec.sha256) return `目前預設規格就是存檔時的 v${saved.ver}，判定不變`;
    setRuns((old) => old.map((x) => (x.id === r.id ? withPartSpec(x, pick) : x)));
    // 舊規格算出的 AI 結論不留給新規格
    setAiMap(({ [r.id]: _old, ...rest }) => rest);
    const note = specNoteOf(pick, toSaved ? "" : `；存檔時是 v${saved.ver}`);
    setMeta((m) => {
      const cur = m[r.id] || NO_META;
      return { ...m, [r.id]: { ...cur, notes: cur.notes.map((n) => (n.startsWith("規格：") ? note : n)) } };
    });
    return "";
  }

  function readyRun(r: Run) {
    const t = (meta[r.id] || NO_META).trace;
    return r.cfg.specSrc !== "none" && checkTrace(t, runFacts(r).boards.length).ready;
  }

  const [aoiMap, setAoiMap] = useState<Record<number, AoiRow[] | null>>({});
  const [grr, setGrr] = useState<GrrData | null>(null);
  const [aiMap, setAiMap] = useState<Record<number, string>>({});
  const [showUpload, setShowUpload] = useState(false);
  const [showSpec, setShowSpec] = useState(false);
  const [showStencil, setShowStencil] = useState(false);
  const [showRecords, setShowRecords] = useState<false | "spi" | "place">(false);
  const [localPlace, setLocalPlace] = useState<LocalPlace | null>(null);
  /** 本機檔案開的回合留著原始位元組，換座標檔時可以重新讀取 */
  const localSrc = useRef(new Map<number, { name: string; bytes: Uint8Array; opt: FileOpt }>());
  /** 回合被逐出（超過 MAX_RUNS 或範例取代）時一併釋放原始位元組，不讓快取無上限成長 */
  function pruneLocalSrc(next: Run[]) {
    const ids = new Set(next.map((r) => r.id));
    for (const id of localSrc.current.keys()) if (!ids.has(id)) localSrc.current.delete(id);
  }
  const [showSettings, setShowSettings] = useState(false);
  const [cloudGen, setCloudGen] = useState(0);
  // 目前的 AI 服務商與模型：設定存檔後更新這個狀態，AI 面板跟著重繪（取代以前只為了強制重繪的計數器）
  const [aiSel, setAiSel] = useState(() => aiSetup());

  useEffect(() => {
    if (typeof location === "undefined" || typeof fetch !== "function") return;
    const id = new URLSearchParams(location.search).get("share");
    if (!id) return;
    const u = new URL(location.href);
    u.searchParams.delete("share");
    history.replaceState(null, "", u.pathname + u.search + u.hash);
    if (!/^[A-Za-z0-9_-]{22}$/.test(id)) {
      setLoadError("分享連結格式不正確");
      return;
    }
    openShare(fetch.bind(globalThis), id)
      .then((d) => {
        const list = runsFromShare(d);
        if (!list.length) throw new Error("分享資料沒有量測值");
        loadRuns(list, false, withThk);
        // 還原分享當時選的項目與元件範圍；資料裡已沒有的群組或元件不套用
        const v = viewFromShare(d, list[0]);
        if (v.metric) setMetric(v.metric);
        setScope({ group: v.group, comp: v.comp, from: 1, to: 0 });
        setStarted(true);
        setLayer("l1");
      })
      .catch((e) => setLoadError("無法開啟分享連結：" + (errText(e))));
  }, []);

  /** 加入（或切換到）DOE 範例回合；製程資料沿用目前回合，留在「比較與報告」 */
  function addDoeSample() {
    const ex = runs.find((r) => r.name.startsWith("DOE"));
    if (ex) {
      setRunId(ex.id);
      setScope({ group: "ALL", comp: null, from: 1, to: 0 });
      return;
    }
    const doe = doeSampleRun();
    pruneLocalSrc([...runs, doe].slice(-MAX_RUNS));
    setRuns((old) => [...old, doe].slice(-MAX_RUNS));
    setMeta((m) => ({ ...m, [doe.id]: { ...NO_META, trace: { ...trace, stencil: String(doe.cfg.stencil) } } }));
    setRunId(doe.id);
    setScope({ group: "ALL", comp: null, from: 1, to: 0 });
  }

  function switchRun(id: number) {
    const r = runs.find((x) => x.id === id);
    if (!r) return;
    setRunId(id);
    setScope({ group: "ALL", comp: null, from: 1, to: 0 });
    setBoard(null);
    setSpot(null);
    setMode(null);
    if (!readyRun(r)) {
      setStarted(false);
      setLayer("load");
    }
  }

  function removeRun(id: number) {
    localSrc.current.delete(id);
    const next = runs.filter((r) => r.id !== id);
    setRuns(next);
    if (id === runId) {
      setRunId(next.length ? next[next.length - 1].id : null);
      resetView();
    }
  }

  /** 讀進來時回空字串；要使用者回答或讀取失敗時回原因 */
  async function openFile(name: string, bytes: Uint8Array, opt: FileOpt, place: LocalPlace | null = localPlace, replaceId: number | null = null): Promise<string> {
    setLoadError("");
    setFileAsk(null);
    setReading(name);
    try {
      const raw = await runFromFile(name, bytes, place ? { ...opt, place: place.parsed, side: place.side } : opt);
      const prev = replaceId != null ? runs.find((x) => x.id === replaceId) : undefined;
      const r = prev ? withPreservedCfg(raw, prev, opt.stencil) : raw;
      localSrc.current.set(r.id, { name, bytes, opt });
      // 已知厚度（橫排時回答的、換座標檔前填的）直接帶入製程資料，不必再填一次
      const base = opt.stencil ? withThk(r) : NO_META;
      const extra = place ? { notes: [placeNote(place)], place: { part: place.rec.part, rev: place.rec.rev } } : { notes: [] as string[], place: null };
      if (prev && prev.layout) extra.notes.push("板面圖檔：重新讀檔後要到「鋼板設定」重新套用，目前沒有使用");
      if (replaceId != null && runsNow.current.some((x) => x.id === replaceId)) {
        // 換座標檔：同一個本機檔重新讀取，取代原回合，製程資料保留
        setRuns((old) => old.map((x) => (x.id === replaceId ? r : x)));
        setMeta((m) => {
          const out = { ...m, [r.id]: { ...(m[replaceId] || NO_META), ...extra } };
          delete out[replaceId];
          return out;
        });
        localSrc.current.delete(replaceId);
        setRunId(r.id);
        resetView();
      } else loadRuns([r], false, { ...base, ...extra });
      return "";
    } catch (err) {
      const need = fileNeed(err);
      if (need === "columns") {
        const why = `系統認不得這份檔案的欄名（${errText(err)}），請指定每個欄位對應哪一欄。`;
        if (!opt.columns) setColMap({ name, bytes, opt, place, replaceId, why });
        return why;
      }
      if (need) {
        setColMap(null);
        setFileAsk({ name, bytes, need, opt, msg: err instanceof Error ? err.message : "", place, replaceId, missing: missingOf(err) });
      } else setLoadError(errText(err));
      return errText(err);
    } finally {
      setReading("");
    }
  }

  /** 選定或取消受控座標檔；目前回合是本機檔案開的就用新座標檔重新讀取 */
  function pickLocalPlace(p: LocalPlace | null) {
    setLocalPlace(p);
    const src = run ? localSrc.current.get(run.id) : undefined;
    if (run && src) {
      const base = stencilOf(cur.trace) == null ? src.opt : { ...src.opt, stencil: Number(run.cfg.stencil) };
      // 振順豐換算用原回合的開孔／幾何設定；取代後其餘 cfg 由 withPreservedCfg 保留
      openFile(src.name, src.bytes, { ...base, aperture: run.cfg.aperture as FileOpt["aperture"], geometryPads: run.cfg.geometryPads as FileOpt["geometryPads"] }, p, run.id);
    }
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    e.target.value = "";
    await openFile(file.name, new Uint8Array(await file.arrayBuffer()), {});
  }

  function go(l: Layer) {
    if (l !== "load" && !started) return;
    setLayer(l);
  }

  function pickGroup(g: string, l: Layer = layer) {
    setScope((s) => ({ ...s, group: g, comp: null }));
    go(l);
  }

  function pickMetric(m: string) {
    setMetric(m);
    go("l2");
  }

  // 窄螢幕的頁籤列可左右捲：換頁後把目前頁籤捲到看得見（從頁內連結換頁時也一樣）
  const orderRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const bar = orderRef.current, on = bar && bar.querySelector<HTMLElement>(".step.on");
    if (bar && on) bar.scrollLeft = on.offsetLeft - bar.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  }, [layer]);

  return (
    <div className="app">
      <ChartTip />
      <header className="top">
        <div className="brand">SPI·SPC 分析台</div>
        <nav className="order" aria-label="分析順序" ref={orderRef}>
          {LAYERS.map((l) => (
            <button
              key={l.key}
              type="button"
              className={"step" + (layer === l.key ? " on" : "") + (l.key === "report" ? " side" : "")}
              aria-current={layer === l.key ? "page" : undefined}
              disabled={l.key !== "load" && !started}
              data-ui-smoke={l.key !== "load" && !started ? "skip" : undefined}
              title={l.key !== "load" && !started ? "載入資料並開始分析後可用" : undefined}
              onClick={() => go(l.key)}
            >
              {l.label}
            </button>
          ))}
        </nav>
        {ON_SITE && (
          <nav className="site" aria-label="網站">
            <button type="button" className="btn ghost" onClick={() => setShowRecords("spi")}>
              記錄庫
            </button>
            <button type="button" className="btn ghost" onClick={() => setShowSettings(true)}>
              設定
            </button>
            {/* 登出走同源 POST（GET 只顯示確認頁），避免其他網站用連結把人登出 */}
            <form method="post" action="/__logout" className="logout-form">
              <button type="submit" className="btn ghost">登出</button>
            </form>
          </nav>
        )}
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
                            onClick={() => switchRun(r.id)}
                          >
                            {r.id === runId ? "▾ " : "▸ "}
                            {r.name}
                          </button>
                          {r.id === runId && facts && (
                            <ul className="leaves">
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
          <ErrorBoundary what={LAYERS.find((l) => l.key === layer)?.label || "分析"} resetKey={`${layer}|${runId}|${JSON.stringify(scope)}|${metric}`}>
          {layer === "load" && (
            <LoadPage
              reading={reading}
              run={run}
              facts={facts}
              trace={trace}
              setTrace={setTrace}
              check={check}
              loadError={loadError}
              fileAsk={fileAsk}
              onFileAnswer={(more) => fileAsk && openFile(fileAsk.name, fileAsk.bytes, { ...fileAsk.opt, ...more }, fileAsk.place ?? null, fileAsk.replaceId ?? null)}
              onFileCancel={() => setFileAsk(null)}
              onColumns={run && localSrc.current.has(run.id) ? () => {
                const src = localSrc.current.get(run.id);
                if (src) setColMap({ ...src, opt: stencilOf(cur.trace) == null ? src.opt : { ...src.opt, stencil: Number(run.cfg.stencil) }, place: localPlace, replaceId: run.id, why: "" });
              } : undefined}
              locked={locked}
              notes={notes}
              saved={run ? (meta[run.id] || NO_META).saved || null : null}
              onSwitchSpec={switchSpec}
              runs={runs}
              onPick={switchRun}
              onRemove={removeRun}
              onOpenLegacy={(name, bytes, stencil) => openFile(name, bytes, stencil ? { stencil } : {})}
              onRename={(id, name) => setRuns((old) => old.map((r) => (r.id === id ? renameRun(r, name) : r)))}
              onOpened={onOpened}
              onSample={() => loadRuns(sampleRuns(), true)}
              onFile={onFile}
              onOpenUpload={() => setShowUpload(true)}
              onOpenSpec={() => setShowSpec(true)}
              onOpenStencil={() => setShowStencil(true)}
              localPlace={localPlace}
              onPickPlace={pickLocalPlace}
              onRegisterPlace={() => setShowRecords("place")}
              cloudGen={cloudGen}
              onStencilDone={commitStencil}
              onStart={() => {
                commitStencil();
                setStarted(true);
                setLayer("l1");
              }}
            />
          )}
          {layer !== "load" && run && detectPending && (
            <div className="card" role="status" aria-live="polite">
              <p>正在偵測問題（{run.rows.length.toLocaleString("zh-Hant")} 筆，背景計算）{detectStage ? ` ${detectStage}` : ""}…</p>
            </div>
          )}
          {layer !== "load" && run && calcErr != null && (
            <ErrorCard what={LAYERS.find((l) => l.key === layer)?.label || "分析"} error={calcErr} keep="已載入的資料仍保留，可以重試、換頁或回到「載入資料」。" onRetry={() => setCalcRetry((n) => n + 1)} />
          )}
          {layer !== "load" && run && started && calcErr == null && <ScopeBar run={run} scope={scope} setScope={setScope} view={view} />}
          {layer !== "load" && run && calc.pending && (view ? <CalcNote /> : <CalcCard rows={run.rows.length} />)}
          {layer !== "load" && run && view && (
            <div className={"calc-body" + (calc.pending ? " busy" : "")} aria-busy={calc.pending}>
              {layer === "l1" && (
                <OverviewPage
                  view={view}
                  onGroup={(g, m) => {
                    setMetric(m);
                    pickGroup(g, "l2");
                  }}
                  onMetric={pickMetric}
                  onRelate={() => go("l4")}
                  onMode={(code) => {
                    setMode(code);
                    go("l3");
                  }}
                />
              )}
              {layer === "l2" && item && (
                <ItemPage
                  item={item}
                  ext={ext}
                  issx={issx}
                  capx={capx}
                  nonNormal={nonNormal}
                  nnMode={nnMode}
                  setNnMode={setNnMode}
                  boxBy={boxBy}
                  setBoxBy={setBoxBy}
                  win={win}
                  setWin={setWin}
                  dims={dims}
                  setDims={setDims}
                  metrics={view.overview.metrics}
                  setMetric={setMetric}
                  setChart={setChart}
                  setPad={setPad}
                  onGroup={(g) => setScope({ ...scope, group: g, comp: null })}
                  onBoard={(b) => {
                    setBoard(b);
                    go("l3");
                  }}
                  onPad={(k) => {
                    setSpot(k);
                    go("l3");
                  }}
                  bins={shownBins.current}
                  onBoardPad={(b, p) => {
                    setBoard(b);
                    setSpot(p);
                    go("l3");
                  }}
                />
              )}
              {layer === "l3" && detail && (
                <DetailPage layout={run.layout} run={run} scope={scope} detail={detail} metrics={view.overview.metrics} setMetric={setMetric} setBoard={setBoard} setSpot={setSpot} mode={mode} setMode={setMode} issx={issx} diagSel={diagSel} setDiagSel={setDiagSel} stats={stats} />
              )}
              {layer === "l4" && relations && <RelationsPage big={run.rows.length > WORKER_MIN_ROWS} rel={relations} metrics={view.overview.metrics} setMetric={setMetric} issx={issx} deep={deep} deepSel={deepSel} setDeepSel={setDeepSel} onPad={(b, p) => { setBoard(b); setSpot(p); go("l3"); }} />}
              {layer === "report" && (
                <ReportPage run={run} runs={runs} trace={trace} notes={notes} scope={scope} view={view} metric={metric} setMetric={setMetric} out={{ src: (meta[run.id] || NO_META).src || null, srcOf: (id) => (meta[id] || NO_META).src || null, place: (meta[run.id] || NO_META).place || null, ready: readyRun(run), canShare: ON_SITE, ai: aiMap[run.id] || "", setAi: (t) => setAiMap((o) => ({ ...o, [run.id]: t })), aiSel, onOpenSettings: () => setShowSettings(true) }} lab={{ aoi: aoiMap[run.id] || null, setAoi: (a) => setAoiMap((o) => ({ ...o, [run.id]: a })), grr, setGrr, onDoeSample: addDoeSample }} />
              )}
            </div>
          )}
          </ErrorBoundary>
        </main>
      </div>
      {showUpload && (
        <ErrorBoundary what="上傳量測紀錄" onClose={() => setShowUpload(false)}>
          <UploadModal
            onClose={() => setShowUpload(false)}
            onUploaded={() => {
              setShowUpload(false);
              setCloudGen((g) => g + 1);
            }}
          />
        </ErrorBoundary>
      )}
      {showSpec && (
        <ErrorBoundary what="料號規格" onClose={() => setShowSpec(false)}>
          <SpecModal
            initialPart={trace.part || ""}
            groupNames={run ? [...new Set(run.rows.map((r) => String(r.group)))] : []}
            onClose={() => setShowSpec(false)}
            onSaved={() => setCloudGen((g) => g + 1)}
          />
        </ErrorBoundary>
      )}
      {showRecords && (
        <ErrorBoundary what="記錄庫" onClose={() => setShowRecords(false)}>
          <RecordsModal initialTab={showRecords} onClose={() => setShowRecords(false)} onChanged={() => setCloudGen((g) => g + 1)} />
        </ErrorBoundary>
      )}
      {showStencil && run && (
        <ErrorBoundary what="鋼板設定" onClose={() => setShowStencil(false)}>
          <StencilModal
            run={run}
            board={{ part: trace.part, rev: trace.rev, side: trace.side }}
            onChange={onStencilRun}
            onClose={() => setShowStencil(false)}
          />
        </ErrorBoundary>
      )}
      {colMap && (
        <ErrorBoundary what="欄位對應" onClose={() => setColMap(null)}>
          <ColumnMapModal
            name={colMap.name}
            bytes={colMap.bytes}
            current={colMap.opt.columns}
            why={colMap.why}
            onApply={async (columns) => {
              const e = await openFile(colMap.name, colMap.bytes, { ...colMap.opt, columns }, colMap.place, colMap.replaceId);
              if (!e) setColMap(null);
              return e;
            }}
            onClose={() => setColMap(null)}
          />
        </ErrorBoundary>
      )}
      {showSettings && (
        <ErrorBoundary what="設定" onClose={() => setShowSettings(false)}>
          <SettingsModal
            wipe={Number(run?.cfg.wipe) || 5}
            onWipeChange={(w) => {
              if (run) setRuns((old) => old.map((r) => (r.id === run.id ? { ...r, cfg: { ...r.cfg, wipe: w } } : r)));
            }}
            onClose={() => setShowSettings(false)}
            onSaved={() => setAiSel(aiSetup())}
          />
        </ErrorBoundary>
      )}
    </div>
  );
}

const LEGACY_KIND: Record<string, string> = { spi: "量測", place: "座標檔", spec: "料號規格", layout: "板面圖檔" };

/** 這台瀏覽器的舊資料（只讀）：v10.3.0 前存在瀏覽器裡的紀錄，可下載原始檔，量測檔也可直接開啟分析；沒有舊資料時不顯示 */
function LegacyPanel(props: { onOpen: (name: string, bytes: Uint8Array, stencil: number | null) => void }) {
  const [recs, setRecs] = useState<LegacyRecord[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    legacyRecords().then((l) => live && setRecs(l));
    return () => {
      live = false;
    };
  }, []);
  if (!recs.length) return null;
  async function get(r: LegacyRecord, open: boolean) {
    setErr("");
    try {
      const bytes = await legacyFile(r);
      if (open) {
        props.onOpen(r.name, bytes, r.stencil);
        return;
      }
      downloadBlob(r.name || r.id, new Blob([bytes as BlobPart]));
    } catch (e) {
      setErr(`${r.name}：${errText(e)}`);
    }
  }
  return (
    <details className="drop dim" data-testid="legacy">
      <summary>
        <b>這台瀏覽器的舊資料 {recs.length} 筆</b> <span className="mute small">（唯讀；可下載原始檔或開啟量測檔分析）</span>
      </summary>
      <ul className="recs">
        {recs.map((r) => (
          <li key={r.id}>
            <div className="rec-main">
              <b>{[r.part, r.rev, r.side].filter(Boolean).join(" ") || r.name}</b> <span className="pill">{LEGACY_KIND[r.kind] || r.kind}</span>
              <div className="mute small">{[r.lot && `批號 ${r.lot}`, r.name, r.created ? new Date(r.created).toLocaleDateString("zh-Hant") : ""].filter(Boolean).join(" · ")}</div>
            </div>
            <button type="button" className="btn" onClick={() => get(r, false)}>
              下載原始檔
            </button>
            {r.kind === "spi" && (
              <button type="button" className="btn" onClick={() => get(r, true)}>
                開啟分析
              </button>
            )}
          </li>
        ))}
      </ul>
      {err && <p className="err">{err}</p>}
    </details>
  );
}

/** 回合清單一列：名稱（點選切換）、板數與筆數、鋼板厚度、改名、移除；改名規則與現行版「回合管理」相同（safeId） */
/** 座標檔 × 量測紀錄自動比對的燈號：對得上綠燈、對不上紅燈，加一行簡短說明；沒套用座標檔則不顯示 */
function PlaceLamp(props: { run: Run }) {
  const l = placeLight(props.run.placeCheck);
  if (!l) return null;
  return (
    <span className={"lamp " + (l.ok ? "ok" : "ng")} role="status" data-testid="place-lamp" title={l.detail || undefined}>
      <i aria-hidden="true" />
      <span className="sr">{l.ok ? "綠燈：" : "紅燈："}</span>
      {l.text}
    </span>
  );
}

function RunItem(props: { run: Run; current: boolean; onPick: () => void; onRemove: () => void; onRename: (name: string) => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  const f = runFacts(props.run);
  const done = () => {
    if (edit !== null && edit.trim() && edit !== props.run.name) props.onRename(edit);
    setEdit(null);
  };
  return (
    <li className={props.current ? "on" : ""}>
      {edit === null ? (
        <button type="button" className="link" onClick={props.onPick} aria-current={props.current ? "true" : undefined}>
          {props.run.name}
        </button>
      ) : (
        <input
          type="text"
          value={edit}
          autoFocus
          aria-label={"回合名稱：" + props.run.name}
          onChange={(e) => setEdit(e.target.value)}
          onBlur={done}
          onKeyDown={(e) => {
            if (e.key === "Enter") done();
            if (e.key === "Escape") setEdit(null);
          }}
        />
      )}
      {props.run.cfg.specSrc === "none" && <span className="pill ng">沒有規格</span>}
      <PlaceLamp run={props.run} />
      <span className="mute small">
        {f.boards.length} 片板 · {f.pads.toLocaleString("zh-Hant")} 筆 · 鋼板 {String(props.run.cfg.stencil)} µm
      </span>
      {edit === null && (
        <button type="button" className="btn ghost" onClick={() => setEdit(props.run.name)} aria-label={"改名 " + props.run.name}>
          改名
        </button>
      )}
      <button type="button" className="btn ghost" onClick={props.onRemove} aria-label={"移除 " + props.run.name}>
        移除
      </button>
    </li>
  );
}

interface FileAsk {
  name: string;
  bytes: Uint8Array;
  need: FileNeed;
  opt: FileOpt;
  /** decimal_sep、date_order：讀檔的說明（哪一欄、哪個值） */
  msg?: string;
  /** 補填後重試要沿用的座標檔與被取代的回合（換座標檔途中被問時不遺失） */
  place?: LocalPlace | null;
  replaceId?: number | null;
  /** aperture：缺開孔尺寸的項目 */
  missing?: MissingAperture[];
}

/** 本機量測檔缺資料時請使用者補填：加工廠橫排要鋼板厚度、高度欄沒標單位要選 µm／mm */
function FileAskBox(props: { ask: FileAsk; onAnswer: (more: FileOpt) => void; onCancel: () => void }) {
  const [thk, setThk] = useState("");
  const [aps, setAps] = useState<Record<string, { L: string; W: string }>>({});
  const n = Number(thk);
  const ok = thk.trim() !== "" && Number.isFinite(n) && n >= 30 && n <= 300;
  if (props.ask.need === "decimal_sep")
    return (
      <div className="ask" role="group" aria-label="數值的逗號" data-testid="file-ask">
        <p>
          {props.ask.name}：{props.ask.msg || "數值裡的逗號可能是小數點也可能是千分位"}
        </p>
        <button type="button" className="btn" onClick={() => props.onAnswer({ decimalSep: "comma" })}>
          逗號是小數點
        </button>
        <button type="button" className="btn" onClick={() => props.onAnswer({ decimalSep: "dot" })}>
          逗號是千分位
        </button>
        <button type="button" className="btn ghost" onClick={props.onCancel}>
          取消
        </button>
      </div>
    );
  if (props.ask.need === "date_order")
    return (
      <div className="ask" role="group" aria-label="日期順序" data-testid="file-ask">
        <p>
          {props.ask.name}：{props.ask.msg}
        </p>
        <button type="button" className="btn" onClick={() => props.onAnswer({ dateOrder: "DMY" })}>
          日／月／年
        </button>
        <button type="button" className="btn" onClick={() => props.onAnswer({ dateOrder: "MDY" })}>
          月／日／年
        </button>
        <button type="button" className="btn ghost" onClick={props.onCancel}>
          取消
        </button>
      </div>
    );
  if (props.ask.need === "height_unit")
    return (
      <div className="ask" role="group" aria-label="高度單位" data-testid="file-ask">
        <p>{props.ask.name} 的高度欄沒有標單位，請選：</p>
        <button type="button" className="btn" onClick={() => props.onAnswer({ heightUnit: "um" })}>
          µm
        </button>
        <button type="button" className="btn" onClick={() => props.onAnswer({ heightUnit: "mm" })}>
          mm
        </button>
        <button type="button" className="btn ghost" onClick={props.onCancel}>
          取消
        </button>
      </div>
    );
  if (props.ask.need === "aperture") {
    const list = props.ask.missing && props.ask.missing.length ? props.ask.missing : [];
    const val = (k: string, f: "L" | "W") => Number((aps[k] || { L: "", W: "" })[f]);
    const allOk = list.length > 0 && list.every((m) => val(m.key, "L") > 0 && val(m.key, "L") <= 50 && val(m.key, "W") > 0 && val(m.key, "W") <= 50);
    return (
      <form
        className="ask"
        aria-label="開孔尺寸"
        data-testid="file-ask"
        onSubmit={(e) => {
          e.preventDefault();
          if (allOk) props.onAnswer({ apertures: Object.fromEntries(list.map((m) => [m.key, { L: val(m.key, "L"), W: val(m.key, "W") }])) });
        }}
      >
        <p>{props.ask.name} 是振順豐格式，換算體積／面積 % 要開孔尺寸，請提供：</p>
        {list.map((m) => (
          <span key={m.key}>
            <label className="field">
              <span>{m.pkg ? `${m.pkg}（${m.ref}）` : m.ref} 開孔長（mm）</span>
              <input type="number" inputMode="decimal" min={0} step="any" value={(aps[m.key] || { L: "", W: "" }).L} onChange={(e) => setAps((s) => ({ ...s, [m.key]: { ...(s[m.key] || { L: "", W: "" }), L: e.target.value } }))} />
            </label>
            <label className="field">
              <span>{m.pkg ? `${m.pkg}（${m.ref}）` : m.ref} 開孔寬（mm）</span>
              <input type="number" inputMode="decimal" min={0} step="any" value={(aps[m.key] || { L: "", W: "" }).W} onChange={(e) => setAps((s) => ({ ...s, [m.key]: { ...(s[m.key] || { L: "", W: "" }), W: e.target.value } }))} />
            </label>
          </span>
        ))}
        <button type="submit" className="btn" disabled={!allOk}>
          換算並載入
        </button>
        <button type="button" className="btn ghost" onClick={props.onCancel}>
          取消
        </button>
      </form>
    );
  }
  return (
    <form
      className="ask"
      aria-label="鋼板厚度"
      data-testid="file-ask"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) props.onAnswer({ stencil: n });
      }}
    >
      <p>{props.ask.name} 是加工廠橫排格式，換算要鋼板厚度：</p>
      <label className="field">
        <span>鋼板厚度（µm，30–300）</span>
        <input type="number" inputMode="decimal" min={30} max={300} value={thk} onChange={(e) => setThk(e.target.value)} />
      </label>
      <button type="submit" className="btn" disabled={!ok}>
        換算並載入
      </button>
      <button type="button" className="btn ghost" onClick={props.onCancel}>
        取消
      </button>
    </form>
  );
}

function LoadPage(props: {
  run: Run | null;
  facts: ReturnType<typeof runFacts> | null;
  trace: TraceInfo;
  setTrace: (t: TraceInfo) => void;
  check: ReturnType<typeof checkTrace>;
  loadError: string;
  /** 正在讀取的本機檔名 */
  reading: string;
  fileAsk: FileAsk | null;
  onFileAnswer: (more: FileOpt) => void;
  onFileCancel: () => void;
  /** 本機檔案開的回合才有：指定檔案裡哪一欄是什麼 */
  onColumns?: () => void;
  locked: (keyof TraceInfo)[];
  notes: string[];
  saved: SavedSpec | null;
  onSwitchSpec: SwitchSpec;
  runs: Run[];
  onPick: (id: number) => void;
  onRemove: (id: number) => void;
  onRename: (id: number, name: string) => void;
  onOpenLegacy: (name: string, bytes: Uint8Array, stencil: number | null) => void;
  onOpened: (o: Opened) => void;
  onSample: () => void;
  onFile: (e: ChangeEvent<HTMLInputElement>) => void;
  onOpenUpload?: () => void;
  onOpenSpec?: () => void;
  onOpenStencil?: () => void;
  localPlace: LocalPlace | null;
  onPickPlace: (p: LocalPlace | null) => void;
  onRegisterPlace: () => void;
  cloudGen?: number;
  /** 鋼板厚度欄填完（離開欄位）：套到計算 */
  onStencilDone: () => void;
  onStart: () => void;
}) {
  const { run, facts, trace, setTrace, check } = props;
  const noSpec = !!run && run.cfg.specSrc === "none";
  return (
    <section className="page load" aria-labelledby="h-load">
      <h1 id="h-load">載入資料</h1>
      <p className="flow">① 載入檔案 ── ② 製程資料 ── ③ 開始分析</p>
      <div className="cols">
        <div>
          <h2>① 載入檔案</h2>
          <div className="drop">
            <b>SPI 量測紀錄（CSV、Excel）</b>
            <label className="btn">
              選擇檔案
              <input type="file" accept=".csv,.txt,.tsv,.xlsx" onChange={props.onFile} className="sr" aria-label="選擇 SPI 量測檔" />
            </label>
            <button type="button" className="btn" onClick={props.onSample}>
              載入範例資料（2 個回合）
            </button>
          </div>
          {ON_SITE && <LocalPlacePanel value={props.localPlace} onPick={props.onPickPlace} onRegister={props.onRegisterPlace} cloudGen={props.cloudGen} />}
          {ON_SITE ? (
            <CloudPanel onOpened={props.onOpened} onOpenUpload={props.onOpenUpload} onOpenSpec={props.onOpenSpec} cloudGen={props.cloudGen} />
          ) : (
            <div className="drop dim">
              <b>雲端紀錄與受控座標檔</b>
              <span className="mute">登入正式站後才能從雲端開啟；預覽頁先用量測檔內的座標。</span>
            </div>
          )}
          <LegacyPanel onOpen={props.onOpenLegacy} />
          {props.fileAsk && <FileAskBox ask={props.fileAsk} onAnswer={props.onFileAnswer} onCancel={props.onFileCancel} />}
          {props.reading && <p className="mute" role="status" aria-live="polite">讀取中：{props.reading}…</p>}
          {props.loadError && <p className="err">{props.loadError}</p>}
          {props.runs.length > 0 && (
            <div className="runs" data-testid="runs">
              <b>已載入 {props.runs.length} 個回合</b>
              <span className="mute small">最多 {MAX_RUNS} 個；「比較與報告」可以挑兩個比較</span>
              <ul>
                {props.runs.map((r) => (
                  <RunItem key={r.id} run={r} current={r.id === props.run?.id} onPick={() => props.onPick(r.id)} onRemove={() => props.onRemove(r.id)} onRename={(n) => props.onRename(r.id, n)} />
                ))}
              </ul>
            </div>
          )}
          {run && facts && (
            <ul className="readout" aria-label="讀取結果">
              <li>✓ 讀到 {facts.boards.length} 片板、{facts.pads.toLocaleString("zh-Hant")} 筆焊墊量測</li>
              <li>✓ {facts.groups.length} 個元件群組、{facts.comps} 個元件</li>
              {props.notes.length > 0 ? (
                props.notes.map((n) => <li key={n}>{(/無法|沒有|不套用|要等/.test(n) ? "△ " : "✓ ") + n}</li>)
              ) : (
                <li>{run.sample ? "✓ 規格：內建示範規格" : "△ 規格：本機檔案先用示範規格；要用料號規格請從雲端紀錄開啟"}</li>
              )}
              {(run.readNotes || []).map((n) => <li key={n}>△ {n}</li>)}
            </ul>
          )}
          {run && props.saved && <SpecSwitch key={run.id} run={run} saved={props.saved} onSwitch={props.onSwitchSpec} />}
          {run && props.onOpenStencil && (
            <div className="charts">
              {props.onColumns && (
                <button type="button" className="btn" onClick={props.onColumns} data-testid="open-columns">
                  欄位對應
                </button>
              )}
              <button type="button" className="btn" onClick={props.onOpenStencil} data-testid="open-stencil">
                鋼板設定（{String(run.cfg.stencil)} µm）
              </button>
            </div>
          )}
        </div>
        <div>
          <h2>
            ② 製程資料 <span className="mute small">＊必填</span>
          </h2>
          <div className="form">
            {TRACE_FIELDS.map((f) => (
              <label key={f.key} className={"field" + (run && f.required && !trace[f.key].trim() ? " need" : "") + (!run || props.locked.includes(f.key) || f.auto ? " lock" : "")}>
                <span>
                  {f.label}
                  {f.required ? "＊" : ""}
                </span>
                <input
                  type={f.type}
                  value={trace[f.key]}
                  onChange={f.auto ? undefined : (e) => setTrace({ ...trace, [f.key]: e.target.value })}
                  onBlur={f.key === "stencil" ? props.onStencilDone : undefined}
                  aria-required={f.required}
                  disabled={!run}
                  readOnly={f.auto || props.locked.includes(f.key)}
                  placeholder={f.auto ? "載入量測資料後自動算出" : undefined}
                  title={f.auto ? "依量測資料的板數自動算出，不能手動填寫" : undefined}
                />
              </label>
            ))}
          </div>
          {run && run.sample && (
            <button type="button" className="btn ghost" onClick={() => setTrace({ ...SAMPLE_TRACE, stencil: String(run.cfg.stencil) })}>
              填入範例值
            </button>
          )}
          {props.locked.length > 0 && <p className="mute small">灰色欄位由雲端紀錄帶入，不能改</p>}
          {check.qtyNote && <p className="note">{check.qtyNote}</p>}
          <p className="complete">
            追溯性完整度：必填 {check.filled}／{check.required} 已填
          </p>
          {check.invalid.map((x) => <p key={x} className="err" role="alert">{x}</p>)}
          {check.missing.length > 0 && <p className="mute small">還沒填：{check.missing.join("、")}</p>}
          <button type="button" className="btn primary" disabled={!check.ready || noSpec} onClick={props.onStart}>
            ③ 開始分析 →
          </button>
          {noSpec ? (
            <div className="err" data-testid="no-spec">
              <p>這個料號還沒有預設規格，不能分析；請先定義料號預設規格後再重新開啟雲端紀錄。</p>
              {ON_SITE && props.onOpenSpec && (
                <button type="button" className="btn" onClick={props.onOpenSpec}>
                  定義料號規格
                </button>
              )}
            </div>
          ) : (
            !check.ready && <p className="mute small">{run ? "必填沒填完時，開始分析的按鈕不能按" : "先載入量測檔"}</p>
          )}
        </div>
      </div>
    </section>
  );
}

const LIFE: Record<string, { text: string; tone: "ok" | "warn" | "ng" }> = {
  active: { text: "受控", tone: "ok" },
  legacy: { text: "舊資料", tone: "warn" },
  superseded: { text: "修正前版本", tone: "warn" },
  pending_review: { text: "待判定", tone: "ng" },
};
const fmtWhen = (t: number) => (t ? new Date(t).toLocaleString("zh-TW", { hour12: false }) : "—");

/**
 * 本機量測檔用的受控座標檔：依料號、版次、面別列出雲端已驗證的座標檔（與現行版匯入的「受控座標檔」同一份清單），
 * 取回時核對指紋並解析。座標檔只能由管理者在「記錄庫 → 座標檔」登錄。
 */
function LocalPlacePanel(props: { value: LocalPlace | null; onPick: (p: LocalPlace | null) => void; onRegister: () => void; cloudGen?: number }) {
  const [part, setPart] = useState("");
  const [rev, setRev] = useState("");
  const [side, setSide] = useState<"TOP" | "BOT">("TOP");
  const [list, setList] = useState<CloudRecord[] | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    const f = typeof fetch === "function" ? fetch.bind(globalThis) : null;
    if (!f || !part.trim()) { setList(null); return; }
    let live = true;
    const t = setTimeout(() => {
      listPlaces(f, part, side, rev)
        .then((l) => live && (setList(l), setErr("")))
        .catch((e) => live && (setList([]), setErr(errText(e))));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [part, rev, side, props.cloudGen]);

  async function use(rec: CloudRecord) {
    setBusy(rec.id);
    setErr("");
    try {
      const parsed = await placeFromRecord(rec, await fetchBytes(fetch.bind(globalThis), rec, "座標檔"));
      props.onPick({ rec, parsed, side: rec.side === "BOT" ? "BOT" : rec.side === "TOP" ? "TOP" : side });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy("");
    }
  }

  const v = props.value;
  return (
    <div className="drop" data-testid="local-place">
      <b>受控座標檔（本機量測檔用）</b>
      <span className="mute small">選了之後，本機量測檔依位號套用實際位置與封裝群組；目前已載入的本機回合會用它重新讀取。雲端紀錄沿用上傳時連結的座標檔。</span>
      {v ? (
        <p className="note" role="status">
          使用中：{v.rec.part} {v.rec.rev} {v.side}（{v.rec.name}）{" "}
          <button type="button" className="btn ghost" onClick={() => props.onPick(null)}>不用座標檔</button>
        </p>
      ) : null}
      <div className="cloud-bar">
        <input aria-label="座標檔料號" placeholder="產品料號" value={part} onChange={(e) => setPart(e.target.value)} />
        <input aria-label="座標檔版次" placeholder="版次（選填）" value={rev} onChange={(e) => setRev(e.target.value)} />
        <select aria-label="座標檔面別" value={side} onChange={(e) => setSide(e.target.value === "BOT" ? "BOT" : "TOP")}>
          <option value="TOP">TOP</option>
          <option value="BOT">BOT</option>
        </select>
      </div>
      {list && list.length > 0 && (
        <ul className="recs" aria-label="符合的座標檔">
          {list.map((p) => (
            <li key={p.id}>
              <div className="rec-main">
                <b>{p.part} {p.rev} {p.side === "BOTH" ? "TOP＋BOT" : p.side}</b>
                {p.isDefault && <span className="pill ok">預設</span>}
                <span className="mute small"> · {p.name}</span>
              </div>
              {(() => {
                // 雙面座標檔選了 TOP 後切到 BOT，同一份檔案還能再選一次換面別，不能擋
                const inUse = Boolean(v && v.rec.id === p.id && (p.side !== "BOTH" || v.side === side));
                return (
                  <button type="button" className="btn" disabled={!!busy || inUse} onClick={() => use(p)}>
                    {busy === p.id ? "取回中…" : inUse ? "使用中" : "使用"}
                  </button>
                );
              })()}
            </li>
          ))}
        </ul>
      )}
      {list && list.length === 0 && !err && <p className="mute small">沒有符合 {part.trim()} {side} 的有效座標檔。</p>}
      {err && <p className="err">{err}</p>}
      <span className="mute small">
        還沒有座標檔？管理者可在「記錄庫 → 座標檔」登錄。{" "}
        <button type="button" className="btn ghost" onClick={props.onRegister}>登錄座標檔</button>
      </span>
    </div>
  );
}

type SwitchSpec = (r: Run, saved: SavedSpec, toSaved: boolean) => Promise<string>;
/** 有保存存檔時規格的紀錄：這次分析改看目前預設規格，或改回存檔時的規格 */
function SpecSwitch(props: { run: Run; saved: SavedSpec; onSwitch: SwitchSpec }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const onToday = (props.run.cfg.partSpec as { basis?: string } | null | undefined)?.basis === "today";
  if (onToday && !props.saved.pick) return null;
  // 清單外高 #13：存檔規格驗證失敗（pick=null）時不提供一鍵改用目前預設——切過去就回不來，
  // 容易誤以為判定界限沒變。只明示狀態，要用目前預設請重新開啟紀錄並確認。
  if (!onToday && !props.saved.pick) {
    return (
      <div className="charts">
        <span className="mute small" role="status">存檔時保存的規格 v{props.saved.ver} 無法驗證，未套用任何規格；判定與能力指標要等規格定義。</span>
      </div>
    );
  }
  async function go() {
    setBusy(true);
    setMsg("");
    try {
      setMsg(await props.onSwitch(props.run, props.saved, onToday));
    } catch (e) {
      setMsg("無法取回目前預設規格：" + errText(e) + "；規格維持不變");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="charts">
      <button type="button" className="btn" onClick={go} disabled={busy} data-testid="spec-switch">
        {onToday ? `改回存檔時的規格 v${props.saved.ver}` : "改用目前預設規格"}
      </button>
      {msg && <span className="mute small" role="status">{msg}</span>}
    </div>
  );
}

/** 雲端量測紀錄：清單、搜尋、開啟。開啟時核對原始檔指紋，套用當時的座標檔與存檔時保存的料號規格。 */
function CloudPanel(props: { onOpened: (o: Opened) => void; onOpenUpload?: () => void; onOpenSpec?: () => void; cloudGen?: number }) {
  const [recs, setRecs] = useState<CloudRecord[] | null>(null);
  const [next, setNext] = useState("");
  const [total, setTotal] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  const [gen, setGen] = useState(0);
  /** 開啟時要使用者回答的問題；已回答的留在 opt，連續問兩題時不會忘記前一題 */
  const [ask, setAsk] = useState<{ rec: CloudRecord; opt: FileOpt; need: FileNeed; msg?: string; missing?: MissingAperture[] } | null>(null);

  // 關鍵字停止輸入 300 ms 後才向伺服器查；1 個字不查
  useEffect(() => {
    const t = setTimeout(() => setQd(q.trim().length >= 2 ? q.trim() : ""), 300);
    return () => clearTimeout(t);
  }, [q]);

  // 只取最新一頁（50 筆）；要更早的按「載入更多」，不再一次下載全部量測紀錄
  useEffect(() => {
    let live = true;
    setRecs(null);
    setNext("");
    setTotal(null);
    setErr("");
    const f = typeof fetch === "function" ? fetch.bind(globalThis) : null;
    if (!f) {
      setErr("此瀏覽器無法連線");
      return;
    }
    pageMeasurements(f, { q: qd })
      .then((pg) => {
        if (!live) return;
        setRecs(pg.records);
        setNext(pg.next);
        setTotal(pg.total);
      })
      .catch((e) => live && setErr(errText(e)));
    return () => {
      live = false;
    };
  }, [gen, qd, props.cloudGen]);

  async function loadMore() {
    if (!next || more) return;
    setMore(true);
    try {
      const pg = await pageMeasurements(fetch.bind(globalThis), { q: qd, cursor: next });
      setRecs((old) => {
        const have = new Set((old || []).map((r) => r.id));
        return (old || []).concat(pg.records.filter((r) => !have.has(r.id)));
      });
      setNext(pg.next);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setMore(false);
    }
  }

  async function open(r: CloudRecord, opt: FileOpt = {}) {
    setBusy(r.id);
    setErr("");
    setAsk(null);
    try {
      props.onOpened(await openRecord(fetch.bind(globalThis), r, opt));
    } catch (e) {
      const need = fileNeed(e);
      if (need) setAsk({ rec: r, opt, need, msg: e instanceof Error ? e.message : "", missing: missingOf(e) });
      else setErr(`無法開啟 ${r.part} ${r.rev}：${errText(e)}`);
    } finally {
      setBusy(null);
    }
  }

  const hits = recs || [];
  return (
    <div className="drop cloud" data-testid="cloud-panel">
      <b>雲端量測紀錄</b>
      <div className="cloud-bar">
        <input type="search" placeholder="搜尋料號、版次、面別、批號、工單、量測日期、上傳者" value={q} onChange={(e) => setQ(e.target.value)} aria-label="搜尋雲端紀錄" />
        <button type="button" className="btn" onClick={() => setGen((g) => g + 1)} disabled={recs === null && !err}>
          重新整理
        </button>
      </div>
      <div className="charts">
        {props.onOpenUpload && (
          <button type="button" className="btn" onClick={props.onOpenUpload}>
            上傳至雲端
          </button>
        )}
        {props.onOpenSpec && (
          <button type="button" className="btn" onClick={props.onOpenSpec}>
            料號規格設定
          </button>
        )}
      </div>
      {err && <p className="err">{err}</p>}
      {ask && (
        <FileAskBox
          ask={{ name: [ask.rec.part, ask.rec.rev, ask.rec.side].filter(Boolean).join(" ") || ask.rec.name, bytes: new Uint8Array(), need: ask.need, opt: ask.opt, msg: ask.msg, missing: ask.missing }}
          onAnswer={(more) => open(ask.rec, { ...ask.opt, ...more })}
          onCancel={() => setAsk(null)}
        />
      )}
      {recs === null && !err && <p className="mute small">讀取中…</p>}
      {q.trim().length === 1 && <p className="mute small">關鍵字請輸入至少 2 個字</p>}
      {recs && recs.length === 0 && <p className="mute small">{qd ? "沒有符合的量測紀錄" : "雲端還沒有量測紀錄；可按上方「上傳至雲端」匯入並存檔"}</p>}
      {recs && recs.length > 0 && (
        <>
          <p className="mute small">
            {total == null ? `${recs.length} 筆` : qd ? `符合 ${total} 筆` : `共 ${total} 筆`}
            {total != null && total > recs.length ? `，已顯示最新 ${recs.length} 筆` : ""}
          </p>
          <ul className="recs" aria-label="雲端量測紀錄">
            {hits.map((r) => {
              const life = LIFE[r.lifecycle] || LIFE.legacy;
              return (
                <li key={r.id}>
                  <div className="rec-main">
                    <b>
                      {[r.part, r.rev, r.side].filter(Boolean).join(" ") || r.name}
                    </b>{" "}
                    <span className={"pill " + life.tone}>{life.text}</span>
                    <div className="mute small">
                      {[r.lot && `批號 ${r.lot}`, r.workOrder && `工單 ${r.workOrder}`, r.measuredDate && `量測 ${r.measuredDate}`, r.boards ? `${r.boards} 片` : ""].filter(Boolean).join(" · ") || r.name}
                    </div>
                    <div className="mute small">
                      {r.user} · {fmtWhen(r.created)}
                    </div>
                  </div>
                  <button type="button" className="btn" disabled={busy !== null || r.lifecycle === "pending_review"} onClick={() => open(r)} data-testid="cloud-open">
                    {busy === r.id ? "開啟中…" : "開啟"}
                  </button>
                </li>
              );
            })}
          </ul>
          {next && (
            <button type="button" className="btn" onClick={loadMore} disabled={more} data-testid="cloud-more">
              {more ? "載入中…" : "載入更多"}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function ScopeBar(props: { run: Run; scope: Scope; setScope: (s: Scope) => void; view: View | null }) {
  const { run, scope, setScope, view } = props;
  const facts = runFacts(run);
  const comps = compsOf(run, scope.group);
  // 計算中還沒有 view：板序範圍與 setScope 同一個換算
  const [from, to] = view ? view.boardRange : [Math.max(1, scope.from || 1), Math.min(facts.boards.length, scope.to || facts.boards.length)];
  const parts = [
    scope.group === "ALL" ? "全部元件群組" : scope.group,
    scope.comp ? `元件 ${compLabel(run, scope.comp)}` : null,
    from === 1 && to === facts.boards.length ? null : `第 ${from}–${to} 片`,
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
            <option key={c.key} value={c.key}>{c.label}</option>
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
        目前範圍：{parts.join(" ∩ ")}　·　{view ? `${view.overview.boards} 片板、${view.overview.pads.toLocaleString("zh-Hant")} 筆` : "計算中"}
      </span>
      <span className="mute small">區域框選、每 N 片一組、時間工單、自訂群組：之後的階段加入</span>
    </div>
  );
}

function OverviewPage(props: { view: View; onGroup: (g: string, metric: string) => void; onMetric: (m: string) => void; onRelate: () => void; onMode: (code: string) => void }) {
  const { result, overview } = props.view;
  const verdict = result.verdict;
  return (
    <section className="page l1" aria-labelledby="h-l1">
      <h1 id="h-l1" className="sr">1 總覽</h1>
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

      <MetricTable metrics={overview.metrics} onMetric={props.onMetric} />

      {/* 依使用者要求上下排列，不併排：熱圖欄位多，全寬較好讀 */}
      <div className="vstack" data-testid="l1-heat-pareto">
        <Heatmap overview={overview} onGroup={props.onGroup} />
        <Pareto overview={overview} onMode={props.onMode} />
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
      <p className="mute small">點總表的項目名稱，或熱圖的一格（同時換成該群組），會開到「2 單項分析」；點柏拉圖的一列，會開到「3 板與焊墊細節」的板面位置圖，只標出這種失效模式的位置。</p>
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
                      <button type="button" onClick={() => props.onGroup(c.group, c.metric)} title={`${m ? m.label : ""} · ${c.group}：Cpk ${fmt(c.cpk)}，n=${c.n}`}>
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

const LVL_TEXT: Record<string, string> = { ng: "嚴重", warn: "警示", info: "資訊" };
const pair = (a: number, b: number, d = 2) => (Number.isFinite(a) || Number.isFinite(b) ? `${fmt(a, d)} → ${fmt(b, d)}` : "—");

/** 比較與報告：兩個回合的比較（全板），以及目前回合與範圍的分析報告（可列印或存成 PDF） */
interface LabProps { aoi: AoiRow[] | null; setAoi: (a: AoiRow[] | null) => void; grr: GrrData | null; setGrr: (g: GrrData | null) => void; onDoeSample: () => void }
interface OutProps { src: RunSource | null; srcOf: (id: number) => RunSource | null; place: { part: string; rev: string } | null; ready: boolean; canShare: boolean; ai: string; setAi: (t: string) => void; aiSel: AiSel; onOpenSettings?: () => void }
interface CmpSel { a: number | null; b: number | null; m: string }

/** 回合比較的 A、B 與 Ppk 項目：沒選或選到不存在的回合時，依序取有規格的回合 */
function pickCompare(runs: Run[], sel: CmpSel) {
  const cands = runs.filter((r) => r.cfg.specSrc !== "none");
  const a = cands.find((r) => r.id === sel.a) || cands[0] || null;
  const b = cands.find((r) => r.id === sel.b && r.id !== a?.id) || cands.find((r) => r.id !== a?.id) || null;
  const common = a && b ? a.metrics.filter((k) => b.metrics.includes(k)) : [];
  const metric = common.includes(sel.m) ? sel.m : common.includes("volume") ? "volume" : common[0] || "volume";
  return { cands, a, b, common, metric };
}

function ReportPage(props: { run: Run; runs: Run[]; trace: TraceInfo; notes: string[]; scope: Scope; view: View; metric: string; setMetric: (m: string) => void; lab: LabProps; out: OutProps }) {
  const [tab, setTab] = useState<"compare" | "report" | "dfm" | "lab" | "ai" | "export">("compare");
  const [sel, setSel] = useState<CmpSel>({ a: null, b: null, m: "volume" });
  const pc = pickCompare(props.runs, sel);
  return (
    <section className="page rp" aria-labelledby="h-rp">
      <h1 id="h-rp" className="sr">比較與報告</h1>
      <div className="tabs no-print" role="tablist" aria-label="比較與報告">
        {(
          [
            ["compare", "回合比較"],
            ["dfm", "開孔建議"],
            ["lab", "實驗驗證"],
            ["report", "分析報告"],
            ["ai", "AI 診斷"],
            ["export", "匯出與分享"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={"tab" + (tab === k ? " on" : "")} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "compare" ? (
        <ComparePanel runs={props.runs} sel={sel} setSel={setSel} />
      ) : tab === "dfm" ? (
        <DfmPanel run={props.run} />
      ) : tab === "lab" ? (
        <LabPanel run={props.run} runs={props.runs} {...props.lab} />
      ) : tab === "ai" ? (
        <AiPanel run={props.run} scope={props.scope} metric={props.metric} ready={props.out.ready} text={props.out.ai} setText={props.out.setAi} onSite={props.out.canShare} setup={props.out.aiSel} onOpenSettings={props.out.onOpenSettings} />
      ) : tab === "export" ? (
        <ExportPanel trace={props.trace} run={props.run} scope={props.scope} metric={props.metric} aoi={props.lab.aoi} cmp={pc.a && pc.b ? { a: pc.a, b: pc.b, metric: pc.metric, srcs: [props.out.srcOf(pc.a.id), props.out.srcOf(pc.b.id)] } : null} src={props.out.src} place={props.out.place} ready={props.out.ready} canShare={props.out.canShare} ai={props.out.ai} />
      ) : (
        <ReportDoc {...props} />
      )}
    </section>
  );
}

function ComparePanel(props: { runs: Run[]; sel: CmpSel; setSel: (s: CmpSel) => void }) {
  const { cands, a, b, common, metric } = pickCompare(props.runs, props.sel);
  const setA = (id: number) => props.setSel({ ...props.sel, a: id });
  const setB = (id: number) => props.setSel({ ...props.sel, b: id });
  const setM = (m: string) => props.setSel({ ...props.sel, m });
  const { value: cmp, pending } = useCalc("computeCompare", a && b ? [a, b] : [], a && b ? [metric] : null);
  if (a && b && !cmp && pending) return <CalcCard rows={a.rows.length + b.rows.length} />;
  if (!a || !b || !cmp) {
    return (
      <div className="card" data-testid="cmp-none">
        <h2>需要至少兩個有規格的回合</h2>
        <p className="mute">到「載入」再加入一個回合（雲端紀錄或本機檔案），或載入範例資料（2 個回合）。</p>
      </div>
    );
  }
  const opts = (exclude: number) => cands.filter((r) => r.id !== exclude).map((r) => <option key={r.id} value={r.id}>{r.name}</option>);
  const gs = cmp.lines.filter((l) => !l.overall);
  const arrow = (t: Trend) => (t === "up" ? <span className="up"> ▲</span> : t === "down" ? <span className="down"> ▼</span> : null);
  return (
    <>
      <div className="cmp-pick">
        <label>
          A（基準）
          <select value={a.id} onChange={(e) => setA(Number(e.target.value))} aria-label="比較基準 A">
            {opts(b.id)}
          </select>
        </label>
        <label>
          B（比較）
          <select value={b.id} onChange={(e) => setB(Number(e.target.value))} aria-label="比較對象 B">
            {opts(a.id)}
          </select>
        </label>
        <label>
          Ppk 項目
          <select value={metric} onChange={(e) => setM(e.target.value)} aria-label="Ppk 項目">
            {common.map((k) => (
              <option key={k} value={k}>
                {METRICS[k] ? METRICS[k].label : k}
              </option>
            ))}
          </select>
        </label>
        <span className="mute small">全板比較，不隨分析範圍變動</span>
      </div>
      <div className={"card verdict " + cmp.level} data-testid="cmp-verdict">
        <h2>
          {cmp.nameB} 相對 {cmp.nameA}：{cmp.verdict}
        </h2>
        {cmp.comparable ? <p>
          改善的群組 {cmp.improved} 個、惡化 {cmp.worsened} 個、有好有壞 {cmp.mixed} 個。整體不良率 {fmtInt(cmp.ppm[0])} → {fmtInt(cmp.ppm[1])} PPM（{fmtPv(cmp.ppmP)}）；偵測到的問題 {cmp.issues[0]} → {cmp.issues[1]} 項（嚴重 {cmp.severe[0]} → {cmp.severe[1]}）。
        </p> : <p>兩回合的規格、量測基準或涵蓋群組不同，或資訊不足。不良 PPM：A {fmtInt(cmp.ppm[0])}、B {fmtInt(cmp.ppm[1])}，只列各回合結果，不判整體改善或惡化。</p>}
      </div>
      {!cmp.comparable && <div className="card two" aria-label="各回合套用規格">
        {([["A", cmp.specA], ["B", cmp.specB]] as const).map(([side, specs]) => (
          <div key={side}><h3>{side} 套用規格</h3><ul>{specs.map((line, i) => <li key={i}>{line}</li>)}</ul></div>
        ))}
      </div>}
      <div className="card">
        <div className="scroll">
          <table className="cmp" aria-label="回合比較" data-testid="cmp-table">
            <thead>
              <tr>
                <th>元件群組</th>
                <th className="num">面積比</th>
                <th className="num">轉移效率 %</th>
                <th className="num">錫量 CV %</th>
                <th className="num">{METRICS[metric] ? METRICS[metric].short : metric} Ppk</th>
                <th className="num">不良 PPM（全部判定項目）</th>
                <th>判定</th>
              </tr>
            </thead>
            <tbody>
              {cmp.lines.map((l) => (
                <tr key={l.group} className={l.overall ? "all" : ""}>
                  <th scope="row">{l.group}</th>
                  <td className="num">{pair(l.ar[0], l.ar[1])}</td>
                  <td className="num">
                    {pair(l.te[0], l.te[1], 1)}
                    {arrow(l.teTrend)}
                    {l.teP != null && <span className="mute small"> {fmtPv(l.teP)}</span>}
                  </td>
                  <td className="num">{pair(l.cv[0], l.cv[1], 1)}</td>
                  <td className="num">
                    {pair(l.ppk[0], l.ppk[1])}
                    {arrow(l.ppkTrend)}
                  </td>
                  <td className="num">
                    {fmtInt(l.ppm[0])} → {fmtInt(l.ppm[1])}
                    {arrow(l.ppmTrend)}
                    {l.ppmP != null && <span className="mute small"> {fmtPv(l.ppmP)}</span>}
                  </td>
                  <td>
                    <span className={"pill " + ({ 改善: "ok", 惡化: "ng", 有好有壞: "warn" } as Record<string, string>)[l.verdict]}>{l.verdict}</span>
                    {(l.better.length > 0 || l.worse.length > 0) && (
                      <div className="mute small">
                        {[l.better.length ? "改善：" + l.better.join("、") : "", l.worse.length ? "惡化：" + l.worse.join("、") : ""].filter(Boolean).join("；")}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {gs.length > 0 && (
        <div className="vstack">
          <PairBars title="轉移效率 %（各群組）" labels={gs.map((l) => l.group)} a={gs.map((l) => l.te[0])} b={gs.map((l) => l.te[1])} names={[cmp.nameA, cmp.nameB]} d={1} />
          <PairBars title="不良 PPM（各群組）" labels={gs.map((l) => l.group)} a={gs.map((l) => l.ppm[0])} b={gs.map((l) => l.ppm[1])} names={[cmp.nameA, cmp.nameB]} d={0} />
        </div>
      )}
      {!cmp.comparable ? <div className="card">
        <h2>各回合偵測到的問題</h2>
        <p>A {cmp.issues[0]} 項（嚴重 {cmp.severe[0]}）；B {cmp.issues[1]} 項（嚴重 {cmp.severe[1]}）。</p>
      </div> : <div className="card">
        <h2>問題比較</h2>
        <div className="scroll">
          <table aria-label="問題比較" data-testid="cmp-issues">
            <thead>
              <tr>
                <th>面向</th>
                <th className="num">A 嚴重／警示</th>
                <th className="num">B 嚴重／警示</th>
                <th>變化</th>
              </tr>
            </thead>
            <tbody>
              {cmp.cats.map((c) => (
                <tr key={c.cat}>
                  <th scope="row">{c.cat || "其他"}</th>
                  <td className="num">
                    {c.a[0]}／{c.a[1]}
                  </td>
                  <td className="num">
                    {c.b[0]}／{c.b[1]}
                  </td>
                  <td>
                    <span className={"pill " + (c.change === "減少" ? "ok" : c.change === "增加" ? "ng" : "")}>{c.change}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="two">
          <div>
            <h3>A 有、B 已消失</h3>
            <ul data-testid="cmp-gone">{cmp.gone.length ? cmp.gone.map((t, i) => <li key={i}>{t}</li>) : <li className="mute">無</li>}</ul>
          </div>
          <div>
            <h3>B 新出現或仍存在</h3>
            <ul data-testid="cmp-inb">
              {cmp.inB.length ? (
                cmp.inB.map((x, i) => (
                  <li key={i}>
                    {x.isNew && <span className="pill warn">新</span>} {x.title}
                  </li>
                ))
              ) : (
                <li className="mute">無</li>
              )}
            </ul>
          </div>
        </div>
      </div>}
    </>
  );
}

function PairBars(props: { title: string; labels: string[]; a: number[]; b: number[]; names: [string, string]; d: number }) {
  // 座標寬＝容器寬（S1）；縱軸整齊刻度與格線（A1）；每根長條 ≤ 24px、A／B 之間留 2px（M5）
  const [svgRef, W] = useFitWidth(520);
  const H = 240, L = 54, R = 12, B = 40, T = 22;
  const max = Math.max(1e-9, ...props.a.filter(Number.isFinite), ...props.b.filter(Number.isFinite)) * 1.1;
  const n = props.labels.length, slot = (W - L - R) / Math.max(1, n);
  const w = Math.max(2, Math.min(24, slot * 0.35));
  const y = (v: number) => T + (H - T - B) * (1 - (Number.isFinite(v) ? v : 0) / max);
  const yt = niceTicks(0, max, yTickN(H - T - B));
  // 數值標籤全標或全不標（V1、V2）：最寬的一組兩個數字並排放得進槽寬才標，否則只留滑鼠提示，避免有的群組有數字、有的沒有
  const fit = props.labels.every((_, i) => textWidth(fmt(props.a[i], props.d)) + textWidth(fmt(props.b[i], props.d)) + 6 <= slot);
  return (
    <div className="card">
      <h2>{props.title}</h2>
      <svg ref={svgRef} className="bars" viewBox={`0 0 ${W} ${H}`} role="img" data-w={W} aria-label={`${props.title}：A ${props.names[0]}，B ${props.names[1]}`}>
        {yt.ticks.map((v) => (
          <g key={"y" + v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="grid" />
            <text x={L - 5} y={y(v) + 4} className="tick" textAnchor="end">{fmt(v, yt.digits)}</text>
          </g>
        ))}
        {props.labels.map((g, i) => {
          const cx = L + i * slot + slot / 2, xa = cx - w - 1, xb = cx + 1;
          const ta = fmt(props.a[i], props.d), tb = fmt(props.b[i], props.d);
          return (
            <g key={g}>
              <rect x={xa} y={y(props.a[i])} width={w} height={H - B - y(props.a[i])} rx={Math.min(3, w / 4)} className="ba" data-tip={`${g}\nA ${props.names[0]}：${ta}`} />
              <rect x={xb} y={y(props.b[i])} width={w} height={H - B - y(props.b[i])} rx={Math.min(3, w / 4)} className="bb" data-tip={`${g}\nB ${props.names[1]}：${tb}`} />
              {/* 長條上直接標數值；0 的長條看不到，數值仍會寫出 */}
              {fit && <text x={xa + w / 2} y={y(props.a[i]) - 4} className="vlab" textAnchor="end">{ta}</text>}
              {fit && <text x={xb + w / 2} y={y(props.b[i]) - 4} className="vlab" textAnchor="start">{tb}</text>}
            </g>
          );
        })}
        {xLabels(props.labels.map((_, i) => L + i * slot + slot / 2), props.labels, 2, W - 2, 10).map((l) => (
          <text key={"t" + l.i} x={l.x} y={H - B + 16} className="tick" textAnchor="middle">
            {l.t}
          </text>
        ))}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="axis" />
      </svg>
      <p className="legend small">
        <span className="sw ba" />A {props.names[0]} <span className="sw bb" />B {props.names[1]}
      </p>
    </div>
  );
}

function specSource(run: Run) {
  const ps = run.cfg.partSpec as { part?: string; ver?: number; basis?: string } | null | undefined;
  if (run.cfg.specSrc === "part" && ps) return `料號 ${ps.part} 預設規格 v${ps.ver}${ps.basis === "saved" ? "（存檔時保存）" : ps.basis === "today" ? "（目前版本）" : ""}`;
  return run.sample ? "內建示範規格" : "示範規格（本機檔案）";
}

function ReportDoc(props: { run: Run; trace: TraceInfo; notes: string[]; scope: Scope; view: View; metric: string }) {
  const { run, view, scope } = props;
  const { result, overview } = view;
  const { value: rel } = useCalc("computeRelations", [run], [scope, { metric: props.metric }]);
  if (!rel) return <CalcCard rows={run.rows.length} />;
  const ver = typeof document !== "undefined" ? document.querySelector("#appVer")?.textContent || "" : "";
  const now = new Date().toLocaleString("zh-TW", { hour12: false });
  const range = [scope.group === "ALL" ? "全部元件" : `元件群組 ${scope.group}`, scope.comp ? `元件 ${compLabel(run, scope.comp)}` : "", `第 ${view.boardRange[0]}–${view.boardRange[1]} 片（共 ${view.boardsTotal} 片）`].filter(Boolean).join("，");
  const v = result.verdict;
  return (
    <>
      <div className="no-print rp-actions">
        <button type="button" className="btn primary" onClick={() => window.print()}>
          列印或存成 PDF
        </button>
      </div>
      <article className="report-doc" data-testid="report">
        <h1>SPI·SPC 分析報告</h1>
        <table className="kv">
          <tbody>
            <tr>
              <th>產生時間</th>
              <td>{now}</td>
            </tr>
            <tr>
              <th>系統版本</th>
              <td>{ver}</td>
            </tr>
            <tr>
              <th>回合</th>
              <td>{run.name}</td>
            </tr>
            <tr>
              <th>追溯資訊</th>
              <td>{traceLine(props.trace).join("，")}{props.trace.lot.trim() ? `，批號 ${props.trace.lot.trim()}` : ""}，鋼板 {String(props.run.cfg.stencil)} µm</td>
            </tr>
            <tr>
              <th>分析範圍</th>
              <td>{range}</td>
            </tr>
            <tr>
              <th>規格來源</th>
              <td>{specSource(run)}</td>
            </tr>
            {[...props.notes, ...(run.readNotes || [])].map((n) => (
              <tr key={n}>
                <th>{n.split("：")[0]}</th>
                <td>{n.split("：").slice(1).join("：")}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2>一、執行摘要</h2>
        <ul>
          <li>
            綜合判定：{v ? v.label : "—"}
            {v && v.reasons && v.reasons.length ? `（${v.reasons.join("；")}）` : ""}
          </li>
          <li data-testid="report-headline">{result.headline}</li>
          <li>實際不良 PPM：{result.defectPpm == null ? "—" : fmtInt(result.defectPpm)}</li>
          <li>最差群組（體積 Cpk）：{overview.worstGroup ?? "—"}</li>
          <li>
            資料：{overview.boards} 片板、{overview.pads.toLocaleString("zh-Hant")} 筆焊墊量測
          </li>
        </ul>

        <h2>二、焦點問題（{result.problemCount} 個）</h2>
        {result.problems.length === 0 ? (
          <p>未偵測到統計上顯著的問題</p>
        ) : (
          <ol data-testid="report-problems">
            {result.problems.map((p) => (
              <li key={p.key}>
                <b>
                  ［{LVL_TEXT[p.lv] || p.lv}］{p.name}
                </b>
                ：{p.title}（{p.count} 項證據）
                {p.actions.length > 0 && <div className="small">建議動作：{p.actions.join("；")}</div>}
              </li>
            ))}
          </ol>
        )}

        <h2>三、量測項目總表</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>項目</th>
                <th>規格</th>
                <th className="num">平均</th>
                <th className="num">σ</th>
                <th className="num">Cpk</th>
                <th className="num">超規</th>
              </tr>
            </thead>
            <tbody data-testid="report-metrics">
              {overview.metrics.map((m) => (
                <tr key={m.key}>
                  <th scope="row">
                    {m.label} <span className="small">{m.unit}</span>
                  </th>
                  <td>{specText(m)}</td>
                  <td className="num">{fmt(m.mean, 1)}</td>
                  <td className="num">{fmt(m.sd, 1)}</td>
                  <td className="num">
                    {fmt(m.cpk)}
                    {m.cpkGroup ? ` ${m.cpkGroup}` : ""}
                  </td>
                  <td className="num">{m.outPct == null ? "—" : `${fmt(m.outPct, 1)} %`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>四、不良類型</h2>
        {overview.pareto.length === 0 ? (
          <p>無不良焊墊</p>
        ) : (
          <ul>
            {overview.pareto.map((p) => (
              <li key={p.code}>
                {p.label}：{p.count.toLocaleString("zh-Hant")}
              </li>
            ))}
          </ul>
        )}

        <h2>五、交叉驗證（{rel.label}）</h2>
        <div className="scroll">
          <table className="checks">
            <thead>
              <tr>
                <th>面向</th>
                <th>來源</th>
                <th>判定</th>
                <th>依據</th>
              </tr>
            </thead>
            <tbody>
              {rel.checks.map((x) => (
                <tr key={x.k}>
                  <th scope="row">{x.k}</th>
                  <td>{x.src}</td>
                  <td>{({ ok: "一致／正常", warn: "警示", ng: "異常", na: "—" } as Record<string, string>)[x.st]}</td>
                  <td className="wrap">{x.ev}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </>
  );
}

/* ── 第 2 層「項目」 ─────────────────────────────────────────── */

function ItemPage(props: {
  item: ItemView;
  ext: ControlExt | null;
  issx: IssueExt | null;
  capx: CapExt | null;
  nonNormal: NonNormalView | null;
  nnMode: NonNormalMode;
  setNnMode: (m: NonNormalMode) => void;
  boxBy: string;
  setBoxBy: (b: string) => void;
  win: number;
  setWin: (w: number) => void;
  dims: string;
  setDims: (d: string) => void;
  metrics: MetricSummary[];
  setMetric: (m: string) => void;
  setChart: (c: ChartKind) => void;
  setPad: (p: string | null) => void;
  onGroup: (g: string) => void;
  onBoard: (b: string) => void;
  onPad: (k: string) => void;
  bins?: BinsOf;
  onBoardPad?: (board: string, pad: string) => void;
}) {
  const { item } = props;
  const flagged = item.main.pts.filter((p) => p.flagged).length;
  const flagged2 = item.second ? item.second.pts.filter((p) => p.flagged).length : 0;
  // 板序連動：管制圖、滑動視窗 Ppk、T² 共用「指到的板」與「放大範圍」；板序換了（換管制圖或焊墊）就取消放大
  const boardOrder = useMemo(() => item.main.pts.map((p) => p.lab), [item.main]);
  const orderKey = boardOrder.join("\u0001");
  const [hoverLab, setHoverLab] = useState<string | null>(null);
  const [zoom, setZoom] = useState<{ key: string; r: [number, number] } | null>(null);
  const link = useMemo<BoardLink>(
    () => ({ lab: hoverLab, setLab: setHoverLab, range: zoom && zoom.key === orderKey ? zoom.r : null, setRange: (r) => setZoom(r ? { key: orderKey, r } : null), order: new Map(boardOrder.map((b, i) => [b, i])) }),
    [hoverLab, zoom, orderKey, boardOrder],
  );
  return (
    <LinkCtx.Provider value={link}>
    <section className="page l2" aria-labelledby="h-l2">
      <h1 id="h-l2" className="sr">
        2 單項分析
      </h1>
      <div className="tabs" role="tablist" aria-label="量測項目">
        {props.metrics.map((m) => (
          <button key={m.key} type="button" role="tab" aria-selected={item.metric === m.key} className={"tab" + (item.metric === m.key ? " on" : "")} onClick={() => props.setMetric(m.key)}>
            {m.label}
          </button>
        ))}
      </div>

      <div className="card">
        <div className="card-head">
          <h2>
            {item.chart === "p" ? item.main.title : `${item.main.title} · ${item.label}`}
          </h2>
          <span className="charts">
            <label>
              管制圖
              <select value={item.chart} onChange={(e) => isChartKind(e.target.value) && props.setChart(e.target.value)}>
                {CHART_KINDS.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            {item.chart === "imr" && (
              <label>
                焊墊
                <select value={item.pad ?? ""} onChange={(e) => props.setPad(e.target.value || null)}>
                  {item.pads.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
            )}
          </span>
        </div>
        {item.rejected && <p className="note">無法判定：{item.reason}</p>}
        {!item.rejected && item.warning && <p className="note">{item.warning}</p>}
        <ZoomBar order={boardOrder} />
        <ChartSvg panel={item.main} testid="ctl-main" onPoint={props.onBoard} rules={item.rules} brush />
        {item.second && (
          <>
            <h3 className="sub">{item.second.title}</h3>
            <ChartSvg panel={item.second} testid="ctl-second" small brush />
          </>
        )}
        <p className="legend">
          {item.main.names ? (
            <>
              <span className="ln" /> {item.main.names[0]}（向上累積） <span className="ln v2" /> {item.main.names[1]}（向下累積）
            </>
          ) : (
            <>
              <span className="ln" /> 量測值
            </>
          )}{" "}
          <span className="ln cl" /> 中心線 <span className="ln lim" /> 管制界限 <span className="pt" /> 判異點（{flagged} 點{flagged2 ? `；${item.second!.title.split("（")[0]}超出界限 ${flagged2} 點` : ""}）
          <span className="mute">· 單位 {item.main.unit}</span>
        </p>
      </div>

      <div className="two">
        <div className="card">
          <div className="card-head">
            <h2>判異規則</h2>
            <span className="mute small">本圖適用 {item.rulesApplied} 條</span>
          </div>
          {item.rejected ? (
            <p className="mute">無法判定：{item.reason}</p>
          ) : item.rules.length === 0 ? (
            <p data-testid="rules-none">{item.rulesApplied} 條判異規則都沒有觸發</p>
          ) : (
            <ul className="rules">
              {item.rules.map((r) => (
                <li key={r.id} data-rule={r.id}>
                  <span className={"dot " + r.level} aria-label={r.level === "ng" ? "觸發" : "警示"} />
                  <b>{r.name}</b>
                  <span className="mute small">{boardList(r.boards)}</span>
                  <span className="hint">{r.hint}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <CapPanel item={item} />
      </div>
      {item.cap && item.cap.groups.length > 1 && <CapGroupTable item={item} onGroup={props.onGroup} />}

      <div className="two">
        <DistPanel item={item} bins={props.bins} onBoardPad={props.onBoardPad} />
        <GroupPanel item={item} onGroup={props.onGroup} />
      </div>

      {props.issx && <OverlapCard o={props.issx.overlap} onBoard={props.onBoard} />}

      {props.capx && <CapExtCards x={props.capx} nonNormal={<NonNormalCard r={props.nonNormal} mode={props.nnMode} setMode={props.setNnMode} mixed={!!item.cap && item.cap.groups.length > 1} adP={props.capx.normal.adP} />} item={item} boxBy={props.boxBy} setBoxBy={props.setBoxBy} win={props.win} setWin={props.setWin} onBoard={props.onBoard} onPad={props.onPad} />}

      {props.ext && (
        <div className="vstack">
          <AcfCard ext={props.ext} label={item.label} />
          <T2Card ext={props.ext} dims={props.dims} setDims={props.setDims} onBoard={props.onBoard} />
        </div>
      )}
    </section>
    </LinkCtx.Provider>
  );
}

const BOX_BY: readonly [string, string][] = [
  ["board", "依板"],
  ["group", "依元件群組"],
  ["pad", "依焊墊（前 30 個）"],
];
const ZONE: Record<string, [string, string]> = { healthy: ["健康", "z-ok"], offCenter: ["偏心可調回", "z-warn"], highVar: ["變異過大", "z-acc"], both: ["雙重失控", "bad"] };
/** 「每百萬片」換成白話：640,000 → 64% 的板至少有一個焊墊超規 */
function boardShare(v: string) {
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) && String(v).trim() !== "" ? `${fmt(n / 1e4, n % 1e4 === 0 ? 0 : 1)}% 的板至少有一個焊墊超出規格` : "";
}
const specNum = (sp: { lsl?: unknown; usl?: unknown } | null | undefined, k: "lsl" | "usl") => (sp && typeof sp[k] === "number" && Number.isFinite(sp[k]) ? (sp[k] as number) : null);

/** 製程能力延伸：常態機率圖、盒鬚圖、焊墊 Ppk 排行、分側 PPM／DPMO、Ca–Pp 四象限、滑動視窗 Ppk（與現行版「製程能力」頁同一組函式） */
function CapExtCards(props: { x: CapExt; nonNormal: ReactNode; item: ItemView; boxBy: string; setBoxBy: (b: string) => void; win: number; setWin: (w: number) => void; onBoard: (b: string) => void; onPad: (k: string) => void }) {
  const { x, item } = props;
  const nm = x.normal;
  const zs = x.qq.map((p) => p.z), vs = x.qq.map((p) => p.v);
  const valid = x.cacp.pts.filter((p) => !p.zeroVar && p.cp != null);
  const yMax = x.cacp.softYMax || 3.5;
  const xLim = Math.min(150, Math.ceil(Math.max(40, ...valid.map((p) => Math.abs(p.ca))) / 10) * 10);
  const roll = x.roll;
  return (
    <>
      <div className="vstack">
        <div className="card" data-testid="qq">
          <div className="card-head">
            <h2>常態機率圖</h2>
          </div>
          <p className="small" data-testid="qq-summary">
            {nm.mixed
              ? "元件群組混合，常態性不具意義；請選單一群組"
              : `AD ${nm.adSampled ? `（抽樣 n=${nm.adSampled}）` : ""}p ${fmtPEq(nm.adP)}，${nm.adText}${Number.isFinite(nm.swW) ? `；SW W ${fmt(nm.swW, 4)}，p ${fmtPEq(nm.swP)}` : nm.swReason ? `；SW：${nm.swReason}` : ""}`}
          </p>
          <Scatter xs={zs} ys={vs} xLabel="理論常態分位數 z" yLabel={`${item.label}（${item.unit}）`} label={`${item.label} 常態機率圖`} line={[-3.5, nm.mean - 3.5 * nm.sd, 3.5, nm.mean + 3.5 * nm.sd]} xRange={[-3.6, 3.6]} testid="qq-chart" />
        </div>
        {props.nonNormal}
        <div className="card" data-testid="box">
          <div className="card-head">
            <h2>盒鬚圖</h2>
            <span className="charts">
              <label>
                分組
                <select value={props.boxBy} onChange={(e) => props.setBoxBy(e.target.value)} aria-label="盒鬚圖分組">
                  {BOX_BY.map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            </span>
          </div>
          <Boxes labels={x.box.map((b) => b.lab)} q={x.box.map((b) => [b.min, b.q1, b.med, b.q3, b.max])} hl={x.box.map((b) => b.out)} lsl={specNum(item.dist.spec, "lsl")} usl={specNum(item.dist.spec, "usl")} yTitle={`${item.label}（${item.unit}）`} label={`${item.label} 盒鬚圖`} testid="box-chart" />
          <Legend>
            {x.boxBy === "board" ? "紅框是 X̄ 圖越界的板" : `${x.box.length} 組`}
            {specNum(item.dist.spec, "lsl") != null || specNum(item.dist.spec, "usl") != null ? "；紅虛線是規格上下限" : ""}；單位 {item.unit}
          </Legend>
        </div>
      </div>
      <div className="vstack">
        <div className="card" data-testid="padcpk">
          <div className="card-head">
            <h2>焊墊 Ppk 排行</h2>
          </div>
          <p className="small" data-testid="padcpk-summary">
            {x.padCpk.total} 個焊墊位置中 {x.padCpk.below133} 個低於 1.33（列出最差 {x.padCpk.top.length} 個）
          </p>
          <p className="mute small">Ppk 用每個焊墊跨板的整體標準差計算</p>
          <Bars labels={x.padCpk.top.map((p) => p.pad)} values={x.padCpk.top.map((p) => p.cpk)} tones={x.padCpk.top.map((p) => (p.cpk < 1 ? "bad" : p.cpk < 1.33 ? "z-warn" : "z-ok"))} ref={[1, 1.33]} refLabels={["下限 1.00", "目標 1.33"]} refKinds={["lim", "ref"]} valueLabels yTitle="Ppk" label={`${item.label} 焊墊 Ppk 排行`} testid="padcpk-chart" onBar={props.onPad} onBarHint="點一下看這個焊墊的板面位置與數值" />
        </div>
        <div className="card" data-testid="sided">
          <div className="card-head">
            <h2>雙邊規格分側 PPM／DPMO</h2>
          </div>
          <div className="tiles">
            <Tile label="低於下限 PPM">{x.sided.belowLslPpm}</Tile>
            <Tile label="高於上限 PPM">{x.sided.aboveUslPpm}</Tile>
            <Tile label="超規焊墊合計 PPM">{x.sided.eventDpmo}</Tile>
            <Tile label="有超規焊墊的板（每百萬片）">{x.sided.boardDpmo}</Tile>
          </div>
          {boardShare(x.sided.boardDpmo) && <p className="small" data-testid="sided-board">{boardShare(x.sided.boardDpmo)}</p>}
          {x.sided.note && <p className="mute small">{x.sided.note}</p>}
        </div>
      </div>
      <div className="vstack">
        <div className="card" data-testid="cacp">
          <div className="card-head">
            <h2>製程能力四象限圖</h2>
          </div>
          {x.cacp.insufficient ? (
            <p className="mute">{x.cacp.reason || "無法繪製四象限圖"}</p>
          ) : (
            <>
              <p className="small" data-testid="cacp-summary">
                {x.cacp.pts.length} 個{x.cacpUnit}：健康 {x.cacp.counts.healthy}、偏心可調回 {x.cacp.counts.offCenter}、變異過大 {x.cacp.counts.highVar}、雙重失控 {x.cacp.counts.both}
                {x.cacp.counts.zeroVar ? `；另有 ${x.cacp.counts.zeroVar} 個${x.cacpUnit}變異為零，沒有畫` : ""}
                {x.cacp.noSpec ? `；另有 ${x.cacp.noSpec} 個${x.cacpUnit}沒有單一的雙邊規格，沒有畫` : ""}
              </p>
              <Scatter
                xs={valid.map((p) => Math.max(-xLim, Math.min(xLim, p.ca)))}
                ys={valid.map((p) => Math.min(yMax, p.cp as number))}
                cls={valid.map((p) => (ZONE[p.zone] || ["", "dot"])[1])}
                names={valid.map((p) => p.key)}
                xLabel="準度偏移 Ca (%)"
                yLabel="精密度 Pp"
                label="製程能力四象限圖"
                refY={1.33}
                refYLabel="Pp 1.33"
                refXs={[-25, 25]}
                refXLabels={["Ca −25%", "Ca +25%"]}
                xRange={[-xLim, xLim]}
                yRange={[0, yMax]}
                testid="cacp-chart"
              />
              <Legend>綠＝健康、黃＝偏心可調回、藍＝變異過大、紅＝雙重失控；灰橫線 Pp 1.33，紅直虛線 Ca ±25%；Pp 用整體標準差計算</Legend>
            </>
          )}
        </div>
        <div className="card" data-testid="roll">
          <div className="card-head">
            <h2>滑動視窗 Ppk 趨勢</h2>
            <span className="charts">
              <label>
                視窗
                <select value={props.win} onChange={(e) => props.setWin(Number(e.target.value))} aria-label="滑動視窗板數">
                  {[3, 5, 7, 10].map((k) => (
                    <option key={k} value={k}>
                      {k} 板
                    </option>
                  ))}
                </select>
              </label>
            </span>
          </div>
          {roll.insufficient ? (
            <p className="mute">{roll.reason || "板數不足，無法計算滑動 Ppk"}</p>
          ) : (
            <>
              <p className="small" data-testid="roll-level">
                <b>{rollLevel(roll.pts.map((p) => p.cpk))}</b>
              </p>
              <p className="small" data-testid="roll-summary">
                視窗 {roll.windowSize} 板
                {roll.slope != null ? (roll.slope < -0.02 ? `，衰退斜率 ${fmt(roll.slope, 3)}／板` : roll.slope > 0.02 ? `，上升斜率 +${fmt(roll.slope, 3)}／板` : "，趨勢平穩") : ""}
                {roll.downgraded ? "（總板數少於所選視窗，已自動調整）" : ""}
              </p>
              {roll.byGroup && (
                <p className="small" data-testid="roll-group">
                  各群組的規格不同，每個視窗取最差的群組：{[...new Set(roll.pts.map((p) => p.group).filter(Boolean))].join("、")}
                  {roll.noSpec?.length ? `；${roll.noSpec.join("、")} 沒有雙邊規格，沒有列入` : ""}
                </p>
              )}
              <LineLimit labels={roll.pts.map((p) => p.lab)} values={roll.pts.map((p) => (p.cpk == null ? NaN : p.cpk))} center={1.33} centerLabel="目標 1.33" limit={roll.pts.map(() => 1)} limitLabel="下限 1.00" flag={roll.pts.map((p) => p.cpk != null && p.cpk < 1)} yTitle="Ppk" label="滑動視窗 Ppk" testid="roll-chart" digits={2} onPoint={props.onBoard} link />
              <Legend>藍線是各視窗的 Ppk（用視窗內全部資料的整體標準差計算），紅點低於 1.00；灰線是目標 1.33，紅虛線是下限 1.00</Legend>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** 直方圖點長條時要用的回合、範圍與項目 */
interface BinsOf { run: Run; scope: Scope; pick: ItemPick }
interface DiagSel {
  matrixBy: string;
  boxBy: string;
  factor: string;
}
const MATRIX_BY: readonly [string, string][] = [
  ["comp", "元件"],
  ["figure", "子板"],
  ["group", "群組"],
];
const DIAG_BOX_BY: readonly [string, string][] = [
  ["group", "群組"],
  ["figure", "子板"],
  ["comp", "元件"],
  ["stroke", "刮刀方向（實際資料）"],
];
const FACTORS: readonly [string, string][] = [
  ["pressure", "刮刀壓力"],
  ["speed", "印刷速度"],
  ["sep", "分離速度"],
];

function Pick(props: { label: string; value: string; opts: readonly [string, string][]; set: (v: string) => void }) {
  return (
    <label>
      {props.label}
      <select value={props.value} onChange={(e) => props.set(e.target.value)} aria-label={props.label}>
        {props.opts.map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

/** X̄ 圖越界板與 P′ 圖越界板對照：兩張圖都抓到的板信心最高 */
function OverlapCard(props: { o: IssueExt["overlap"]; onBoard: (b: string) => void }) {
  const row = (t: string, a: string[], tone: string, id: string) => (
    <div>
      <b className="small">{t}</b>
      <div className="chips" data-testid={id}>
        {a.length ? (
          a.map((b) => (
            <button key={b} type="button" className={"pill " + tone} onClick={() => props.onBoard(b)}>
              {b}
            </button>
          ))
        ) : (
          <span className="mute small">無</span>
        )}
      </div>
    </div>
  );
  return (
    <div className="card" data-testid="overlap">
      <div className="card-head">
        <h2>X̄ 越界板與 P′ 圖越界板</h2>
      </div>
      <div className="stack3">
        {row("兩張圖都抓到（高信心）", props.o.both, "ng", "ov-both")}
        {row(`只有 X̄ 圖異常：${METRICS[props.o.metric] ? METRICS[props.o.metric].short : props.o.metric}平均偏移但沒有超規`, props.o.xOnly, "warn", "ov-x")}
        {row("只有 P′ 圖越界：不良來自其他量測項目或局部焊墊", props.o.pOnly, "warn", "ov-p")}
      </div>
    </div>
  );
}

/** 高度×面積散佈圖：正常點與不良點（不良點全畫） */
function ScatterHACard(props: { sc: IssueExt["scatter"]; onPad?: (board: string | null, pad: string) => void }) {
  const sc = props.sc;
  const pts = [...sc.ok, ...sc.bad];
  const ids = [...(sc.okIds || []), ...(sc.badIds || [])];
  return (
    <div className="card" data-testid="scatter-ha">
      <div className="card-head">
        <h2>高度與面積散佈圖</h2>
      </div>
      {sc.n === 0 ? (
        <p className="mute">沒有同時有高度（已知單位）與面積的焊墊</p>
      ) : (
        <>
          <p className="small" data-testid="scatter-sub">
            {[sc.derived ? "機台體積由面積×高度計算，相關性不具佐證意義" : Number.isFinite(sc.rHA) ? `體積與高度×面積的組內 r＝${fmt(sc.rHA, 3)}` : "", sc.disclosure].filter(Boolean).join("；")}
          </p>
          <Scatter xs={pts.map((p) => p[0])} ys={pts.map((p) => p[1])} hl={pts.map((_, i) => i >= sc.ok.length)} xLabel="面積 (%)" yLabel={`高度 (${METRICS.height.unit})`} label="高度與面積散佈圖" testid="scatter-ha-chart" ids={ids.map(([b, p]) => `${b} · ${p}`)} onPoint={props.onPad && ids.length === pts.length ? (i) => props.onPad!(ids[i][0], ids[i][1]) : undefined} pointHint="點一下開到這片板的這個焊墊" />
          <Legend>紅點是不良焊墊</Legend>
        </>
      )}
    </div>
  );
}

const FM_TONE: Record<string, string> = { 可能: "ng", 證據矛盾: "warn", 待確認: "warn", 未見跡象: "ok", 資料不足: "" };

/** 失效模式交叉比對：各失效模式的判定、支持與矛盾的證據 */
function FmCard(props: { fm: FailureMode[] }) {
  const act = props.fm.filter((m) => m.verdict === "可能" || m.verdict === "證據矛盾" || m.verdict === "待確認");
  const none = props.fm.filter((m) => m.verdict === "未見跡象"), lack = props.fm.filter((m) => m.verdict === "資料不足");
  return (
    <div className="card" data-testid="fm">
      <div className="card-head">
        <h2>失效模式交叉比對</h2>
      </div>
      {props.fm.length === 0 ? (
        <p className="mute">沒有可比對的失效模式</p>
      ) : (
        <>
          {act.length === 0 && <p className="mute">沒有任何失效模式出現證據</p>}
          {act.map((m) => (
            <details key={m.name} className="fm" data-verdict={m.verdict}>
              <summary>
                <span className={"pill " + FM_TONE[m.verdict]}>{m.verdict}</span> <b>{m.name}</b>
                {m.rules.length > 0 && <span className="mute small"> [{m.rules.join("、")}]</span>}
                <span className="mute small">
                  {m.dims.length ? `　支持面向：${m.dims.join("、")}` : ""}
                  {m.con ? `　矛盾 ${m.con} 項` : ""}
                </span>
              </summary>
              <p className="small">
                可能原因：{m.cause}
                {m.key ? `；必要面向：${m.key}` : ""}
              </p>
              <ul className="small">
                {m.evidence.map((e, i) => (
                  <li key={i}>
                    {e.ok ? "✓" : "✗"}（{e.kind}）<b>{e.d}</b>：{e.txt}
                    {e.ref.length ? ` #${e.ref.join("、#")}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          ))}
          <p className="mute small" data-testid="fm-rest">
            {none.length ? `未見跡象：${none.map((m) => m.name.split("（")[0]).join("、")}` : ""}
            {lack.length ? `${none.length ? "；" : ""}資料不足：${lack.map((m) => `${m.name.split("（")[0]}（${m.need}）`).join("、")}` : ""}
          </p>
        </>
      )}
    </div>
  );
}

/** 多視角診斷：統一滿寬板號 × 不良矩陣（板號為直列向下展開，附列／欄合計）、分層量測分布、製程因素與量測關聯 */
function DiagCards(props: { x: IssueExt["diag"]; sel: DiagSel; setSel: (d: DiagSel) => void; onBoard: (b: string) => void; spec?: { lsl?: unknown; usl?: unknown } | null; unit?: string; pfm?: StatsList["pfm"] | null }) {
  const { x, sel, pfm } = props;
  const pct = (c: DiagCell | null) => (c == null ? "" : c.rate == null ? "—" : `${fmt(c.rate * 100, 1)}%`);
  const tone = (c: DiagCell | null) => (c == null || c.rate == null ? "" : c.rate > 0.05 ? "hbad" : c.rate > 0 ? "hwarn" : "");
  const entLabel = (MATRIX_BY.find((m) => m[0] === x.matrixBy) || ["", ""])[1];
  const boardTotals = x.boards.map((_, bi) => {
    let bad = 0, n = 0;
    for (const r of x.matrix) {
      const c = r.cells[bi];
      if (c) { bad += c.bad; n += c.n; }
    }
    return { bad, n, rate: n > 0 ? bad / n : null };
  });
  const colTotals = x.matrix.map((r) => {
    let bad = 0, n = 0;
    for (const c of r.cells) {
      if (c) { bad += c.bad; n += c.n; }
    }
    return { bad, n, rate: n > 0 ? bad / n : null };
  });
  const sumBad = boardTotals.reduce((s, t) => s + t.bad, 0);
  const sumN = boardTotals.reduce((s, t) => s + t.n, 0);
  return (
    <>
      <div className="card" data-testid="diag-matrix">
        <div className="card-head">
          <h2>板號 × 不良矩陣</h2>
          <span className="charts">
            <Pick label="矩陣分組" value={sel.matrixBy} opts={MATRIX_BY} set={(v) => props.setSel({ ...sel, matrixBy: v })} />
          </span>
        </div>
        <p className="mute small" data-testid="diag-matrix-sub">
          {x.boardsTotal} 板 × {x.entitiesTotal} 個{entLabel}
          {x.boardsTotal > 40 || x.entitiesTotal > 25 ? "，只列前 40 板 × 25 個" : ""}；不良率＝不良焊墊／可判定焊墊
          {pfm ? ` · 全板不良率 ${(pfm.rate * 100).toFixed(2)}%（${pfm.totalD} / ${pfm.totalN}）` : ""}
        </p>
        <div className="scroll">
          <table className="dmx" aria-label={`板號與${entLabel}不良矩陣`} data-testid="pfm-tbl">
            <thead>
              <tr>
                <th>板號</th>
                <th className="num">不良／總數</th>
                <th className="num">不良率</th>
                {x.matrix.map((r) => (
                  <th key={r.label} scope="col" className="num">
                    {r.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {x.boards.map((b, bi) => {
                const bt = boardTotals[bi];
                return (
                  <tr key={b}>
                    <th scope="row">
                      <button type="button" className="link" onClick={() => props.onBoard(b)}>
                        {b}
                      </button>
                    </th>
                    <td className="num">{bt.bad}/{bt.n}</td>
                    <td className={"num " + (bt.rate != null && bt.rate > 0.05 ? "hbad" : bt.rate != null && bt.rate > 0 ? "hwarn" : "")}>
                      {bt.rate == null ? "—" : `${fmt(bt.rate * 100, 1)}%`}
                    </td>
                    {x.matrix.map((r) => {
                      const c = r.cells[bi] ?? null;
                      return (
                        <td key={r.label} className={"num " + tone(c)} title={c ? `不良 ${c.bad}／可判定 ${c.n}；缺量測 ${c.missing}、無適用規格 ${c.noSpec}` : "沒有量測列"}>
                          {pct(c)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="sum">
                <th scope="row">總計</th>
                <td className="num">{sumBad}/{sumN}</td>
                <td className="num">{sumN > 0 ? `${fmt((sumBad / sumN) * 100, 1)}%` : "—"}</td>
                {colTotals.map((ct, i) => (
                  <td key={x.matrix[i].label} className="num">
                    {ct.rate == null ? "—" : `${fmt(ct.rate * 100, 1)}%`}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <div className="vstack">
        <div className="card" data-testid="diag-box">
          <div className="card-head">
            <h2>分層量測分布</h2>
            <span className="charts">
              <Pick label="分層" value={sel.boxBy} opts={DIAG_BOX_BY} set={(v) => props.setSel({ ...sel, boxBy: v })} />
            </span>
          </div>
          <p className="mute small">
            排除 {x.missingBox} 筆（量測缺值 {x.missingMetric}
            {x.boxBy === "stroke" ? `、刮刀方向缺值 ${x.missingStroke}，不以奇偶板補值` : ""}）；鬚外點不代表不良
          </p>
          <Boxes labels={x.box.map((b) => b.label)} q={x.box.map((b) => [b.lo, b.q1, b.med, b.q3, b.hi])} lsl={specNum(props.spec, "lsl")} usl={specNum(props.spec, "usl")} yTitle={props.unit ? `量測值（${props.unit}）` : "量測值"} label="分層量測分布盒鬚圖" testid="diag-box-chart" />
          {(specNum(props.spec, "lsl") != null || specNum(props.spec, "usl") != null) && <Legend>紅虛線是規格上下限{props.unit ? `；單位 ${props.unit}` : ""}</Legend>}
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>分層</th>
                  <th className="num">焊墊</th>
                  <th className="num">板數</th>
                  <th className="num">中位數</th>
                  <th className="num">Q1–Q3</th>
                  <th className="num">鬚外點</th>
                </tr>
              </thead>
              <tbody>
                {x.box.map((b) => (
                  <tr key={b.label}>
                    <th scope="row">{b.label}</th>
                    <td className="num">{b.n}</td>
                    <td className="num">{b.boards}</td>
                    <td className="num">{fmt(b.med, 2)}</td>
                    <td className="num">
                      {fmt(b.q1, 2)}–{fmt(b.q3, 2)}
                    </td>
                    <td className="num">{b.out}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {x.boxTotal > 25 && <p className="mute small">只列前 25 層（共 {x.boxTotal} 層）</p>}
        </div>
        <div className="card" data-testid="diag-factor">
          <div className="card-head">
            <h2>製程因素與量測關聯</h2>
            <span className="charts">
              <Pick label="因素" value={sel.factor} opts={FACTORS} set={(v) => props.setSel({ ...sel, factor: v })} />
            </span>
          </div>
          <p className="mute small" data-testid="diag-factor-sub">
            每點是板 × 元件群組 × 實際因素值的量測平均；排除缺值 {x.missingFactor} 筆；{x.factorComparable ? "只呈現關聯，不推定因果" : "因素值不足兩種，無法比較"}
          </p>
          {x.factors.length > 0 ? (
            <Scatter xs={x.factors.map((p) => p.x)} ys={x.factors.map((p) => p.y)} xLabel={x.factorLabel} yLabel="量測平均" label="製程因素與量測關聯" testid="diag-factor-chart" />
          ) : (
            <p className="mute">資料裡沒有{x.factorLabel}欄位</p>
          )}
        </div>
      </div>
    </>
  );
}

const T2_DIMS: readonly [string, string][] = [
  ["area,height", "面積 + 高度"],
  ["volume,height", "體積 + 高度"],
  ["volume,area,height", "體積 + 面積 + 高度"],
];

/** 板序自相關（ACF）與偏自相關（PACF）：各板平均的序列，超出 95% 信賴帶的落後期標紅 */
/** 滑動 Ppk 的水準結論：先說幾個視窗低於 1.00／1.33，再說趨勢，避免全部不合格卻只寫「趨勢平穩」 */
function rollLevel(cpks: (number | null)[]) {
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

function AcfCard(props: { ext: ControlExt; label: string }) {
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
            {a.n} 片板，Ljung-Box Q＝{fmt(a.lbQ ?? NaN, 2)}（p {a.lbP != null && a.lbP < 0.001 ? "< 0.001" : `＝${fmt(a.lbP ?? NaN, 3)}`}）。
            {acfVerdict(a.lbP, a.sigLags)}
          </p>
          <h3 className="sub">ACF</h3>
          <Bars labels={labs} values={a.acf} band={a.ci95} lo={-1} hi={1} yTitle="自相關" label={`${props.label} 板序自相關`} testid="acf-bars" />
          <h3 className="sub">PACF</h3>
          <Bars labels={labs} values={a.pacf} band={a.ci95} lo={-1} hi={1} yTitle="偏自相關" label={`${props.label} 板序偏自相關`} testid="pacf-bars" />
          <Legend>虛線是 ±95% 信賴帶（±{fmt(a.ci95 ?? NaN, 3)}），紅色長條超出信賴帶</Legend>
        </>
      )}
    </div>
  );
}

/** 多變量 Hotelling T² 管制圖：各板平均的多個量測項目一起看，超過 UCL 的板標紅；全板計算，不隨元件範圍變動 */
function T2Card(props: { ext: ControlExt; dims: string; setDims: (d: string) => void; onBoard: (b: string) => void }) {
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
          <LineLimit labels={t.pts.map((p) => p.board)} values={t.pts.map((p) => p.T2)} limit={t.pts.map((p) => p.ucl)} limitLabel={`UCL ${fmt(t.pts.length ? t.pts[t.pts.length - 1].ucl : NaN)}`} flag={t.pts.map((p) => p.ooc)} yTitle="T²" label="Hotelling T² 各板統計量" testid="t2-chart" digits={2} onPoint={props.onBoard} link />
          <Legend>實線是各板 T²，虛線是 UCL，紅點超過 UCL；點一下開到「3 板與焊墊細節」</Legend>
        </>
      )}
    </div>
  );
}

function boardList(b: string[]) {
  return b.length > 10 ? `${b.slice(0, 10).join("、")} 等 ${b.length} 片` : b.join("、");
}

/** 管制圖：資料點、中心線、每點的上下界限（界限可能每板不同），判異點標紅 */
/** 管制圖點的提示：板號、數值、界限；判異點列出觸發的規則 */
function ctlTip(panel: ChartPanel, p: ChartPanel["pts"][number], rules?: RuleHit[]) {
  const val = panel.names ? `${panel.names[0]} ${fmt(p.v)}、${panel.names[1]} ${fmt(p.v2 ?? NaN)}` : `${fmt(p.v)}`;
  const lim = [Number.isFinite(p.ucl) ? `UCL ${fmt(p.ucl)}` : "", Number.isFinite(p.lcl) ? `LCL ${fmt(p.lcl)}` : ""].filter(Boolean).join("／");
  const hits = p.flagged ? (rules || []).filter((r) => r.boards.includes(p.lab)).map((r) => r.name) : [];
  return [p.lab, `${val}${panel.unit ? " " + panel.unit : ""}`, lim, p.flagged ? `判異${hits.length ? "：" + hits.join("、") : ""}` : ""].filter(Boolean).join("\n");
}

function ChartSvg(props: { panel: ChartPanel; testid: string; small?: boolean; onPoint?: (lab: string) => void; rules?: RuleHit[]; brush?: boolean }) {
  const { panel } = props;
  // 座標寬＝容器實際寬（docs/chart-standard.md S1）；左邊界要放得下「UCL 105.03」這類 12px 標字與直書單位
  const [svgRef, W] = useFitWidth(680);
  // 板序連動（標準 I4、I5）：放大時只畫範圍內的板；指到的板在同頁各圖畫同一條垂直參考線
  const link = useContext(LinkCtx);
  // 拖曳位置同時放在 ref：連續的移動事件可能比重畫早到，不能只讀 state
  const [drag, setDrag] = useState<{ a: number; b: number } | null>(null);
  const dragRef = useRef<{ a: number; b: number } | null>(null);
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
    const i0 = idxAt(a), i1 = idxAt(b);
    const o0 = link.order.get(pts[i0].lab), o1 = link.order.get(pts[i1].lab);
    if (o0 == null || o1 == null || o1 - o0 < 1) return;
    link.setRange([o0, o1]);
  };
  const brushProps = canBrush
    ? {
        onPointerDown: (e: RPointerEvent<SVGSVGElement>) => {
          if (e.button !== 0) return;
          const sx = toX(e.clientX);
          putDrag({ a: sx, b: sx });
          const el = e.currentTarget as Element & { setPointerCapture?: (id: number) => void };
          if (el.setPointerCapture && e.pointerId != null) { try { el.setPointerCapture(e.pointerId); } catch { /* 沒有指標可擷取（測試環境） */ } }
        },
        onPointerMove: (e: RPointerEvent<SVGSVGElement>) => { const dg = dragRef.current; if (dg) putDrag({ a: dg.a, b: toX(e.clientX) }); },
        onPointerUp: brushEnd,
        onPointerCancel: () => putDrag(null),
      }
    : {};

  const nFlag = pts.filter((p) => p.flagged).length;
  return (
    <svg ref={svgRef} className={"ctl" + (canBrush ? " brushable" : "")} viewBox={`0 0 ${W} ${H}`} role="img" data-testid={props.testid} data-points={pts.length} data-flagged={nFlag} data-w={W} aria-label={`${panel.title}：${pts.length} 點，判異 ${nFlag} 點`} {...brushProps}>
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
        return Number.isFinite(vv) ? (
          <circle
            key={p.lab + i}
            className={(p.flagged ? "flag" : "") + (props.onPoint ? " hit" : "") + (i === hov ? " on" : "")}
            cx={x(i)}
            cy={y(vv)}
            r={p.flagged ? 5 : pts.length <= 60 ? 3.5 : 2.5}
            data-lab={p.lab}
            data-tip={ctlTip(panel, p, props.rules)}
            onPointerEnter={link ? () => link.setLab(p.lab) : undefined}
            onPointerLeave={link ? () => link.setLab(null) : undefined}
            onClick={props.onPoint ? () => props.onPoint && props.onPoint(p.lab) : undefined}
          />
        ) : null;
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
            {l.t}
          </text>
        ))}
      </g>
      {panel.unit && <text x={13} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 13 ${(T + H - B) / 2})`}>{panel.unit}</text>}
    </svg>
  );
}

/** 板序放大列：放大時寫出目前範圍與「顯示全部」；沒放大時提示可以拖曳 */
function ZoomBar(props: { order: string[] }) {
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

function CapPanel(props: { item: ItemView }) {
  const c = props.item.cap;
  const stable = props.item.stable;
  return (
    <div className="card">
      <div className="card-head">
        <h2>製程能力</h2>
        {c && c.worst && <span className="mute small">取自最差群組 {c.worst}</span>}
      </div>
      {!c && <p className="mute">沒有規格，無法計算</p>}
      {c && (
        <>
          <table className="kv" aria-label="製程能力">
            <tbody>
              <tr>
                <th>Cpk</th>
                <td className={"num cpk " + cpkBand(c.cpk)} data-testid="cap-cpk">
                  {fmt(c.cpk)}
                  {Number.isFinite(c.ci[0]) && <span className="mute small">（95% 信賴區間 {fmt(c.ci[0])}–{fmt(c.ci[1])}）</span>}
                </td>
              </tr>
              <tr>
                <th>Cp</th>
                <td className="num">{fmt(c.cp)}</td>
              </tr>
              <tr>
                <th>Ppk</th>
                <td className="num" data-testid="cap-ppk">
                  {fmt(c.ppk)}
                </td>
              </tr>
              <tr>
                <th>Pp</th>
                <td className="num">{fmt(c.pp)}</td>
              </tr>
              <tr>
                <th>實際超規 PPM</th>
                <td className="num">{fmtInt(c.ppmObs)}</td>
              </tr>
              <tr>
                <th>預估超規 PPM（常態）</th>
                <td className="num">{fmtInt(c.ppmExp)}</td>
              </tr>
              <tr>
                <th>樣本</th>
                <td className="num">
                  {fmtInt(c.n)} 筆焊墊{Number.isFinite(c.boards) ? `、${fmtInt(c.boards)} 片板` : ""}
                </td>
              </tr>
            </tbody>
          </table>
          {c.reason && <p className="note">{c.reason}</p>}
          <p className="small" data-testid="stable">
            管制狀態：{stable == null ? "無法判定" : stable ? "穩定（X̄ 圖判異規則未觸發）" : "不穩定（X̄ 圖有判異點），能力數字僅供參考"}
          </p>
        </>
      )}
      {props.item.unitMismatch && <p className="note">規格與量測值相差過大，可能單位不一致</p>}
    </div>
  );
}

function CapGroupTable(props: { item: ItemView; onGroup: (g: string) => void }) {
  const c = props.item.cap;
  if (!c || c.groups.length <= 1) return null;
  return (
    <div className="card" data-testid="cap-groups">
      <div className="card-head">
        <h2>各元件群組能力</h2>
        <span className="mute small">{c.groups.length} 個群組</span>
      </div>
      <div className="scroll">
        <table aria-label="各元件群組能力">
          <thead>
            <tr>
              <th>元件群組</th>
              <th className="num">n</th>
              <th className="num">Cpk</th>
              <th className="num">Ppk</th>
              <th className="num">超規 PPM</th>
            </tr>
          </thead>
          <tbody>
            {c.groups.map((g) => (
              <tr key={g.g}>
                <th scope="row">
                  <button type="button" className="link" onClick={() => props.onGroup(g.g)}>
                    {g.g}
                  </button>
                </th>
                <td className="num">{fmtInt(g.n)}</td>
                <td className={"num cpk " + cpkBand(g.cpk)}>{fmt(g.cpk)}</td>
                <td className="num">{fmt(g.ppk ?? NaN)}</td>
                <td className="num">{fmtInt(g.ppmObs ?? NaN)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DistPanel(props: { item: ItemView; bins?: BinsOf; onBoardPad?: (board: string, pad: string) => void }) {
  const d = props.item.dist;
  // 點長條列出落在這個區間的量測列（標準 I11）；換項目或範圍（分箱改變）就收起
  const binKey = `${props.item.metric}|${d.n}|${d.bins.length}|${d.bins[0] ? d.bins[0].lo : ""}`;
  const [pickBin, setPickBin] = useState<{ key: string; i: number } | null>(null);
  const binSel = pickBin && pickBin.key === binKey ? pickBin.i : null;
  const { value: binRes, pending: binWait } = useCalc("computeBinRows", props.bins ? [props.bins.run] : [], binSel != null && props.bins ? [props.bins.scope, props.bins.pick, binSel] : null);
  const toggleBin = (i: number) => setPickBin(binSel === i ? null : { key: binKey, i });
  // 換項目或範圍時清掉選取；不清的話切回原項目，舊的區間清單會自己重開（#277 code-review）
  useEffect(() => {
    setPickBin((p) => (p && p.key !== binKey ? null : p));
  }, [binKey]);
  // 直方圖：座標寬＝容器寬（S1）；加橫軸數值與縱軸筆數刻度（A6）；規格線名稱寫在上緣，不與刻度擠在一起
  const [svgRef, W] = useFitWidth(420);
  const H = 240, L = 50, R = 14, T = 22, B = 30;
  const bins = d.bins;
  const first = bins[0], lastBin = bins[bins.length - 1];
  const sp = d.spec;
  const lsl = sp && typeof sp.lsl === "number" ? sp.lsl : NaN, usl = sp && typeof sp.usl === "number" ? sp.usl : NaN, tgt = sp && typeof sp.tgt === "number" ? sp.tgt : NaN;
  let x0 = first ? first.lo : 0, x1 = lastBin ? lastBin.hi : 1;
  const span = x1 - x0 || 1;
  for (const v of [lsl, usl]) if (Number.isFinite(v) && v > x0 - span && v < x1 + span) { x0 = Math.min(x0, v); x1 = Math.max(x1, v); }
  const ymax = Math.max(1, ...bins.map((b) => b.count), ...d.curve.map((c) => c.y));
  const x = (v: number) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / ymax) * (H - T - B);
  // 規格線名稱寫在上緣；目標名稱和 LSL／USL 名稱（依實際對齊方式算外框）間距 < 6px 時改寫在線右側的繪圖區內，不互相壓字（T4）
  const tagAnchor = (v: number) => (x(v) < L + 40 ? "start" : x(v) > W - R - 40 ? "end" : "middle");
  const tagBox = (v: number, name: string) => {
    const tw = textWidth(`${name} ${fmt(v, 1)}`), an = tagAnchor(v), a = an === "start" ? x(v) : an === "end" ? x(v) - tw : x(v) - tw / 2;
    return [a, a + tw] as const;
  };
  const shown = (v: number) => Number.isFinite(v) && v >= x0 && v <= x1;
  const near = (a: number, an: string, b: number, bn: string) => {
    if (!shown(a) || !shown(b)) return false;
    const p = tagBox(a, an), q = tagBox(b, bn);
    return p[0] < q[1] + 6 && q[0] < p[1] + 6;
  };
  const tgtLow = near(tgt, "目標", lsl, "LSL") || near(tgt, "目標", usl, "USL");
  const vline = (v: number, cls: string, name: string, low = false) =>
    shown(v) ? (
      <g className={cls}>
        <line x1={x(v)} x2={x(v)} y1={T} y2={H - B} />
        <text x={low ? x(v) + 4 : x(v)} y={low ? T + 12 : T - 6} textAnchor={low ? "start" : tagAnchor(v)}>
          {`${name} ${fmt(v, 1)}`}
        </text>
      </g>
    ) : null;
  const xt = niceTicks(x0, x1, Math.max(3, Math.min(8, Math.round((W - L - R) / 90))));
  const yt = niceTicks(0, ymax, yTickN(H - T - B));
  const normalNote = Number.isFinite(d.adP) ? (d.adP < 0.05 ? "偏離常態（AD p < 0.05）" : "未偏離常態（AD p ≥ 0.05）") : "樣本不足，無法檢定";
  // 與常態機率圖同一條件：多個元件群組且群組間差異明顯時，常態檢定看的是混合分布
  const mixed = props.item.groups.length > 1 && props.item.eta2 >= 0.06;
  return (
    <div className="card">
      <div className="card-head">
        <h2>分佈與常態檢定</h2>
        <span className="mute small">{fmtInt(d.n)} 筆</span>
      </div>
      {bins.length === 0 ? (
        <p className="mute">沒有資料</p>
      ) : (
        <svg ref={svgRef} className="hist" viewBox={`0 0 ${W} ${H}`} role={props.bins ? "group" : "img"} data-testid="hist" data-w={W} aria-label={`直方圖：${d.n} 筆，平均 ${fmt(d.mean)}`}>
          {yt.ticks.filter((v) => Number.isInteger(v)).map((v) => (
            <g key={"y" + v}>
              <line className="grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
              <text x={L - 5} y={y(v) + 4} textAnchor="end">{fmtInt(v)}</text>
            </g>
          ))}
          <text x={13} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 13 ${(T + H - B) / 2})`}>筆數</text>
          {bins.map((b, i) => (
            <rect
              key={i}
              x={x(b.lo) + 1}
              width={Math.max(0, x(b.hi) - x(b.lo) - 2)}
              y={y(b.count)}
              height={H - B - y(b.count)}
              className={(props.bins && b.count ? "hit" : "") + (binSel === i ? " on" : "")}
              data-i={i}
              data-tip={`${fmt(b.lo, 1)}–${fmt(b.hi, 1)}\n${fmtInt(b.count)} 筆${props.bins && b.count ? "\n點一下列出這些焊墊" : ""}`}
              tabIndex={props.bins && b.count ? 0 : undefined}
              role={props.bins && b.count ? "button" : undefined}
              aria-label={props.bins && b.count ? `${fmt(b.lo, 1)}–${fmt(b.hi, 1)}，${fmtInt(b.count)} 筆，列出這些焊墊` : undefined}
              aria-pressed={props.bins && b.count ? binSel === i : undefined}
              onClick={props.bins && b.count ? () => toggleBin(i) : undefined}
              onKeyDown={props.bins && b.count ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleBin(i); } } : undefined}
            />
          ))}
          <line className="axis" x1={L} x2={W - R} y1={H - B} y2={H - B} />
          {xt.ticks.map((v) => (
            <text key={"x" + v} x={x(v)} y={H - B + 16} textAnchor="middle">{fmt(v, xt.digits)}</text>
          ))}
          {d.curve.length > 1 && <polyline className="curve" points={d.curve.map((c) => `${x(c.x).toFixed(1)},${y(c.y).toFixed(1)}`).join(" ")} />}
          {vline(lsl, "spec", "LSL")}
          {vline(usl, "spec", "USL")}
          {vline(tgt, "tgt", "目標", tgtLow)}
        </svg>
      )}
      {binWait && !binRes && <p className="mute small" role="status">計算這個區間的焊墊中…</p>}
      {binRes && (
        <div className="binlist" data-testid="hist-bin">
          <p className="zoombar small">
            <span>
              {fmt(binRes.lo, 1)}–{fmt(binRes.hi, 1)} {props.item.unit}：{fmtInt(binRes.total)} 筆{binRes.total > binRes.rows.length ? `，依數值列出前 ${binRes.rows.length} 筆` : "，依數值排序"}
            </span>
            <button type="button" className="link" onClick={() => setPickBin(null)}>
              收起
            </button>
          </p>
          <div className="scroll">
            <table aria-label="直方圖區間內的量測">
              <thead>
                <tr>
                  <th>板號</th>
                  <th>焊墊</th>
                  <th>元件群組</th>
                  <th className="num">{props.item.label}</th>
                </tr>
              </thead>
              <tbody>
                {binRes.rows.map((r, k) => (
                  <tr key={r.board + "|" + r.pad + "|" + k}>
                    <td>{r.board}</td>
                    <td>
                      {props.onBoardPad ? (
                        <button type="button" className="link" onClick={() => props.onBoardPad && props.onBoardPad(r.board, r.pad)}>
                          {r.pad}
                        </button>
                      ) : (
                        r.pad
                      )}
                    </td>
                    <td>{r.group}</td>
                    <td className="num">{fmt(r.v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="small" data-testid="normal">
        常態檢定：{normalNote}
        {mixed ? `；目前含 ${props.item.groups.length} 個元件群組，分布是混在一起的，常態與否不具意義，請改選單一群組再看` : ""}
      </p>
      <p className="mute small">橫軸單位 {props.item.unit}；長條是筆數，曲線是常態近似</p>
      <dl className="stats">
        <dt>平均</dt>
        <dd>{fmt(d.mean)}</dd>
        <dt>σ</dt>
        <dd>{fmt(d.sd)}</dd>
        <dt>偏態</dt>
        <dd>{fmt(d.skew)}</dd>
        <dt>峰態</dt>
        <dd>{fmt(d.kurt)}</dd>
        <dt>AD A²</dt>
        <dd>
          {fmt(d.adA, 3)}（p {fmt(d.adP, 3)}）
        </dd>
        <dt>Shapiro-Wilk W</dt>
        <dd>
          {fmt(d.swW, 3)}（p {fmt(d.swP, 3)}）
        </dd>
      </dl>
    </div>
  );
}

function GroupPanel(props: { item: ItemView; onGroup: (g: string) => void }) {
  const { item } = props;
  const g = item.groups;
  if (g.length < 2) {
    return (
      <div className="card">
        <div className="card-head">
          <h2>各元件群組比較</h2>
        </div>
        <p className="mute">範圍內只有一個元件群組{g[0] ? `（${g[0].g}）` : ""}</p>
      </div>
    );
  }
  let lo = Infinity, hi = -Infinity;
  for (const r of g) { lo = Math.min(lo, r.mean - r.sd); hi = Math.max(hi, r.mean + r.sd); }
  if (!(hi > lo)) { hi = lo + 1; }
  const pos = (v: number) => `${(((v - lo) / (hi - lo)) * 100).toFixed(1)}%`;
  return (
    <div className="card">
      <div className="card-head">
        <h2>各元件群組比較</h2>
        <span className="mute small" data-testid="eta2">
          群組間差異占總變異 {Number.isFinite(item.eta2) ? `${fmt(item.eta2 * 100, 1)} %` : "—"}（η²）
        </span>
      </div>
      <ul className="gbars" aria-label="各元件群組平均與標準差">
        {g.map((r) => (
          <li key={r.g}>
            <button type="button" className="link" onClick={() => props.onGroup(r.g)}>
              {r.g}
            </button>
            <span className="track">
              <span className="whisk" style={{ left: pos(r.mean - r.sd), width: `calc(${pos(r.mean + r.sd)} - ${pos(r.mean - r.sd)})` }} />
              <span className="mdot" style={{ left: pos(r.mean) }} />
            </span>
            <span className="num small">
              {fmt(r.mean, 1)} ± {fmt(r.sd, 1)}
              <span className="mute">（n={fmtInt(r.n)}）</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="legend">點為平均，橫線為 ±1σ，單位 {item.unit}</p>
    </div>
  );
}

/* ── 第 3 層「細節」 ─────────────────────────────────────────── */

function DetailPage(props: {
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
            取消選取 {d.pad.key}
          </button>
        )}
      </div>

      <div className="two wide-first">
        <BoardMap detail={d} layout={props.layout} onSpot={props.setSpot} mode={props.mode} setMode={props.setMode} />
        <PadCard detail={d} />
      </div>

      <Sim3dCard run={props.run} scope={props.scope} metric={d.metric} board={d.board ?? null} link={{ level: d.map.level, key: d.pad ? d.pad.key : null, onPick: props.setSpot }} />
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
  const fill = (p: MapPoint) => (p.t < 0 ? `color-mix(in srgb, var(--lo) ${Math.round(-p.t * 100)}%, var(--panel))` : `color-mix(in srgb, var(--hi) ${Math.round(p.t * 100)}%, var(--panel))`);
  const sel = d.pad ? d.pad.key : null;
  const nBad = points.filter((p) => p.bad).length;
  // 失效模式篩選（標準 I7）：其他位置淡化，留著看相對位置
  const modes = d.map.modes, modeLabel = new Map(modes.map((m) => [m.code, m.label]));
  const mode = props.mode ?? null, nMode = mode ? points.filter((p) => p.codes.includes(mode)).length : 0;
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
      <svg ref={mv.svgRef} className={"bmap" + (mv.view.s > 1 ? " zoomed" : "")} viewBox={mv.viewBox} role="group" data-testid="bmap" data-points={points.length} data-bad={nBad} data-zoom={mv.view.s.toFixed(2)} aria-label={`${title}：${points.length} 個位置，${nBad} 個有不良`} {...mv.handlers}>
        <rect className="board" x={1} y={1} width={W - 2} height={H - 2} rx={6} />
        {bg && shapes && (
          <g className="gerber" data-testid="bmap-gerber" data-pads={shapes.pads.length} aria-hidden="true">
            {bg.outline && <path className="edge" d={bg.outline} />}
            <path className="pads" d={bg.pads} />
          </g>
        )}
        {points.map((p) => {
          const w = Math.max(p.w * k * 1.6, 6), h = Math.max(p.d * k * 1.6, 6);
          const cls = "spot" + (shapes ? " geo" : "") + (p.bad ? " bad" : "") + (sel === p.key ? " on" : "") + (mode && !p.codes.includes(mode) ? " dim" : "");
          const tip = `${p.key}（${p.group}）\n${d.label} ${fmt(p.v, 1)} ${d.unit}\n比目標${p.v >= d.map.tgt ? "高" : "低"} ${fmt(Math.abs(p.v - d.map.tgt), 1)}${p.bad ? (d.board ? "\n這片板在此判為不良" : `\n${d.map.nBoards} 片板中有 ${p.badBoards} 片在此判為不良`) : ""}${p.codes.length ? `\n失效模式：${p.codes.map((c) => modeLabel.get(c) ?? c).join("、")}` : ""}`;
          // 鍵盤與讀屏器也能選位置：Tab 移到方塊、Enter／空白鍵選取（健檢 M14）
          const a11y = {
            tabIndex: 0,
            role: "button",
            "aria-label": `${p.key}（${p.group}）${d.label} ${fmt(p.v, 1)} ${d.unit}${p.bad ? "，有不良" : ""}`,
            "aria-pressed": sel === p.key,
            onKeyDown: (e: RKeyboardEvent<SVGElement>) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                props.onSpot(p.key);
              }
            },
          } as const;
          const own = real ? real.refs[p.key] : undefined;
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
        每個方塊是一個{level === "comp" ? "元件" : "焊墊"}，放在板上的實際位置（上方為板的 Y 軸正向）。顏色是{d.board ? "這片板" : "各板平均"}的{d.label}和目標差多少：越藍越低、越橘越高，接近底色表示接近目標。
        紅框表示{d.board ? "這片板在此位置判為不良" : `至少一片板在此位置判為不良（滑鼠移上去或點一下，看 ${d.map.nBoards} 片中有幾片）`}，所以平均接近目標的位置也可能有紅框。點一下方塊看右側的單一焊墊數值。
        {shapes && `底圖是板面圖檔的 ${shapes.pads.length.toLocaleString("zh-Hant")} 個焊墊${level === "comp" ? `；放大到 ${REAL_PAD_ZOOM} 倍以上，元件改以自己的實際焊墊上色，同一顆元件的焊墊同色（座標檔只有元件位置，分不出是哪一腳）` : ""}。`}
      </p>
      <p className="legend">
        <span className="sw lo" /> ≤ {fmt(d.map.tgt - d.map.span * 0.6, 1)}（偏低） <span className="sw mid" /> 目標 {fmt(d.map.tgt, 1)} <span className="sw hi" /> ≥ {fmt(d.map.tgt + d.map.span * 0.6, 1)}（偏高）{" "}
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
        <h2>{p ? `${p.level === "comp" ? "元件" : "焊墊"} ${p.key}` : "單一焊墊"}</h2>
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
  const what = d.pad ? `${d.pad.key} 在各板` : d.board ? d.board : "範圍內全部";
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
                  <button type="button" className="link" onClick={() => props.onSpot(d.map.level === "comp" ? r.comp || r.pad : r.pad)}>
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

/* ── 第 4 層「關聯分析」 ─────────────────────────────────────── */

const XV_LABEL: Record<string, string> = { ok: "一致", warn: "注意", ng: "異常", na: "不適用" };

function RelationsPage(props: { big: boolean; rel: RelationsView; metrics: MetricSummary[]; setMetric: (m: string) => void; issx: IssueExt | null; deep: DeepExt | null; deepSel: DeepSel; setDeepSel: (s: DeepSel) => void; onPad?: (board: string | null, pad: string) => void }) {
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
                  <td>{f.reason ? <span className="mute">無法比較</span> : f.p < 0.05 ? <span className="badge">差異顯著（p &lt; 0.05）</span> : <span className="mute">未達顯著</span>}</td>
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
      {props.deep && <DeepCards big={props.big} x={props.deep} sel={props.deepSel} setSel={props.setDeepSel} onPad={props.onPad} />}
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
      <p className="legend">皮爾森相關係數 r，−1 到 1</p>
    </div>
  );
}

/** 板面位置有顯著差異、同時元件群組間差異也明顯時，位置效應多半是「哪種元件放在哪裡」造成的，提醒讀者改看單一群組 */
function posConfound(rel: RelationsView) {
  const pos = rel.factors.filter((f) => f.key.startsWith("pos") && !f.reason && f.p < 0.05);
  const g = (rel.variance.layers ?? []).find((l) => l.label.startsWith("元件群組"));
  if (!pos.length || !g || !(g.pct >= 6)) return "";
  return `板面位置的差異可能來自不同元件群組擺在不同位置（元件群組間占總變異 ${fmt(g.pct, 1)} %），不一定是刮刀或板面造成；下方「板面 X／Y 剖面」同理。請把分析範圍縮到單一元件群組再判斷。`;
}

function VarianceCard(props: { rel: RelationsView }) {
  const v = props.rel.variance;
  const layers = v.layers ?? [];
  return (
    <div className="card">
      <div className="card-head">
        <h2>變異來源分解（{props.rel.label}）</h2>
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
                <span>{l.label}</span>
                <span className="num">{fmt(l.pct, 1)} %</span>
              </li>
            ))}
          </ul>
          {v.dominant && <p className="small">最大來源：{v.dominant.label}</p>}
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

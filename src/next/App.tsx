/* 展示層：外框、分析順序列、追溯資訊列、分析範圍列、產品導覽，以及「載入資料」到「比較與報告」七頁。
   畫面只讀資料接口（engine）算好的結果，不自己算統計。 */
import { useState, useRef, useMemo, useEffect } from "react";
import type { ChangeEvent } from "react";
import { withQty, checkTrace, stencilOf, traceFromRecord, traceLine } from "../app/trace.mts";
import type { TraceInfo } from "../app/trace.mts";
import type { ChartKind } from "../app/item.mts";
import { isChartKind } from "../app/item.mts";
import type { Run, Scope, NonNormalMode, AoiRow, GrrData, AiEntry } from "./engine.mjs";
import { runFacts, hasSubBoards, spotOfPad, slowError, WORKER_MIN_ROWS, prepareIssues, withStencil, layoutSummary, withPartSpec, aiSetup, runsFromShare, viewFromShare, shareSnapshotNoteOf, doeSampleRun, runFromFile, withPreservedCfg, renameRun, sampleRuns } from "./engine.mjs";
import type { DeepSel } from "./deep.tsx";
import { ChartTip } from "./charts.tsx";
import type { Opened, SavedSpec } from "./cloud.mts";
import { defaultSpec, specNoteOf, openShare } from "./cloud.mts";
import { UploadModal, SpecModal } from "./records-manage.tsx";
import { SettingsModal } from "./settings.tsx";
import { StencilModal } from "./stencil.tsx";
import { RecordsModal } from "./records.tsx";
import { ColumnMapModal } from "./column-map.tsx";
import { ErrorBoundary, ErrorCard } from "./error-boundary.tsx";
import { useCalcs, CalcNote, CalcCard } from "./use-calc.tsx";
import { errText } from "../app/format.mts";
import { NO_META, MAX_RUNS, withThk, placeNote, fileNeed, missingOf, ON_SITE } from "./run-state.ts";
import type { RunMeta, FileAsk, FileOpt, LocalPlace } from "./run-state.ts";
import type { DiagSel } from "./diag-cards.tsx";
import { ItemPage } from "./item-page.tsx";
import type { BinsOf } from "./item-page.tsx";
import { LoadPage } from "./load-page.tsx";
import { ScopeBar } from "./scope-bar.tsx";
import { OverviewPage } from "./overview-page.tsx";
import { DetailPage } from "./detail-page.tsx";
import { RelationsPage } from "./relations-page.tsx";
import { Sim3dPage } from "./sim3d.tsx";
import { ReportPage } from "./report-page.tsx";
import { parseRoute, formatRoute } from "./route.mts";
import type { Layer } from "./route.mts";
import { AUTH_EXPIRED_EVENT, loginUrlFor } from "../infra/record-api.mjs";

const LAYERS: readonly { key: Layer; label: string }[] = [
  { key: "load", label: "載入資料" },
  { key: "l1", label: "1 總覽" },
  { key: "l2", label: "2 單項分析" },
  { key: "l3", label: "3 板與焊墊細節" },
  { key: "l4", label: "4 關聯分析" },
  { key: "sim3d", label: "3D 錫膏模擬" },
  { key: "report", label: "比較與報告" },
];

export function App() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [runId, setRunId] = useState<number | null>(null);
  const [meta, setMeta] = useState<Record<number, RunMeta>>({});
  const [started, setStarted] = useState(false);
  // F02：hash 路由還原檢視狀態；重新整理後資料需重載，原頁先記在 pendingLayer，開始分析時回到該頁
  const [initialRoute] = useState(() => (typeof location === "undefined" ? null : parseRoute(location.hash)));
  const pendingLayer = useRef<Layer | null>(initialRoute && initialRoute.layer !== "load" ? initialRoute.layer : null);
  const [layer, setLayer] = useState<Layer>("load");
  const [scope, setScope] = useState<Scope>(initialRoute ? { group: initialRoute.group, comp: initialRoute.comp, from: initialRoute.from, to: initialRoute.to } : { group: "ALL", comp: null, from: 1, to: 0 });
  // F03：登入失效（401）時顯示重新登入出路，不卡在錯誤文字
  const [authExpired, setAuthExpired] = useState(false);
  useEffect(() => {
    if (!ON_SITE || typeof window === "undefined") return;
    const on = () => setAuthExpired(true);
    window.addEventListener(AUTH_EXPIRED_EVENT, on);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, on);
  }, []);
  const [loadError, setLoadError] = useState("");
  // F07：分享連結是快照；揭露綁該回合，切到別的回合就不顯示
  const [shareNote, setShareNote] = useState<{ runId: number; text: string } | null>(null);
  const [fileAsk, setFileAsk] = useState<FileAsk | null>(null);
  /** 手動欄位對應：replaceId 是要重新讀取的本機回合；null 表示檔案還沒讀進來 */
  const [colMap, setColMap] = useState<{ name: string; bytes: Uint8Array; opt: FileOpt; place: LocalPlace | null; replaceId: number | null; why: string } | null>(null);
  const [metric, setMetric] = useState(initialRoute ? initialRoute.metric : "volume");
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
  const [detectRetry, setDetectRetry] = useState(0);
  const detectKey = run && started ? `${run.id}|${scope.from}-${scope.to}|${JSON.stringify(run.cfg)}|${run.heightUnit || ""}|${detectRetry}` : "";
  const [detectReady, setDetectReady] = useState("");
  const [detectErr, setDetectErr] = useState<{ key: string; why: unknown } | null>(null);
  const detectFailed = !!detectErr && detectKey !== "" && detectErr.key === detectKey;
  const [detectStage, setDetectStage] = useState("");
  const detectPending = !!run && started && run.rows.length > WORKER_MIN_ROWS && detectReady !== detectKey && !detectFailed;
  useEffect(() => {
    if (!run || !started || run.rows.length <= WORKER_MIN_ROWS) return;
    let alive = true;
    setDetectStage("");
    setDetectErr(null); // 重新偵測就收掉上一次的逾時說明，否則回到同一範圍算好了仍擋住各頁
    prepareIssues(run, scope, (i, n, t) => { if (alive) setDetectStage(`${i}/${n}：${t}`); })
      // B18：timeout 不進同步計算（會凍結畫面），由使用者選重試或仍要計算；fallback（背景不可用）才走同步
      .then((via) => { if (!alive || via === "stale") return; if (via === "timeout") setDetectErr({ key: detectKey, why: slowError("背景問題偵測") }); else setDetectReady(detectKey); })
      .catch((e) => { if (alive) setDetectErr({ key: detectKey, why: e }); });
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
  // 偵測逾時就先不算各頁：各頁也要用問題清單，會在背景從頭再偵測一次、再逾時一次
  const on = !!run && started && !detectPending && !detectFailed;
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
    if (!pendingLayer.current) {
      setScope({ group: "ALL", comp: null, from: 1, to: 0 });
      setMetric("volume");
    }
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
  // F05：GRR 比照 AOI 綁 run.id，切回合不串上一回合的重複量測資料
  const [grrMap, setGrrMap] = useState<Record<number, GrrData | null>>({});
  const [aiMap, setAiMap] = useState<Record<number, AiEntry>>({});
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
        setShareNote({ runId: list[0].id, text: shareSnapshotNoteOf(d) });
        // 還原分享當時選的項目、元件範圍與板序；資料裡已沒有的群組或元件不套用
        const v = viewFromShare(d, list[0]);
        if (v.metric) setMetric(v.metric);
        setScope({ group: v.group, comp: v.comp, from: v.from, to: v.to });
        pendingLayer.current = null;
        // B1：分享內容無規格（specSrc 已正規化為 none）不得直接進分析以示範規格誤判，停在載入頁套用規格
        if (list[0].cfg.specSrc === "none") {
          setStarted(false);
          setLayer("load");
          setLoadError("分享內容沒有規格，不能直接判定，這裡也無法補上；請向分享者索取套用料號規格後重新建立的連結");
        } else {
          setStarted(true);
          setLayer("l1");
        }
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
    pendingLayer.current = null;
    // F02：換頁寫入歷史，瀏覽器返回/前進可還原（範圍/項目變化只 replace，不灌爆歷史）
    if (typeof history !== "undefined" && typeof location !== "undefined") {
      const hash = formatRoute({ layer: l, metric, group: scope.group, comp: scope.comp, from: scope.from, to: scope.to });
      if (location.hash !== hash) history.pushState(null, "", hash);
    }
    setLayer(l);
  }

  // F02：目前頁面/項目/範圍同步到 hash（重新整理後可還原）；pending 還原完成前不覆寫原 hash
  useEffect(() => {
    if (typeof history === "undefined" || typeof location === "undefined") return;
    if (pendingLayer.current && !started) return;
    const hash = formatRoute({ layer, metric, group: scope.group, comp: scope.comp, from: scope.from, to: scope.to });
    if (location.hash !== hash) history.replaceState(null, "", location.pathname + location.search + hash);
  }, [layer, metric, scope, started]);

  // F02：返回/前進還原路由的頁面與範圍；尚未開始分析時記為 pending
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPop = () => {
      const r = parseRoute(location.hash);
      if (!r) return;
      setMetric(r.metric);
      setScope({ group: r.group, comp: r.comp, from: r.from, to: r.to });
      if (started || r.layer === "load") { pendingLayer.current = null; setLayer(r.layer); }
      else { pendingLayer.current = r.layer; setLayer("load"); }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [started]);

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

      {authExpired && ON_SITE && (
        <div className="card" role="alert">
          <p>登入已失效，雲端資料無法讀寫。目前畫面仍保留；重新登入後回到此頁，未存入雲端的本機資料需重新載入。</p>
          <p><a className="btn" href={typeof location === "undefined" ? "/__login" : loginUrlFor(location.pathname, location.search, location.hash)}>重新登入</a></p>
        </div>
      )}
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
                const pending = pendingLayer.current;
                pendingLayer.current = null;
                if (pending && run && facts) {
                  const group = scope.group === "ALL" || facts.groups.includes(scope.group) ? scope.group : "ALL";
                  let comp = group === scope.group ? scope.comp : null;
                  if (comp) {
                    try {
                      const a = JSON.parse(comp) as unknown[];
                      if (!Array.isArray(a) || a[1] !== "comp" || !run.rows.some((r) => String(r.comp ?? "") === String(a[2]) && String(r.figure ?? "") === String(a[0] ?? ""))) comp = null;
                    } catch { comp = null; }
                  }
                  const from = Math.min(Math.max(1, scope.from), Math.max(1, facts.boards.length));
                  const to = scope.to > 0 ? Math.min(Math.max(from, scope.to), facts.boards.length) : 0;
                  setScope({ group, comp, from, to });
                  setLayer(pending);
                } else setLayer("l1");
              }}
            />
          )}
          {layer !== "load" && run && detectPending && (
            <div className="card" role="status" aria-live="polite">
              <p>正在偵測問題（{run.rows.length.toLocaleString("zh-Hant")} 筆，背景計算）{detectStage ? ` ${detectStage}` : ""}…</p>
            </div>
          )}
          {layer !== "load" && run && detectFailed && (
            <div data-testid="detect-timeout">
              <ErrorCard what="問題偵測" error={detectErr.why} keep="已載入的資料仍保留；也可以回到「載入資料」。" onRetry={() => setDetectRetry((n) => n + 1)} />
            </div>
          )}
          {layer !== "load" && run && calcErr != null && (
            <ErrorCard what={LAYERS.find((l) => l.key === layer)?.label || "分析"} error={calcErr} keep="已載入的資料仍保留，可以重試、換頁或回到「載入資料」。" onRetry={() => setCalcRetry((n) => n + 1)} />
          )}
          {layer !== "load" && run && shareNote && shareNote.runId === run.id && (
            <div className="card" role="status" aria-live="polite" data-testid="share-snapshot-note">
              <p>{shareNote.text}</p>
            </div>
          )}
          {layer !== "load" && run && started && calcErr == null && <ScopeBar run={run} scope={scope} setScope={setScope} view={view} />}
          {layer !== "load" && run && calc.pending && (view ? <CalcNote /> : <CalcCard rows={run.rows.length} />)}
          {/* F04：計算中舊結果 inert（不可點/不可聚焦）+ pointer-events:none，避免在舊範圍結果上操作 */}
          {layer !== "load" && run && view && (
            <div className={"calc-body" + (calc.pending ? " busy" : "")} aria-busy={calc.pending} inert={calc.pending}>
              {layer === "l1" && (
                <OverviewPage
                  view={view}
                  onGroup={(g, m) => {
                    setMetric(m);
                    pickGroup(g, "l2");
                  }}
                  onMetric={pickMetric}
                  onRelate={() => go("l4")}
                  onEvidence={(t) => {
                    if (t.metric) setMetric(t.metric);
                    if (t.chart && isChartKind(t.chart)) setChart(t.chart);
                    if (t.group) setScope((s) => ({ ...s, group: t.group!, comp: null }));
                    if (t.layer === "l2" && t.pad) setPad(t.pad);
                    if (t.layer === "l3") { if (t.board) setBoard(t.board); setSpot(t.pad && spotOfPad(run, scope, t.metric || metric, t.pad, t.board)); }
                    go(t.layer);
                  }}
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
                  panel={hasSubBoards(run)}
                  onPad={(k) => {
                    setSpot(spotOfPad(run, scope, metric, k));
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
                <DetailPage layout={run.layout} run={run} scope={scope} detail={detail} metrics={view.overview.metrics} setMetric={setMetric} setBoard={setBoard} setSpot={setSpot} mode={mode} setMode={setMode} issx={issx} diagSel={diagSel} setDiagSel={setDiagSel} stats={stats} onOpen3d={() => go("sim3d")} />
              )}
              {layer === "l4" && relations && <RelationsPage big={run.rows.length > WORKER_MIN_ROWS} rel={relations} metrics={view.overview.metrics} setMetric={setMetric} issx={issx} deep={deep} deepSel={deepSel} setDeepSel={setDeepSel} panel={hasSubBoards(run)} onPad={(b, p) => { setBoard(b); setSpot(b ? p : spotOfPad(run, scope, "volume", p)); go("l3"); }} />}
              {layer === "sim3d" && (
                <Sim3dPage run={run} scope={scope} metric={metric} onMetric={setMetric} board={board} onBoard={setBoard} link={{ key: spot, onPick: setSpot }} />
              )}
              {layer === "report" && (
                <ReportPage run={run} runs={runs} trace={trace} notes={notes} scope={scope} view={view} metric={metric} setMetric={setMetric} out={{ src: (meta[run.id] || NO_META).src || null, srcOf: (id) => (meta[id] || NO_META).src || null, place: (meta[run.id] || NO_META).place || null, ready: readyRun(run), canShare: ON_SITE, ai: aiMap[run.id] || null, setAi: (e) => setAiMap((o) => ({ ...o, [run.id]: e })), aiSel, onOpenSettings: () => setShowSettings(true) }} lab={{ aoi: aoiMap[run.id] || null, setAoi: (a) => setAoiMap((o) => ({ ...o, [run.id]: a })), grr: grrMap[run.id] || null, setGrr: (g) => setGrrMap((o) => ({ ...o, [run.id]: g })), onDoeSample: addDoeSample }} />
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

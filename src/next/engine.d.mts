import type { PartView, SimModel, SimValue, Terrain, TerrainBase, TerrainMetric } from "../app/sim3d.mts";
import type { PlaceCheck } from "../app/place-match.mts";
/* src/next/engine.mjs 的型別說明 */
import type { AnalysisResult } from "../app/analysis-result.mts";
import type { Overview } from "../app/overview.mts";
import type { BinMember, ChartKind, ItemView } from "../app/item.mts";
import type { DetailView } from "../app/detail.mts";
import type { RelationsView } from "../app/relations.mts";
import type { CompareView } from "../app/compare.mts";
import type { Row, Spec } from "../domain/state.mjs";

export interface Run {
  id: number;
  name: string;
  rows: Row[];
  metrics: string[];
  cfg: { specs: Record<string, Spec>; stencil: number; [k: string]: unknown };
  sample: boolean;
  heightUnit?: string;
  /** 高度由高度 % 換算 µm 時所用的鋼板厚度（改厚度時重算） */
  hPctThk?: number;
  /** 套用座標檔時的位號對應結果（沒有套用座標檔則無） */
  placeCheck?: PlaceCheck | null;
  /** 讀檔時略過、覆蓋或推定了什麼；資料完整時是空陣列，範例與分享連結沒有 */
  readNotes?: string[];
  /** 套用中的板面圖檔（Gerber）；沒有套用則無 */
  layout?: LayoutInfo;
}
/** 板面圖檔套用結果：matched 的鍵為 JSON.stringify([子板,"comp",位號])、值為 geom.pads 的索引；align：座標檔 → 圖檔座標 */
export interface LayoutInfo {
  ids: { id: string; sha256: string; layer: string; name: string }[];
  matched: Record<string, number[]>;
  align: { o: number; tx: number; ty: number } | null;
  [k: string]: unknown;
}
export interface LayoutItem { layer: string; name: string; parsed?: unknown; id?: string; sha256?: string; warnings?: string[] }
export interface LayoutSummary { text: string; ids: LayoutInfo["ids"]; parts: number; pads: number; apertures: number; mixed: string[]; unresolved: { ref: string; reason: string }[]; paste: boolean; onMap: boolean }
export interface LayoutShape { c?: [number, number, number]; q?: [number, number][] }
/** 焊墊與板框，已換回座標檔的座標系（mm） */
export interface LayoutShapes { pads: LayoutShape[]; outline: [number, number, number, number][]; box: [number, number, number, number]; refs: Record<string, number[]> }
export function layoutRecordsFor(part: string, rev: string, side: string): Promise<DbRecord[]>;
export function layoutItemsOf(recs: DbRecord[]): Promise<LayoutItem[]>;
export function withGerber(run: Run, items: LayoutItem[], source: "lookup" | "file"): Run;
export function withoutGerber(run: Run): Run;
export function layoutSummary(L: LayoutInfo): LayoutSummary;
export function layoutShapes(L: LayoutInfo | undefined | null): LayoutShapes | null;
export interface Scope { group: string; comp: string | null; from: number; to: number }
export interface RunFacts { boards: string[]; groups: string[]; comps: number; pads: number }
export interface View { result: AnalysisResult; overview: Overview; boardRange: [number, number]; boardsTotal: number }

export function sampleRuns(): Run[];
export interface ColumnOpts { offUnit?: string; heightUnit?: string; volBasis?: string; dateFormat?: string; dupMode?: string; groupFallback?: string }
/** 手動欄位對應：系統欄位 → 檔案第幾欄（0 起算） */
export interface ColumnChoice { map: Record<string, number>; opts: ColumnOpts }
export interface ColumnInfo { head: string[]; samples: string[][]; rows: number; wide: boolean; map: Record<string, number>; opts: ColumnOpts; fields: { key: string; label: string }[] }
export function columnsOf(name: string, bytes: Uint8Array): Promise<ColumnInfo>;
export type DecimalSep = "comma" | "dot";
/** 讀檔分不清時使用者選的答案 */
export interface ApertureSize { L: number; W: number }
export interface ReadOpt { stencil?: number; heightUnit?: "um" | "mm"; decimalSep?: DecimalSep; dateOrder?: "DMY" | "MDY"; aperture?: { groups?: Record<string, { shape?: string; red?: number; L?: number; W?: number }> }; geometryPads?: unknown[]; apertures?: Record<string, ApertureSize>; columns?: ColumnChoice | null }
export function runFacts(run: Run): RunFacts;
export function renameRun(run: Run, name: string): Run;
export interface LegacyRecord { id: string; kind: string; name: string; part: string; rev: string; side: string; lot: string; stencil: number | null; created: number; bytes: number; sha256: string }
/** 這台瀏覽器的舊資料（只讀）；沒有資料庫時回空陣列 */
export function legacyRecords(): Promise<LegacyRecord[]>;
export function legacyFile(rec: LegacyRecord): Promise<Uint8Array>;

/** 記錄庫的一筆紀錄（現行版 recordView 的欄位） */
export interface DbRecord { id: string; kind: string; name: string; part: string; rev: string; side: string; lot: string; workOrder: string; measuredDate: string; user: string; created: number; lifecycle: string; isDefault?: boolean; placeId?: string; layer?: string; unit?: string; comps?: number; note?: string; sha256?: string; bytes?: number; [k: string]: unknown }
export interface AuditEntry { seq?: number; at: number; action: string; by?: string; kind?: string; part?: string; lot?: string; name?: string; sha256?: string; [k: string]: unknown }
export interface RecDb {
  mode: string;
  me: string;
  isAdmin: boolean;
  ready: Promise<void> | null;
  del(id: string): Promise<unknown>;
  batchDelete(ids: string[]): Promise<{ deleted?: string[]; failed?: { id: string; error: string }[]; [k: string]: unknown }>;
  updateMeta(id: string, patch: Record<string, unknown>): Promise<unknown>;
  manage(id: string, action: string, targetId?: string | null, details?: Record<string, unknown>): Promise<unknown>;
  audit(before?: number | null): Promise<AuditEntry[] & { hasMore?: boolean; next?: number | null }>;
  auditDel(seq: number): Promise<unknown>;
}
export function recordsDb(): RecDb;
export function downloadRecord(rec: DbRecord): Promise<boolean>;
export interface RecordsPageQuery { kind: string; q?: string; lifecycle?: string; part?: string; rev?: string; side?: string; placeId?: string; sort?: "" | "created" | "measured" | "part"; cursor?: string; limit?: number }
export type PageRecord = DbRecord & { unmatchedCount: number; placeLabel?: string; placeLifecycle?: string; placeGone?: boolean; usedBy?: number };
/** 記錄庫清單一頁（伺服器分頁、篩選與排序）；total 只有第一頁才有 */
export function recordsPage(query: RecordsPageQuery): Promise<{ records: PageRecord[]; next: string; total: number | null }>;
export interface PartEntry { part: string; rev: string; side: string; n: number }
/** 已登錄的料號、版次、面別 */
export function partCatalog(): Promise<PartEntry[]>;
export function recordCounts(): Promise<{ spi: number; place: number; layout: number }>;
export function correctionCandidates(rec: DbRecord): Promise<DbRecord[]>;
export interface PlaceRef { id: string; part: string; rev: string; side: string; lot: string; workOrder: string; measuredDate: string; lifecycle: string; name: string; created: number }
/** 仍引用這個座標檔的量測：總筆數與最新 10 筆 */
export function placeRefs(id: string, exclude?: string[]): Promise<{ count: number; refs: PlaceRef[] }>;
export interface TrashRecord { id: string; kind: string; name: string; part: string; rev: string; side: string; lot: string; workOrder: string; measuredDate: string; deletedBy: string; deletedAt: number; restorableUntil: number }
/** 已刪除、還沒滿 30 天的紀錄（只限管理者） */
export function trashList(): Promise<{ records: TrashRecord[]; total: number }>;
export interface GerberParse { error?: string; parsed?: { padCount: number; draws: unknown[] }; layer?: string; side?: string; info?: string; warnings?: string[] }
export function parseGerberFile(name: string, u8: Uint8Array): GerberParse;
export function saveLayouts(part: string, rev: string, side: string, items: { file: { name: string }; bytes: Uint8Array; parsed?: unknown; layer: string; error?: string }[]): Promise<{ saved: DbRecord[]; errs: string[] }>;
export function savePlacement(file: { name: string; arrayBuffer(): Promise<ArrayBuffer> }, part: string, rev: string, side: string, unit: string): Promise<DbRecord>;
export const LAYOUT_LAYER_NAME: Record<string, string>;
export interface ApertureRow {
  g: string;
  noGeo: boolean;
  pad: { shape: string; w: number; d: number } | null;
  cfg: { shape?: string; red?: number; L?: number; W?: number };
  ap: { shape: string; L: number; W: number; src: string } | null;
  arMin: number;
  arMax: number;
  asp: number;
  tmax: number;
  thk: string;
  st: "na" | "ok" | "warn" | "ng";
  tip: string;
  sizeKinds: number;
  wRange: [number, number];
  dRange: [number, number];
}
export interface StencilView {
  stencil: number;
  sqDir: "X" | "Y";
  hPct: boolean;
  csvAperture: boolean;
  rows: ApertureRow[];
  geometry: { total: number; rate: number; pendingVerify?: boolean; reason?: string; uncovered?: string[] } | null;
  step: { on: boolean; zones: StepZone[]; basePads: number };
  groups: string[];
}
export interface StepZone { id: number; name: string; mode: "group" | "rect"; group: string; x0: number; y0: number; x1: number; y1: number; t: number; pads: number; by?: string }
/** 鋼板設定（與現行版「鋼板規格設定」同一套計算） */
export function stencilView(run: Run): StencilView;
export function withStencil(run: Run, t: number): Run;
export function withAperture(run: Run, g: string, field: string, value: string): Run;
export function withSqDir(run: Run, dir: string): Run;
export function withGeometry(run: Run, text: string): Run;
export function withoutGeometry(run: Run): Run;
export function withStepOn(run: Run, on: boolean): Run;
export function withZoneAdded(run: Run): Run;
export function withZoneEdit(run: Run, i: number, k: string, value: string): Run;
export interface ZoneRect { x0: number; y0: number; x1: number; y1: number }
export interface ZoneMapView { level: "pad" | "comp" | "none"; box: ZoneRect | null; pts: [number, number][]; rects: { id: number; name: string; t: number; r: ZoneRect | null }[] }
export function withZoneDrawn(run: Run, i: number | null, rect: ZoneRect): Run;
export function zoneMap(run: Run): ZoneMapView;
export function withZoneRemoved(run: Run, i: number): Run;
/** parsePlacement 的結果（只在新版面內轉交，不讀內容） */
export type PlaceRes = { items: unknown[]; [k: string]: unknown };
export interface SpecPick { basis?: "saved" | "today"; rec: { id: string; part: string; ver: number; sha256: string; isDefault: boolean; user: string; created: number }; spec: { stencilRef?: number; note?: string; [k: string]: unknown } }
export interface RecordInput { name: string; part: string; rev: string; side: string; lot: string; workOrder: string; vendor: string; stencil: number | null }
export function tableOf(name: string, bytes: Uint8Array): Promise<{ head: string[]; data: string[][] }>;
export function placeFromRecord(rec: { name: string; unit: string; side: string }, bytes: Uint8Array): Promise<PlaceRes>;
export function specFromRecord(rec: { part: string }, bytes: Uint8Array): SpecPick["spec"];
export function withPartSpec(run: Run, ps: SpecPick): Run;
/** 換座標檔取代回合：保留原 cfg 的開孔／階梯／幾何／規格；stencilOpt 為這次讀檔實際用的厚度 */
export function withPreservedCfg(next: Run, prev: Run, stencilOpt?: number): Run;
export function runFromRecord(rec: RecordInput, bytes: Uint8Array, opt?: { place?: PlaceRes | null; spec?: SpecPick | null } & ReadOpt): Promise<Run>;
/** 本機 CSV／TXT／TSV／XLSX；橫排缺鋼板厚度拋 code="stencil"，高度欄沒標單位拋 code="height_unit" */
export function runFromFile(name: string, bytes: Uint8Array, opt?: ReadOpt & { place?: PlaceRes | null; side?: "TOP" | "BOT" | "" }): Promise<Run>;
export function computeView(run: Run, scope: Scope): View;
/** 改用背景執行緒的門檻（筆）：超過才走 Worker，以下同步 */
export const WORKER_MIN_ROWS: number;
/** 所有回合總列數超過門檻才進背景計算（雙回合各 15k 也算大） */
export function isBigRuns(runs: readonly Run[]): boolean;
/** 計算參數快取鍵：區分 NaN／Infinity／undefined／-0，頂層陣列以 idOf 識別 */
export function calcKeyOf(args: readonly unknown[], idOf: (o: object) => number): string;
/** 在背景執行 engine-calc 的計算函式；fallback＝背景不能用或失敗（呼叫端改同步），timeout＝逾時（不得自動同步），stale＝已取消 */
export function calcInBackground(fn: string, runs: readonly Run[], args: readonly unknown[]): { promise: Promise<{ via: "worker"; out: unknown } | { via: "fallback" } | { via: "timeout" } | { via: "stale" }>; cancel: () => void };
/** 背景計算逾時的錯誤（code 為 slow）：畫面提供「重試」與「仍要計算」 */
export function slowError(what: string): Error;
export function isSlow(e: unknown): boolean;
/** 放寬背景計算的等待上限；toEnd 為 true 時直接用最長的一級 */
export function waitLonger(toEnd?: boolean): void;
/** 有沒有連板子板 */
export function hasSubBoards(run: Run): boolean;
/** 只有焊墊名稱的統計點選時的選取鍵；連板時是平均離目標最遠的子板 */
export function spotOfPad(run: Run, scope: Scope, metric: string, pad: string, board?: string | null): string;
export type PointId = [board: string, pad: string, key?: string];
/** 大量資料先在背景執行緒算好問題清單進快取；回傳 cache／sync／worker／fallback／timeout／stale */
export function prepareIssues(run: Run, scope: Scope, onStage?: (i: number, n: number, t: string) => void): Promise<string>;
export interface ItemPick { metric: string; chart: ChartKind; pad: string | null }
export function computeItem(run: Run, scope: Scope, pick: ItemPick): ItemView;
export function computeBinRows(run: Run, scope: Scope, pick: ItemPick, i: number, limit?: number): { total: number; lo: number; hi: number; rows: BinMember[] };
export interface DetailPick { metric: string; board: string | null; pad: string | null }
export function computeDetail(run: Run, scope: Scope, pick: DetailPick): DetailView;
export function computeRelations(run: Run, scope: Scope, pick: { metric: string }): RelationsView;
/** 單一元件清單：key 是範圍用的元件鍵（compKeyOf），label 是畫面顯示的位號 */
export function compsOf(run: Run, group: string): { key: string; label: string }[];
export function compLabel(run: Run, key: string | null): string;
export function computeCompare(runA: Run, runB: Run, metric: string): CompareView;
export interface AcfResult { insufficient: boolean; reason?: string; n: number; totalN?: number; missingN?: number; pairCounts?: number[]; maxLag?: number; ci95?: number; acf: number[]; pacf: number[]; lbQ?: number; lbP?: number; sigLags: number[] }
export interface T2Point { board: string; T2: number; ucl: number; isNew: boolean; ooc: boolean }
export interface T2Result { rejected: boolean; reason: string; p: number; m: number; uclPhase1: number; uclPhase2: number; pts: T2Point[] }
export interface ControlExt { acf: AcfResult; t2: T2Result; dims: string[] }
export function computeControlExt(run: Run, scope: Scope, pick: { metric: string; dims: string[] }): ControlExt;
export interface BoxStat { lab: string; n: number; min: number; max: number; med: number; q1: number; q3: number; out: boolean }
export interface CaCpPoint { key: string; n: number; mean: number; sd: number; ca: number; cp: number | null; cpk: number | null; zone: string; zeroVar: boolean; capped: boolean; label?: string }
export interface CapExt {
  metric: string;
  qq: { z: number; v: number }[];
  normal: { mixed: boolean; adP: number; adSampled: number; adText: string; swW: number; swP: number; swReason: string; mean: number; sd: number };
  boxBy: string;
  box: BoxStat[];
  boxTotal: number;
  /** 盒子依 Ppk 由低到高排列（有規格時） */
  boxBySpec: boolean;
  /** merged：連板但每個子板不到 5 片，同名焊墊合併計算 */
  padCpk: { merged: boolean; total: number; below133: number; top: { pad: string; cpk: number; mean: number; sd: number; group: string }[] };
  sided: { belowLslPpm: string; aboveUslPpm: string; eventDpmo: string; boardDpmo: string; note: string };
  cacp: { insufficient: boolean; reason?: string; pts: CaCpPoint[]; counts: { healthy: number; offCenter: number; highVar: number; both: number; zeroVar?: number }; asymmetricTarget?: boolean; softYMax?: number; noSpec?: number };
  cacpUnit: string;
  roll: { insufficient: boolean; reason?: string; windowSize: number; downgraded?: boolean; slope: number | null; byGroup?: boolean; noSpec?: string[]; few?: number; pts: { lab: string; cp: number | null; cpk: number | null; n: number; group?: string }[] };
}
export function computeCapExt(run: Run, scope: Scope, pick: { metric: string; boxBy: string; win: number }): CapExt;
export type NonNormalMode = "" | "auto" | "johnson" | "boxcox" | "iso";
export interface NonNormalView {
  valid: boolean; reason?: string; mode: string; unit: string; notes: string[];
  method: string; family: string; lambda: number | null; adP: number; ppk: number | null; normalPpk: number | null; ppmExp: number | null; ppmObs: number | null;
  x00135: number | null; x50: number | null; x99865: number | null; n: number;
  /** 規格界限在模型範圍外，ppk 是下限值 */
  capped: boolean;
}
export function computeNonNormal(run: Run, scope: Scope, pick: { metric: string; mode: string }): NonNormalView;
export interface FmEvidence { ok: boolean; kind: string; d: string; txt: string; ref: number[] }
export interface FailureMode { name: string; verdict: string; rules: string[]; dims: string[]; cause: string; key: string; need: string; evidence: FmEvidence[]; con: number }
export interface DiagCell { n: number; bad: number; rate: number | null; missing: number; noSpec: number; partial: number }
export interface DiagTotal { n: number; bad: number; rate: number | null }
export interface IssueExt {
  scatter: { ok: [number, number][]; bad: [number, number][]; /** [板號, 焊墊]，有子板時加選取鍵 */ okIds: PointId[]; badIds: PointId[]; n: number; rHA: number; derived: boolean; disclosure: string };
  overlap: { both: string[]; xOnly: string[]; pOnly: string[]; metric: string };
  fm: FailureMode[];
  diag: {
    boardsTotal: number; entitiesTotal: number; boards: string[];
    /** 列出的分組（不良焊墊數最多的前 25 個）；total 是該分組在範圍內全部板的合計 */
    matrix: { label: string; total: DiagTotal; cells: (DiagCell | null)[] }[];
    /** 每片板（與 boards 同序）與全部板的合計，涵蓋全部分組，不只列出的 */
    boardTotals: DiagTotal[]; total: DiagTotal;
    box: { label: string; n: number; boards: number; lo: number; q1: number; med: number; q3: number; hi: number; out: number }[]; boxBySpec: boolean; boxTotal: number;
    factorLabel: string; factors: { board: string; group: string; x: number; y: number; n: number }[]; factorComparable: boolean;
    missingMetric: number; missingFactor: number; missingStroke: number; missingBox: number; matrixBy: string; boxBy: string; factor: string;
  };
}
export function computeIssueExt(run: Run, scope: Scope, pick: { metric: string; matrixBy: string; boxBy: string; factor: string }): IssueExt;
export interface OrientStat { mean: number; sd: number; n: number; ciHalf: number }
export interface DeepExt {
  metric: string; unit: string; bins: number;
  ar: { merged: boolean; pads: { group: string; pad: string; ar: number; te: number; cv: number; thk: string | number; level: "ng" | "warn" | "ok" }[]; nEst: number; srcs: string[]; single: boolean; lsl: number | null; usl: number | null; tgt: number;
    groups: { g: string; n: number; nGeo: number; allAssumed: boolean; shape: string; apL: number; apW: number; src: string; thk: string | number; ar: number; asp: number; vol: number; te: number; cv: number; st: string; txt: string }[] };
  orient: { insufficient?: boolean; reason?: string; singleAxisOnly?: boolean; message?: string; dimSource?: string; sqDir?: string; diff?: number; p?: number; cohenD?: number; parallel?: OrientStat; perpendicular?: OrientStat; square?: OrientStat | null };
  bull: { insufficient?: boolean; reason?: string; n?: number; sampled?: boolean; shownCount?: number; specBox?: { x0: number; y0: number; x1: number; y1: number } | null; scatter?: { x: number; y: number; s?: string }[];
    overall?: { mx: number; my: number; singular?: boolean; singularReason?: string | null; ellipse: { x: number; y: number }[] } | null;
    strokeSplit?: { valid: boolean; backlashUm?: number; p?: number | null; fwd?: { mx: number; my: number; singular?: boolean; singularReason?: string | null; ellipse: { x: number; y: number }[] }; rev?: { mx: number; my: number; singular?: boolean; singularReason?: string | null; ellipse: { x: number; y: number }[] } } | null };
  prof: { insufficient?: boolean; message?: string; coordLevel?: string; hasStroke?: boolean; n?: number; nPads?: number; nBoards?: number; sampleUnit?: string; xAxis?: ProfAxis; yAxis?: ProfAxis };
  stroke: { labels: string[]; fromField: boolean; why: string; ma: number; mb: number; ea: number; eb: number; t: number; df: number; p: number; d: number };
  wipe: { N: number; p: number; first: string; rows: { k: number; mean: number; p: number }[] };
  align: { rows: { board: string; tx: number; ty: number; thDeg: number; ex: number; ey: number; resid: number; noCoords: boolean; xc: number; yc: number; tags: string[] }[]; board: string | null; vec: { x: number; y: number; dx: number; dy: number; bad: boolean }[] };
  lisa: { valid: false; reason: string } | { valid: true; moranI: number; zScore: number; pPerm: number | null; sig: boolean; comp: boolean; sampled: boolean; sampledN: number; totalN: number; counts: { HH: number; LL: number; LH: number; HL: number; NS: number }; pts: { x: number; y: number; quad: string; pad: string; key?: string }[] };
  morph: { has: boolean; nBm: number; nPk: number; thr: { bm: number; gap: number; pk: number }; minBm: number; minGap: number; maxPk: number; avgCp: number; avgCv: number; bad: { board: string; pad: string; group: string; bm: number | null; gap: number | null; pk: number | null; cp: number | null; cv: number | null }[] };
  pause: { applicable: boolean; reason?: string; has: boolean; /** 首片平均體積下降 %；沒有體積資料時為 null */ drop?: number | null; action?: string; events: { prev: string; post: string; min: number }[] };
  rel: { kind: string; empty: { sub: string; msg: string } } | { kind: "specScatter"; sub: string; msg: string; ok: [number, number][]; bad: [number, number][]; okIds: PointId[]; badIds: PointId[]; empty?: undefined }
    | { kind: "parallel" | "radar"; sub: string; msg: string; dims: string[]; dimLabels: string[]; series: { label: string; bad: boolean; raw: number[]; data: number[] }[]; empty?: undefined };
}
export interface ProfAxis { degenerate: boolean; slopePer100mm: number; p: number; r2?: number; bins: { center: number; n: number; mean: number | null; ciLo: number | null; ciHi: number | null; fwdMean: number | null; revMean: number | null }[] }
export function computeDeepExt(run: Run, scope: Scope, pick: { metric: string; bins: number; alignBoard: string | null; rel: string }): DeepExt;
export interface StatsList {
  total: number;
  list: { board: string; refdes: string; pad: string; group: string; metric: string; value: number; mean: number; sd: number; z: number; rule: string }[];
  pfm: { groups: string[]; totalN: number; totalD: number; rate: number; boards: { board: string; total: number; defects: number; rate: number; cells: { d: number; n: number }[] }[]; groupTotals: { d: number; n: number; rate: number }[] };
}
export function computeStatsList(run: Run, scope: Scope, pick: { metric: string }): StatsList;
export interface DfmView {
  stencil: number; step: boolean;
  rows: { g: string; geomAssumed: boolean; apDim: string; apSrc: string; sizeKinds: number; wRange: [number, number]; dRange: [number, number]; thk: number; ar: number; asp: number; te: number; cv: number; cpk: number; ppm: number; lvl: string; score: number; sc: Record<"ar" | "asp" | "te" | "cv" | "cpk" | "d", number>; acts: { act: string; why: string; exp: string }[] }[];
  pads: { title: string; facts: string[] }[];
  pc: { valid: false } | { valid: true; boards: string[]; damping: number; dx: number; dy: number; dt: number; clean: boolean; apply: boolean };
}
export function computeDfm(run: Run): DfmView;
export type AoiRow = { board: string; pad?: string; comp?: string; ng: boolean; unknown?: boolean; code?: string };
export function aoiFromText(text: string): AoiRow[];
export function aoiSample(run: Run): AoiRow[];
export interface AoiView {
  metric: string; metrics: string[]; bw: number; aoiN: number; spec: string; sampleA: string[]; sampleS: string[];
  /** 只有元件位號、整顆元件都算不良的 AOI 筆數；有焊墊但在 SPI 找不到的不良筆數（沒有計入） */
  compOnlyNG: number; ngUnmatched: number; aoiUnknown?: number;
  n: number; boardsAOI: number; boardsMatched: number; padsMatched: number; spiPadsInMatchedBoards: number;
  bins?: { lo: number; hi: number; n: number; k: number; rate: number | null; ci: [number, number] }[];
  /** base、thr：目標值附近 3 箱推算；附近沒有樣本或目標值不在資料範圍內時為 null（無法計算） */
  base?: number | null; thr?: number | null;
  /** 建議窗口：每一箱都至少 20 筆且不良率不超過門檻；沒有時為 null，原因在 winNA（lo、hi、n、rate 是目標值所在的箱） */
  win?: [number, number] | null;
  winNA?: { why: "thr" | "range" | "n" | "thr100" | "rate"; lo?: number; hi?: number; n?: number; rate?: number | null } | null;
  nNG?: number; ngMean?: number | null; okMean?: number | null; escape?: number | null; codes?: Record<string, number>; welch?: { p: number; d?: number | null } | null;
}
export function computeAoi(run: Run, aoi: AoiRow[], metric: string, bw: number): AoiView;
export interface DoeView {
  resp: string; resps: [string, string][]; none: boolean; n?: number; respLabel?: string;
  facs?: { k: string; label: string; unit: string }[];
  eff?: { k: string; label: string; unit: string; lv: number[]; means: number[]; se?: (number | null)[]; effect: number; p: number }[];
  combos?: { fv: string; n: number; vol: number; cv: number; def: number }[];
  inconsistent?: { board: string; factor: string; values: number[] }[];
  singleLevel?: { k: string; label: string; unit: string; value: number }[]; noVariation?: boolean;
  inter?: { insufficient: true; reason: string } | { insufficient: false; pairs: { a: string; ua: string; b: string; ub: string; levelsA: number[]; series: { levelB: number; means: (number | null)[]; se?: (number | null)[] }[]; F: number; p: number; significant: boolean; noTestReason: string }[] };
}
export function computeDoe(run: Run, resp: string): DoeView;
export function doeSampleRun(): Run;
export type GrrData = { rows: unknown[]; metrics: string[]; /** 讀不出數字而略過的非空值 */ skipped?: number };
export function grrFromText(text: string): GrrData;
export function grrSample(run: Run): GrrData;
export interface GrrView { metric: string; metrics: string[]; tol: number | null; err?: string; note?: string; degenerate?: boolean; a?: number; b?: number; n?: number; ev?: number; av?: number; inter?: number; grr?: number; pv?: number; tv?: number; pctTV?: number; pctTol?: number | null; ndc?: number; pInt?: number; pooled?: boolean; model?: string; truncated?: number }
export function computeGrr(run: Run, grr: GrrData, metric: string): GrrView;
export type ExportKind = "iss-md" | "iss-csv" | "iss-xlsx" | "stats-csv" | "board-csv" | "def-csv" | "dfm-csv" | "dfm-md" | "correction-json" | "rep-md" | "cmp-md" | "ai-md" | "rep-pdf" | "rep-pdf-lite" | "snap-3d";
export function exportFile(run: Run, scope: Scope, kind: ExportKind, opts?: { metric?: string; src?: { supplierWo?: string; outsourceWo?: string; lot?: string; part?: string; side?: string; sha256?: string } | null; place?: { part: string; rev: string } | null; runName?: string; cmp?: { a: Run; b: Run; metric: string } | null; ai?: AiEntry | null; board?: string | null }): Promise<{ filename: string; data: string | Uint8Array | Blob; note?: string } | null>;
export function mailFacts(run: Run, scope: Scope, src?: { part?: string; lot?: string } | null): import("../app/mail.mts").MailFacts;
export const LIFECYCLE_TEXT: Record<string, string>;
export function browserDownload(filename: string, data: string | Uint8Array | Blob): void;
export function sharePackOf(run: Run, aoi: AoiRow[] | null, view: { metric: string; group: string; comp: string | null; from?: number; to?: number }): unknown;
/** 分享連結實際含的內容（揭露文案，與 sharePackOf 同一份判斷） */
export function shareDisclosureOf(run: Run, aoi: AoiRow[] | null, scope?: Scope): string[];
/** 開啟分享連結時的快照揭露（F07）：建立時間（Asia/Taipei）＋非即時資料說明 */
export function shareSnapshotNoteOf(d: unknown, now?: number): string;
export type SimColor = "judge" | "volume" | "height" | "area" | "density";
export interface SimDefect { item: number | null; pad: string; figure?: string; comp: string; v?: number | null; h?: number | null; a?: number | null; dx?: number | null; dy?: number | null; hard: boolean; /** 幾片板超出規格 */ n: number; text: string }
/** use：實際用到的板；name：畫面上的稱呼；board：只用一片時的板名 */
export interface Sim3dBase { board: string | null; use: string[]; name: string; boards: string[]; worst: string | null }
export interface Sim3dView extends Sim3dBase {
  err?: undefined;
  model: SimModel;
  vals: (SimValue | null)[];
  missing: number;
  colors: string[];
  bad: boolean[];
  bridge: boolean[];
  /** 橋接圓圖例（三來源與門檻，門檻來自共用常數） */
  bridgeLegend: string;
  defects: SimDefect[];
  /** [色碼, 說明] */
  legend: [string, string][];
  notes: string[];
  palette: Record<string, string>;
  scope: string;
  /** 用到的鋼板厚度（µm） */
  thk: number[];
}
export function sim3dView(run: Run, scope: Scope, o: { metric: string; board?: string | null; boards?: string[] | null; color: SimColor }): Sim3dView | (Sim3dBase & { err: string });
export interface Sim3dTerrain extends Sim3dBase, Terrain {
  err?: undefined;
  model: SimModel;
  has: Record<TerrainMetric, boolean>;
  colors: string[];
  legend: [string, string][];
  /** 板角比例柱代表的差距 */
  step: string;
  /** 比較基準的名稱 */
  ref: string;
  notes: string[];
  palette: Record<string, string>;
  scope: string;
  map: unknown;
}
export function sim3dTerrain(run: Run, scope: Scope, o: { boards: string[] | null; metric: TerrainMetric; base: TerrainBase }): Sim3dTerrain | (Sim3dBase & { err: string });
export type Sim3dPart = PartView & { spec: Spec | null };
export function sim3dPart(run: Run, scope: Scope, o: { boards: string[] | null; comp: number; metric: TerrainMetric }): Sim3dPart | null;
export interface SimLook { exag: number; aperture: boolean; outline: boolean; bridge: boolean; near?: boolean }
export interface SimViewer {
  canvas: HTMLCanvasElement;
  setModel(m: unknown, palette: Record<string, string>, mode?: "pads" | "terrain"): void;
  setFrame(f: Sim3dTerrain, look: { gain: number }): void;
  setFrame(f: { vals: (SimValue | null)[]; colors: string[]; bad: boolean[]; bridge?: boolean[] }, look: SimLook): void;
  select(i: number | number[] | null): void;
  focus(i: number | number[]): void;
  view(kind: "board" | "top"): void;
  turn(rad: number): void;
  tilt(rad: number): void;
  zoom(f: number): void;
  size(): void;
  check(): { connected: boolean; w: number; h: number; lost: boolean; nan: number; calls: number; alpha: number };
  dispose(): void;
}
export function loadThree(): Promise<unknown>;
export function createViewer(three: unknown, el: HTMLElement, on: { onPick?: (i: number | null) => void; onView?: (v: { zoom: number; zoomed: boolean }) => void; onLost?: () => void; onRestored?: () => void }): SimViewer;
export function diag3D(d: unknown): string | null;
export function boardVsAll(run: Run, scope: Scope, metric: string, board: string | null): { metric: string; groups: string[]; all: (number | null)[]; board: (number | null)[] };
export type AiSel = { provider: string; label: string; model: string };
/** F06/C10：AI 結論綁產生當下的範圍/metric/模型/時間，換範圍不得冒充目前診斷、匯出帶產生時戳記 */
export interface AiEntry { text: string; scopeKey: string; scopeLabel: string; metric: string; model: string; at: number }
export function aiSetup(): AiSel;
export function runAi(run: Run, scope: Scope, o: { metric: string; anon: boolean; signal: AbortSignal; onStatus: (t: string) => void; onText: (t: string) => void }): Promise<{ text: string; model?: string }>;
export function aiPromptOf(run: Run, scope: Scope, metric: string): string;
export function aiServerInfo(provider?: string): Promise<{ ok?: boolean; error?: string; logPayload?: boolean; hasServerKey?: boolean; usage?: unknown; model?: string; [k: string]: unknown }>;
export function mdLite(t: string): string;
export function aiPreview(run: Run, scope: Scope, metric: string, anon: boolean): string;
/** 分享內容記錄的檢視（項目、群組、元件、板序），只含該回合資料裡確實有的值；舊連結板序為全部板 */
export function viewFromShare(d: { view?: Record<string, unknown> }, run: Run | undefined): { metric: string | null; group: string; comp: string | null; from: number; to: number };
export function runsFromShare(d: { runs: Record<string, unknown>[] }): Run[];
export function checkMeta(m: Record<string, unknown>, opts?: { controlled?: boolean }): { meta?: Record<string, unknown>; error?: string };
export function partSpecCheck(o: unknown): { spec?: Record<string, unknown>; error?: string };
export function partSpecCanon(v: unknown): string;
export const PART_SPEC_SCHEMA: string;
export const PART_SPEC_METRICS: readonly string[];
export const DEF_SPECS: Record<string, Spec>;
export function loadAiCfg(): { activeProvider: string; providers: Record<string, Record<string, unknown>> };
export function saveAiCfg(cfg: { activeProvider: string; providers: Record<string, Record<string, unknown>> }): boolean;
/** 模型以 [id, 顯示名稱] 排列；最後一項是 ["custom", "自訂模型名稱…"] */
export const AI_PROVIDERS_META: Record<string, { label: string; models: [string, string][]; defaultModel: string; free?: boolean; liveModels?: boolean; [k: string]: unknown }>;
/** 模型選單：liveModels 服務商有即時清單時用即時清單（推薦模型在前），否則用內建型錄；與現行版同一份 */
export function aiModelOptions(provider: string): [string, string][];
/** 模型檢查（與現行版「設定 → AI」同一份）：回傳說明文字；onStep 在開始實測可用模型前呼叫 */
export function checkAiModels(onStep?: (note: string, phase: string) => void): Promise<string>;
/** 把使用量上限存到伺服器（與現行版同一份）；無法連線時回 null */
export function saveAiLimitsToServer(cfg: { activeProvider: string; providers: Record<string, Record<string, unknown>> }): Promise<{ usage?: unknown; error?: string; providers?: Record<string, { usage?: unknown }> } | null>;
export function effectiveModelOf(p: Record<string, unknown> | undefined, provider: string): string;
export function aiEffortApplies(provider: string, model: string): boolean;
export const AI_EFFORT_OPTION_TEXT: Record<string, string>;
/** 伺服器回報的各服務商狀態（aiServerInfo 之後才有值；與現行版同一份物件） */
export const AI_SERVER_META: Record<string, { hasServerKey: boolean; usage: unknown; limits: unknown; availableModels: { sig: string; models: string[] } | null }>;
/** 「檢查可用模型」按鈕文字（與 lib/ai-providers.mjs 相同） */
export const AI_CHECK_MODELS_BTN: string;
/** 模型可用清單的鍵：服務商＋金鑰＋端點 */
export function aiModelSig(provider: string, pCfg: Record<string, unknown> | undefined): string;
/** 計價基準說明 */
export function aiPricingLabel(provider: string, model: string): string;
export function fmtAiListTime(ms: number): string;
export function loadAiLiveModels(provider: string): { at: number; models: string[] } | null;
export function loadAiVerified(provider: string): { at: number; models: string[] } | null;

export interface AdminUser { user: string; isAdmin: boolean }
export function adminUsersList(): Promise<AdminUser[]>;
export function setAdminRole(user: string, isAdmin: boolean): Promise<unknown>;
export interface PartSpecWin { lsl: number | null; tgt: number | null; usl: number | null }
export interface PartSpecBody { schema: string; part: string; stencilRef: number | null; specs: Record<string, PartSpecWin>; groups: Record<string, Record<string, PartSpecWin>>; note: string }
export function partSpecBodyCheck(u8: Uint8Array, meta: { part: string }): { error?: string; spec?: PartSpecBody };

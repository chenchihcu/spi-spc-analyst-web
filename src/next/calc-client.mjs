/* 背景計算的主執行緒端（健檢 M10）：回合超過 2 萬筆時，統計計算送背景執行緒，畫面不會停住。
   - 量測列分批送出（每批之間讓出主執行緒），每份只送一次、留在背景；之後只送設定。
   - 一次只送一件，其餘在這裡排隊：操作改變時，還沒開始的舊計算直接取消；正在算的那一件先讓它算完（結果不用），
     背景與裡面的量測列、問題清單都保留。它擋住新計算超過 STALE_MS 才換掉背景。
   - 背景不能用或失敗回 fallback 由呼叫端改同步；逾時回 timeout，呼叫端不得自動同步（大資料會凍結畫面），須揭露並讓使用者重試或選「仍要計算」。 */
import { S } from "../core/core.mjs";
import { acceptIssues, hasIssues } from "./engine-calc.mjs";
import { isXlsx, readRows } from "./engine-read.mjs";

export const WORKER_MIN_ROWS = 20000;

/** 是否進背景計算：看所有回合的總列數（雙回合各 15k 同步算一樣凍結畫面），超過門檻才送背景 */
export function isBigRuns(runs) {
  return runs.reduce((s, r) => s + r.rows.length, 0) > WORKER_MIN_ROWS;
}

/**
 * 計算參數的快取鍵。JSON.stringify 會把 NaN／Infinity 變 null、丟掉 undefined 欄位、-0 與 0 相同，
 * 不同參數會碰撞到同一份快取；這裡逐值標記型別，非有限值、undefined、-0 都分得開。
 * 頂層陣列參數（整份清單）以 idOf 識別碼代表，不逐筆轉文字。
 */
export function calcKeyOf(args, idOf) {
  const enc = (v) => {
    if (v === undefined) return "u";
    if (v === null) return "null";
    if (typeof v === "number") return "n:" + (Number.isNaN(v) ? "NaN" : v === Infinity ? "Inf" : v === -Infinity ? "-Inf" : Object.is(v, -0) ? "-0" : String(v));
    if (typeof v === "string") return "s:" + JSON.stringify(v);
    if (typeof v === "boolean") return "b:" + v;
    if (typeof v === "bigint") return "bi:" + String(v);
    if (typeof v === "function") return "fn#" + idOf(v); // 同源碼不同閉包不得碰撞（N26）
    if (typeof v !== "object") return typeof v + ":" + String(v);
    if (v instanceof Date) return "d:" + v.getTime();
    if (Array.isArray(v)) return "[" + v.map(enc).join(",") + "]";
    if (v instanceof Map) return "map[" + [...v].map(([k2, x]) => enc(k2) + "=>" + enc(x)).join(",") + "]";
    if (v instanceof Set) return "set[" + [...v].map(enc).join(",") + "]";
    if (ArrayBuffer.isView(v)) return "view:" + v.constructor.name + "[" + [...v].map(enc).join(",") + "]";
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return "obj#" + idOf(v); // RegExp 等非純物件以身分區分，不與 {} 碰撞
    return "{" + Object.keys(v).sort().map((k2) => JSON.stringify(k2) + ":" + enc(v[k2])).join(",") + "}";
  };
  return args.map((a) => (Array.isArray(a) ? "#" + idOf(a) : enc(a))).join("|");
}
const READ_MIN_BYTES = 300 * 1024; // 量測檔超過這個大小才送背景讀
const PART_ROWS = 2000; // 每批列數：一批的複製約幾毫秒
const KEEP_RUNS = 3; // 背景最多留幾份量測列（回合比較要兩份）

let worker = null; // false＝這個環境不能用背景執行緒
let loaded = []; // 已完整送到背景的世代編號，最近用的在最後
let queue = [];
let running = null;
let seq = 0;
let genN = 0;
let factory = null; // 測試注入假 Worker
/* 送出後多久沒有任何回應就當作卡死；問題偵測的階段訊息會重新計時。
   較慢的裝置 30 秒可能算不完：逾時後按「重試」放寬到下一級，選「仍要計算」直接到最後一級。放寬後這次開啟網站都沿用 */
const LIMITS_MS = [30000, 120000, 600000];
const STALE_MS = 5000; // 已取消、還在算的工作最多再擋住新計算多久
let limits = LIMITS_MS;
let staleMs = STALE_MS;
let level = 0;
const GEN = new WeakMap(); // 量測列 → 世代編號

/* 背景執行緒跑的就是首頁這一份程式（main.tsx 在沒有畫面的環境改啟動 calc-host），不另外內嵌一份：
   首頁不必多下載統計核心，兩邊也不可能是不同版本。只有程式剛執行時讀得到 currentScript，所以先記下來。 */
const SELF = typeof document === "undefined" ? null : document.currentScript;
function selfWorker() {
  const code = SELF && SELF.textContent;
  if (!code) throw new Error("找不到首頁程式");
  const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  try { return new Worker(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 60000); }
}

function genOf(rows) {
  let g = GEN.get(rows);
  if (!g) { g = ++genN; GEN.set(rows, g); }
  return g;
}

function stopWorker(next = null) {
  const w = worker;
  worker = next;
  loaded = [];
  if (w && typeof w.terminate === "function") { try { w.terminate(); } catch { /* 已終止 */ } }
}

/** 逾時的錯誤：code 為 slow，畫面據此提供「重試」與「仍要計算」 */
export function slowError(what) {
  const last = level >= limits.length - 1;
  return Object.assign(new Error(`${what}超過 ${waitText(limits[level])}沒有回應，已停止。${last ? "可以再試一次，或縮小板序範圍、改用筆數較少的檔案" : `可以重試（會等久一點），或選「仍要計算」等到算完（最長 ${waitText(limits[limits.length - 1])}，期間其他操作可以繼續）`}`), { code: "slow" });
}
const waitText = (ms) => (ms >= 60000 ? `${Math.round(ms / 60000)} 分鐘` : `${Math.round(ms / 1000)} 秒`);
export const isSlow = (e) => !!e && typeof e === "object" && e.code === "slow";
/** 放寬等待上限：toEnd 直接用最長的一級（仍要計算），否則放寬一級（重試） */
export function waitLonger(toEnd) {
  level = toEnd ? limits.length - 1 : Math.min(level + 1, limits.length - 1);
}

function finish(job, r) {
  clearTimeout(job.timer);
  clearTimeout(job.staleTimer);
  if (running === job) running = null;
  job.resolve(r);
  pump();
}

/** 背景壞掉：不再使用，等待中的全部改同步 */
function onBroken() {
  stopWorker(false);
  const jobs = running ? [running, ...queue] : queue;
  running = null;
  queue = [];
  for (const j of jobs) { clearTimeout(j.timer); clearTimeout(j.staleTimer); j.resolve({ via: "fallback" }); }
}

function getWorker() {
  if (worker !== null) return worker;
  try {
    const w = factory ? factory() : selfWorker();
    w.onmessage = (e) => {
      const d = e.data || {}, job = running;
      if (w !== worker || !job || d.seq !== job.seq) return; // 已取代或逾時的結果直接丟棄
      if (d.op === "stage") { arm(job); if (job.onStage && !job.stale) job.onStage(d.i, d.n, d.t); return; }
      if (d.op === "part") { arm(job); for (const r of d.part) job.rows.push(r); return; }
      if (d.op === "result" && job.read) { GEN.set(job.rows, job.gen); keep(w, job.gen); }
      finish(job, d.op === "result" ? { via: "worker", out: d.out } : { via: "fallback", err: d });
    };
    w.onerror = w.onmessageerror = () => { if (w === worker) onBroken(); }; // 訊息反序列化失敗同樣降級
    worker = w;
  } catch {
    worker = false;
  }
  return worker;
}

function arm(job) {
  clearTimeout(job.timer);
  job.timer = setTimeout(() => {
    if (running !== job) return;
    stopWorker(); // 卡死的 Worker 不留，下一件重建
    finish(job, { via: "timeout" }); // B18：逾時不降級同步，避免主執行緒凍結
  }, limits[level]);
}

/** 已取消的工作還在算、後面又有人在等：給它 staleMs 收尾，時間到仍有人在等才換掉背景 */
function hurry() {
  const job = running;
  if (!job || !job.stale || job.staleTimer || !queue.length) return;
  job.staleTimer = setTimeout(() => {
    job.staleTimer = null;
    if (running !== job || !queue.length) return;
    stopWorker();
    finish(job, { via: "stale" });
  }, staleMs);
}

const pause = () => new Promise((r) => setTimeout(r, 0));

/** 記下背景有這份量測列，超過上限時丟掉最久沒用的 */
function keep(w, gen) {
  loaded = [...loaded.filter((g) => g !== gen), gen];
  while (loaded.length > KEEP_RUNS) w.postMessage({ op: "drop", gen: loaded.shift() });
}

/** 量測列還沒在背景時分批送過去；回傳 false 表示途中背景已被換掉 */
async function load(w, runs) {
  for (const { rows } of runs) {
    const gen = genOf(rows);
    if (!loaded.includes(gen)) {
      for (let i = 0; i < rows.length; i += PART_ROWS) {
        w.postMessage({ op: "rows", gen, part: rows.slice(i, i + PART_ROWS) });
        await pause();
        if (w !== worker) return false;
      }
    }
    keep(w, gen);
  }
  return true;
}

/** 傳給背景的回合：量測列以世代編號代表；_slices 是本機快取，不送 */
const runRef = ({ rows, _slices, ...meta }) => ({ gen: genOf(rows), meta });

/** 共用狀態裡回合設定以外的值（不含量測列、分析結果與函式）；setScope 會再蓋上回合設定 */
function baseState() {
  const out = {};
  for (const [k, v] of Object.entries(S)) if (!["rows", "A", "F", "selectedPad", "ai"].includes(k) && typeof v !== "function") out[k] = v;
  return out;
}

async function pump() {
  if (running || !queue.length) return;
  const job = (running = queue.shift());
  const w = getWorker();
  if (!w) { finish(job, { via: "fallback" }); return; }
  try {
    if (!(await load(w, job.runs))) return; // 換掉背景的那一方已處理這件
    if (running !== job) return;
    if (job.stale) { finish(job, { via: "stale" }); return; } // 送量測列時就取消了：列留在背景，不必再算
    arm(job);
    if (job.read) w.postMessage({ op: "read", seq: job.seq, gen: job.gen, bytes: job.read.bytes, opt: job.read.opt, size: PART_ROWS });
    else w.postMessage({ op: "call", seq: job.seq, fn: job.fn, base: baseState(), runs: job.runs.map(runRef), args: job.args });
  } catch {
    if (w === worker) onBroken();
  }
}

function request(fn, runs, args, extra) {
  const job = { seq: ++seq, fn, runs, args, timer: null, ...extra };
  const promise = new Promise((resolve) => { job.resolve = resolve; });
  queue.push(job);
  pump();
  hurry();
  return { job, promise };
}

/** 取消：排隊中的移除；計算中的讓它算完但不採用（見 hurry），stop 時立刻把整個背景換新 */
function cancel(job, stop) {
  if (queue.includes(job)) {
    queue = queue.filter((j) => j !== job);
    job.resolve({ via: "stale" });
  } else if (running === job && stop) {
    stopWorker();
    finish(job, { via: "stale" });
  } else if (running === job && !job.stale) {
    job.stale = true;
    job.resolve({ via: "stale" });
    hurry();
  }
}

/**
 * 在背景執行 engine-calc.mjs 的一個計算函式。
 * 回傳 { promise, cancel }；promise 得到 { via: "worker", out }、{ via: "fallback" }（改用同步計算）、{ via: "timeout" }（逾時，不得自動同步）或 { via: "stale" }（已取消）。
 */
export function calcInBackground(fn, runs, args) {
  const { job, promise } = request(fn, runs, args);
  return { promise, cancel: () => cancel(job, false) };
}

/**
 * 量測檔 → 量測列（engine-read.mjs 的 readRows）。大的文字檔在背景讀，讀出的量測列直接留在背景，之後的計算不必再送。
 * 要使用者回答的問題（鋼板厚度、高度單位、逗號、日期順序）照樣以帶 code 的錯誤丟出；背景不能用時改同步讀。
 */
export async function readMeasure(bytes, opt) {
  if (bytes.length < READ_MIN_BYTES || isXlsx(opt.name)) return readRows(bytes, opt);
  const rows = [];
  const { promise } = request("readRows", [], [], { read: { bytes, opt }, gen: ++genN, rows });
  const r = await promise;
  if (r.via === "worker") {
    const { boardInferred, ...out } = r.out;
    S.boardInferred = boardInferred; // 與同步讀檔相同：沒有板號欄時記下推定的每板焊墊數
    return { rows, ...out };
  }
  if (r.via === "timeout") throw slowError("背景讀檔"); // 不改用同步讀取以免畫面凍結
  if (r.err && r.err.asked) throw Object.assign(new Error(r.err.err), r.err.code ? { code: r.err.code } : {});
  return readRows(bytes, opt);
}

let detectJob = null;
/**
 * 大量資料時先在背景執行緒算好問題清單，放進主執行緒的快取（匯出、3D 與 AI 直接取用）。
 * 回傳 "cache"（已有結果）／"sync"（2 萬筆以下，同步路徑）／"worker"（背景算好）／
 * "fallback"（背景不可用或失敗，改同步計算）／"timeout"（逾時，不得自動同步）／"stale"（已被更新的請求取代）。
 * onStage(i, n, 名稱) 收到 11 階段進度。同一時間只留最新請求（清單外高 #8）。
 */
export async function prepareIssues(run, scope, onStage) {
  if (hasIssues(run, scope)) return "cache";
  if (run.rows.length <= WORKER_MIN_ROWS) return "sync";
  if (detectJob) cancel(detectJob, true);
  const { job, promise } = request("detectForTransfer", [run], [scope], { onStage });
  detectJob = job;
  const r = await promise;
  if (detectJob === job) detectJob = null;
  if (r.via === "worker") acceptIssues(run, scope, r.out);
  return r.via;
}

/**
 * 匯出與 AI 用：問題清單還沒算好時先在背景算，不在主執行緒算（會凍結畫面）。
 * 例如範圍只選幾片板時匯出全板的 DFM，全板的清單可能還沒算過。背景不能用時照舊同步。
 */
export async function ensureIssues(run, scope) {
  const via = await prepareIssues(run, scope);
  if (via === "stale") throw new Error("問題偵測被新的操作取代，請再按一次");
  if (via === "timeout") {
    waitLonger(true);
    throw new Error(`問題清單在背景計算太久，已停止。再按一次會等到算完（最長 ${waitText(limits[level])}，期間其他操作可以繼續）`);
  }
}

/** 測試注入假 Worker 工廠（傳 null 還原）；正式路徑不呼叫。ms 為逾時（數字或各級陣列），stale 為取消後的收尾時間 */
export function __setCalcWorkerFactoryForTest(f, ms, stale) {
  factory = f;
  limits = Array.isArray(ms) ? ms : ms ? [ms] : LIMITS_MS;
  staleMs = stale ?? STALE_MS;
  level = 0;
  stopWorker();
  if (running) { clearTimeout(running.timer); clearTimeout(running.staleTimer); }
  running = null;
  queue = [];
}

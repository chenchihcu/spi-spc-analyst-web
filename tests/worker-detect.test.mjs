// 健檢階段 2-2：問題偵測移背景執行緒。
// 假 Worker 以 structuredClone 模擬跨執行緒傳輸，跑與正式 Worker 相同的 detect-core；
// 驗證 Worker 路徑與同步路徑輸出一致、hpct 套回一致、門檻、降級、過期結果丟棄、rows 只傳一次。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";
import { runDetect } from "../src/next/detect-core.mjs";

const FULL = { group: "ALL", comp: null, from: 1, to: 0 };

/** 把範例回合複製成超過 2 萬筆（板號加後綴，其餘相同） */
function bigRun(E, copies = 8) {
  const base = E.sampleRuns()[0];
  const rows = [];
  for (let c = 0; c < copies; c++) for (const r of base.rows) rows.push({ ...r, board: `${r.board}#${c}` });
  return { ...base, rows };
}

function fakeWorkerFactory(stats) {
  return () => {
    let cur = null;
    const w = {
      onmessage: null,
      onerror: null,
      postMessage(msg) {
        const d = structuredClone(msg);
        if (d.op === "load") { stats.loads++; cur = { gen: d.gen, st: d.st }; return; }
        if (d.op !== "detect") return;
        stats.detects++;
        setTimeout(() => {
          try {
            if (!cur || cur.gen !== d.gen) throw new Error("stale");
            for (const k in d.set) cur.st[k] = d.set[k];
            const out = runDetect(cur.st, (i, n, t) => w.onmessage({ data: { op: "stage", seq: d.seq, gen: d.gen, i, n, t } }));
            w.onmessage({ data: structuredClone({ op: "result", seq: d.seq, gen: d.gen, F: out.F, meta: out.meta, hpct: out.hpct }) });
          } catch (er) {
            w.onmessage({ data: { op: "err", seq: d.seq, gen: d.gen, err: String(er.message || er) } });
          }
        }, 0);
      },
    };
    return w;
  };
}

test("Worker 路徑與同步路徑輸出一致，hpct 套回一致", async () => {
  const E = await loadEngine();
  const stats = { loads: 0, detects: 0 };
  E.__setDetectWorkerFactoryForTest(fakeWorkerFactory(stats));
  try {
    const run = bigRun(E);
    assert.ok(run.rows.length > E.WORKER_MIN_ROWS);
    const stages = [];
    const via = await E.prepareIssues(run, FULL, (i) => stages.push(i));
    assert.equal(via, "worker");
    assert.ok(stages.length > 0, "有收到進度階段");
    const workerProblems = JSON.stringify(E.computeView(run, FULL).result.problems);
    const workerHpct = run.rows.map((r) => (r.hpct === undefined ? null : r.hpct));
    // 同步路徑：新的 rows 參照不經快取重算
    const syncRun = { ...run, rows: run.rows.map((r) => ({ ...r })) };
    for (const r of syncRun.rows) delete r.hpct;
    const syncProblems = JSON.stringify(E.computeView(syncRun, FULL).result.problems);
    const syncHpct = syncRun.rows.map((r) => (r.hpct === undefined ? null : r.hpct));
    assert.equal(workerProblems, syncProblems, "問題清單與同步路徑相同");
    assert.deepEqual(workerHpct, syncHpct, "hpct 與同步路徑就地改寫的值相同");
    // 已有快取再準備一次直接命中
    assert.equal(await E.prepareIssues(run, FULL), "cache");
  } finally {
    E.__setDetectWorkerFactoryForTest(null);
  }
});

test("2 萬筆以下走同步，不建立 Worker", async () => {
  const E = await loadEngine();
  let made = 0;
  E.__setDetectWorkerFactoryForTest(() => { made++; throw new Error("不應建立"); });
  try {
    const run = E.sampleRuns()[0];
    assert.ok(run.rows.length <= E.WORKER_MIN_ROWS);
    assert.equal(await E.prepareIssues(run, FULL), "sync");
    assert.equal(made, 0);
  } finally {
    E.__setDetectWorkerFactoryForTest(null);
  }
});

test("Worker 不可用時降級同步，功能不壞", async () => {
  const E = await loadEngine();
  E.__setDetectWorkerFactoryForTest(() => { throw new Error("no worker"); });
  try {
    const run = bigRun(E);
    assert.equal(await E.prepareIssues(run, FULL), "fallback");
    const view = E.computeView(run, FULL);
    assert.ok(view.result && view.overview, "降級後同步計算仍產出畫面資料");
  } finally {
    E.__setDetectWorkerFactoryForTest(null);
  }
});

test("rows 只 load 一次，改設定只傳設定；舊請求標記 stale", async () => {
  const E = await loadEngine();
  const stats = { loads: 0, detects: 0 };
  E.__setDetectWorkerFactoryForTest(fakeWorkerFactory(stats));
  try {
    const run = bigRun(E);
    const first = E.prepareIssues(run, FULL);
    const second = E.prepareIssues(E.withSqDir(run, run.cfg.sqDir === "X" ? "Y" : "X"), FULL);
    assert.equal(await first, "stale", "被更新請求取代的舊請求回 stale");
    assert.equal(await second, "worker");
    assert.equal(stats.loads, 2, "取代舊 job 時 terminate 重建，rows 重傳一次（清單外高 #8）");
    // 再改一次設定：仍不重傳 rows
    const run2 = E.withSqDir(run, run.cfg.sqDir === "X" ? "Y" : "X");
    assert.equal(await E.prepareIssues(run2, FULL), "cache");
    const run3 = E.withStencil(run, 80);
    assert.equal(await E.prepareIssues(run3, FULL), "worker");
    assert.equal(stats.loads, 2, "改設定後仍不重傳 rows");
  } finally {
    E.__setDetectWorkerFactoryForTest(null);
  }
});

test("Worker 卡死逾時降級同步，不永久等待（清單外高 #7）", async () => {
  const E = await loadEngine();
  let terminated = 0;
  E.__setDetectWorkerFactoryForTest(() => ({
    onmessage: null, onerror: null, onmessageerror: null,
    postMessage() { /* 永不回應 */ },
    terminate() { terminated++; },
  }), 50);
  try {
    const run = bigRun(E);
    assert.equal(await E.prepareIssues(run, FULL), "fallback");
    assert.equal(terminated, 1, "逾時後 terminate 卡死的 Worker");
  } finally {
    E.__setDetectWorkerFactoryForTest(null);
  }
});

test("Worker messageerror 降級同步（清單外高 #7）", async () => {
  const E = await loadEngine();
  E.__setDetectWorkerFactoryForTest(() => {
    const w = {
      onmessage: null, onerror: null, onmessageerror: null,
      postMessage(msg) { if (msg.op === "detect") setTimeout(() => w.onmessageerror && w.onmessageerror({}), 0); },
      terminate() {},
    };
    return w;
  });
  try {
    assert.equal(await E.prepareIssues(bigRun(E), FULL), "fallback");
  } finally {
    E.__setDetectWorkerFactoryForTest(null);
  }
});

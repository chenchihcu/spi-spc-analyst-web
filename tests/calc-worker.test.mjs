// 健檢 M10：超過 2 萬筆時，統計計算在背景執行緒做。
// 假 Worker 以 structuredClone 模擬跨執行緒傳輸，跑與正式 Worker 相同的 calc-host（獨立的模組實例，狀態不共用）。
// 驗證：每個計算的背景結果與同步結果逐位元相同（含 NaN、-0）、hpct 套回一致、門檻、降級、排隊取消、量測列只送一次。
import test from "node:test";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { Worker } from "node:worker_threads";
import { loadEngine } from "./_engine-bundle.mjs";
import { createCalcHost } from "../src/next/calc-host.mjs";
import { renderNextHtml } from "../tools/build-next.mjs";
import { syntheticCsv } from "../tools/ui-responsiveness.mjs";

const FULL = { group: "ALL", comp: null, from: 1, to: 0 };

/** 把範例回合複製成超過 2 萬筆（板號加後綴，數值加入可重現的變化） */
function bigRun(E, copies = 8) {
  const base = E.sampleRuns()[0];
  const rows = [];
  for (let c = 0; c < copies; c++) base.rows.forEach((r, i) => rows.push({ ...r, board: `${r.board}#${c}`, volume: r.volume + ((i * 7 + c) % 9) - 4 }));
  return { ...base, rows };
}
/** 同步計算的對照組：量測列另外複製，不會用到背景路徑放進來的快取 */
const copyOf = (run) => ({ ...run, rows: run.rows.map((r) => { const o = { ...r }; delete o.hpct; return o; }) });

/** 大物件逐位元比對；不用 assert 的差異輸出，幾萬筆的差異會用光記憶體 */
const same = (got, want, what) => assert.ok(isDeepStrictEqual(got, want), `${what} 與同步結果不同`);

function hostWorker(stats = {}) {
  Object.assign(stats, { made: 0, rows: 0, calls: [], terminated: 0, ...stats });
  return () => {
    stats.made++;
    let dead = false;
    const w = { onmessage: null, onerror: null, onmessageerror: null, terminate() { dead = true; stats.terminated++; } };
    const send = (m) => { const data = structuredClone(m); setTimeout(() => { if (!dead) w.onmessage({ data }); }, 0); };
    const handle = createCalcHost(send);
    w.postMessage = (msg) => {
      const d = structuredClone(msg);
      if (d.op === "rows") stats.rows += d.part.length;
      if (d.op === "call") stats.calls.push(d.fn);
      setTimeout(() => { if (!dead) handle(d); }, 0);
    };
    return w;
  };
}
/** 加工廠橫排（% 格式）大檔：1,200 個焊墊 × 20 片板 */
function wideCsv() {
  const head = ["Component ID", "PAD ID"], lines = [];
  for (let b = 1; b <= 20; b++) head.push(`Height(%)${b}`, `Volume(%)${b}`, `Area(%)${b}`, `Result${b}`);
  for (let p = 0; p < 1200; p++) {
    const cells = [`U${Math.floor(p / 4) + 1}_1`, String((p % 4) + 1)];
    for (let b = 1; b <= 20; b++) cells.push((100 + Math.sin(p * 7 + b * 3) * 6).toFixed(1), (102 + Math.cos(p * 5 + b) * 8).toFixed(1), (99 + Math.sin(p + b)).toFixed(1), "PASS");
    lines.push(cells.join(","));
  }
  return [head.join(","), ...lines].join("\n");
}
async function withWorker(E, factory, fn, ms) {
  E.__setCalcWorkerFactoryForTest(factory, ms);
  try { return await fn(); } finally { E.__setCalcWorkerFactoryForTest(null); }
}

test("每個計算的背景結果與同步結果逐位元相同", async () => {
  const E = await loadEngine();
  await withWorker(E, hostWorker(), async () => {
    const run = bigRun(E), ref = copyOf(run);
    const group = E.runFacts(run).groups[0], comp = E.compsOf(run, "ALL")[1].key;
    const scopes = [FULL, { ...FULL, group }, { ...FULL, comp }, { ...FULL, from: 3, to: 90 }];
    const aoi = E.aoiSample(run);
    const cases = [];
    for (const s of scopes) {
      cases.push(["computeView", s]);
      for (const metric of ["volume", "height"]) {
        for (const chart of ["xbars", "ewma", "p"]) cases.push(["computeItem", s, { metric, chart, pad: null }]);
        cases.push(["computeControlExt", s, { metric, dims: ["area", "height"] }], ["computeIssueExt", s, { metric, matrixBy: "comp", boxBy: "group", factor: "pressure" }],
          ["computeCapExt", s, { metric, boxBy: "pad", win: 5 }], ["computeDetail", s, { metric, board: null, pad: null }], ["computeStatsList", s, { metric }],
          ["computeDeepExt", s, { metric, bins: 10, alignBoard: null, rel: "specScatter" }], ["computeRelations", s, { metric }], ["computeBinRows", s, { metric, chart: "xbars", pad: null }, 5], ["boardVsAll", s, metric, "B03#1"]);
      }
    }
    cases.push(["computeDfm"], ["computeAoi", aoi, "volume", 10], ["computeDoe", "vol"]);
    for (const [fn, ...args] of cases) {
      const r = await E.calcInBackground(fn, [run], args).promise;
      assert.equal(r.via, "worker", fn);
      same(r.out, structuredClone(E[fn](ref, ...args)), `${fn} ${JSON.stringify(args).slice(0, 120)}`);
    }
    const b = bigRun(E, 9);
    const r = await E.calcInBackground("computeCompare", [run, b], ["volume"]).promise;
    same(r.out, structuredClone(E.computeCompare(ref, copyOf(b), "volume")), "回合比較");
  });
});

test("問題偵測：背景與同步輸出一致，hpct 套回一致，有進度", async () => {
  const E = await loadEngine();
  await withWorker(E, hostWorker(), async () => {
    const run = bigRun(E), ref = copyOf(run), stages = [];
    assert.ok(run.rows.length > E.WORKER_MIN_ROWS);
    assert.equal(await E.prepareIssues(run, FULL, (i) => stages.push(i)), "worker");
    assert.ok(stages.length > 0, "有收到進度階段");
    const got = run.rows.map((r) => r.hpct); // 先取值：下面的同步計算會自己改寫 hpct
    const want = structuredClone(E.computeView(ref, FULL));
    assert.ok(got.some((v) => v > 0));
    same(got, ref.rows.map((r) => r.hpct), "背景帶回的 hpct");
    same(structuredClone(E.computeView(run, FULL)), want, "沿用背景問題清單的總覽");
    assert.equal(await E.prepareIssues(run, FULL), "cache");
  });
});

test("改鋼板設定後，背景用新設定計算，量測列不重送", async () => {
  const E = await loadEngine(), stats = {};
  await withWorker(E, hostWorker(stats), async () => {
    const run = bigRun(E), g = E.stencilView(run).rows[0].g;
    for (const next of [run, E.withStencil(run, 80), E.withSqDir(run, "X"), E.withAperture(run, g, "red", 30), E.withZoneAdded(E.withStepOn(run, true))]) {
      const r = await E.calcInBackground("computeView", [next], [FULL]).promise;
      same(r.out, structuredClone(E.computeView(copyOf(next), FULL)), "改設定後的總覽");
    }
    assert.equal(stats.rows, run.rows.length, "量測列只送一次");
    assert.equal(stats.made, 1);
  });
});

test("2 萬筆以下走同步，不建立 Worker", async () => {
  const E = await loadEngine();
  let made = 0;
  await withWorker(E, () => { made++; throw new Error("不應建立"); }, async () => {
    assert.equal(await E.prepareIssues(E.sampleRuns()[0], FULL), "sync");
    assert.equal(made, 0);
  });
});

test("背景不可用、訊息錯誤降級同步；卡死逾時回 timeout 不自動同步（清單外高 #7、B18）", async () => {
  const E = await loadEngine();
  const silent = (st) => () => ({ postMessage() {}, terminate() { st.n++; } });
  const st = { n: 0 };
  await withWorker(E, () => { throw new Error("no worker"); }, async () => {
    assert.equal(await E.prepareIssues(bigRun(E), FULL), "fallback");
    assert.equal((await E.calcInBackground("computeView", [bigRun(E)], [FULL]).promise).via, "fallback");
  });
  await withWorker(E, silent(st), async () => {
    assert.equal(await E.prepareIssues(bigRun(E), FULL), "timeout", "B18：逾時不得降級同步凍結畫面");
    assert.equal(st.n, 1, "逾時後 terminate 卡死的 Worker");
  }, 50);
  await withWorker(E, () => {
    const w = { postMessage(m) { if (m.op === "call") setTimeout(() => w.onmessageerror({}), 0); }, terminate() {} };
    return w;
  }, async () => {
    const run = bigRun(E);
    const all = await Promise.all([E.prepareIssues(run, FULL), E.calcInBackground("computeView", [run], [FULL]).promise.then((r) => r.via)]);
    assert.deepEqual(all, ["fallback", "fallback"], "計算中與排隊中的都降級");
  });
});

test("計算丟錯時回 fallback，後面的計算照常", async () => {
  const E = await loadEngine();
  await withWorker(E, hostWorker(), async () => {
    const run = bigRun(E);
    assert.equal((await E.calcInBackground("computeItem", [run], [FULL, null]).promise).via, "fallback");
    assert.equal((await E.calcInBackground("computeDoe", [run], ["vol"]).promise).via, "worker");
  });
});

test("只留最新：新的偵測取代舊的，排隊中的計算可取消", async () => {
  const E = await loadEngine(), stats = {};
  await withWorker(E, hostWorker(stats), async () => {
    const run = bigRun(E);
    const first = E.prepareIssues(run, FULL), second = E.prepareIssues(E.withSqDir(run, "X"), FULL);
    assert.equal(await first, "stale", "被取代的舊請求回 stale");
    assert.equal(await second, "worker");
    const a = E.calcInBackground("computeView", [run], [FULL]), b = E.calcInBackground("computeDfm", [run], []), c = E.calcInBackground("computeDoe", [run], ["vol"]);
    b.cancel();
    assert.deepEqual([(await a.promise).via, (await b.promise).via, (await c.promise).via], ["worker", "stale", "worker"]);
    assert.ok(!stats.calls.includes("computeDfm"), "取消的計算沒有送出");
  });
});

test("讀大檔：背景讀出的量測列與說明和同步讀檔相同，讀完直接計算不重送；要回答的問題照樣丟出", async () => {
  const E = await loadEngine(), stats = {};
  const csv = syntheticCsv(12, 1750), bytes = new TextEncoder().encode(csv + "\nB001,C1,C1-1,PKG1,0,0,0.3,1.1,前,x,99,98,1,1");
  const wide = new TextEncoder().encode(wideCsv());
  E.__setCalcWorkerFactoryForTest(() => { throw new Error("no worker"); });
  const want = await E.runFromFile("L_TOP.csv", bytes), wantWide = await E.runFromFile("W_TOP.csv", wide, { stencil: 100 });
  await withWorker(E, hostWorker(stats), async () => {
    const got = await E.runFromFile("L_TOP.csv", bytes);
    const body = ({ id: _i, ...r }) => r;
    same(body(got), body(want), "讀出的量測列");
    assert.ok(got.readNotes.length > 0, "略過與覆蓋的說明一起帶回");
    const r = await E.calcInBackground("computeView", [got], [FULL]).promise;
    same(r.out, structuredClone(E.computeView(want, FULL)), "讀檔後的總覽");
    assert.equal(stats.rows, 0, "量測列已在背景，沒有重送");

    await assert.rejects(E.runFromFile("W_TOP.csv", wide), (e) => e.code === "stencil" && /鋼板厚度/.test(e.message));
    same(body(await E.runFromFile("W_TOP.csv", wide, { stencil: 100 })), body(wantWide), "橫排檔讀出的量測列");
    await assert.rejects(E.runFromFile("bad.csv", new TextEncoder().encode("a,b\n" + "x,y\n".repeat(100000))), (e) => e.code === "columns" && /找不到數值欄位/.test(e.message));
  });
});

test("首頁自己的程式可以在沒有 document／window 的背景執行緒啟動並計算", async () => {
  // 正式站的 Worker 就是首頁那一段 script；任何模組在載入時直接碰畫面，背景會啟動失敗並悄悄降級成同步計算
  const html = await renderNextHtml();
  const from = html.indexOf("<script>\n") + 8, code = html.slice(from, html.lastIndexOf("</script>"));
  const shim = 'const { parentPort } = require("node:worker_threads"); globalThis.self = globalThis; globalThis.postMessage = (m, t) => parentPort.postMessage(m, t); parentPort.on("message", (data) => self.onmessage({ data }));\n';
  const w = new Worker(shim + code, { eval: true });
  try {
    const E = await loadEngine(), run = E.sampleRuns()[0], { rows, ...meta } = run;
    const reply = new Promise((ok, no) => { w.on("error", (e) => no(new Error(String(e.message).slice(0, 300)))); w.on("message", (m) => { if (m.op !== "stage") ok(m); }); });
    w.postMessage({ op: "rows", gen: 1, part: rows });
    w.postMessage({ op: "call", seq: 1, fn: "computeView", base: {}, runs: [{ gen: 1, meta }], args: [FULL] });
    const m = await reply;
    assert.equal(m.op, "result", m.err);
    same(m.out, structuredClone(E.computeView(copyOf(run), FULL)), "computeView");
  } finally { await w.terminate(); }
});

// 稽核批次11-A（B1/D1/B18/FE7）：
// B1 無規格分享不得旁路中央閘門：外部 cfg 缺規格來源／料號規格無 id 一律正規化為無規格，
//    無規格回合不得建立分享包，開啟分享不得直接進分析。
// D1 連板子板 figure 複合鍵：同名焊墊／元件在不同子板是不同身分，板面圖與代表焊墊不得合併。
// B18 Worker 逾時回 timeout（呼叫端不得自動同步凍結）；取消的舊計算不得一直堵住新計算。
// FE7 CSV 未閉合引號拋錯揭露，不得靜默吞掉後段列。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadEngine } from "./_engine-bundle.mjs";
import { csvTable } from "../src/domain/import.mjs";
import { padReps } from "../src/core/stats-base.mjs";

const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
const row = (over = {}) => ({ board: "B1", pad: "U1-1", comp: "U1", group: "G1", volume: 100, height: 120, area: 100, offx: 0, offy: 0, x: 0, y: 0, ...over });

test("B1：分享 cfg 無有效規格來源正規化為 none；有效 sample／part+id 保留", async () => {
  const E = await loadEngine();
  const mk = (cfg) => E.runsFromShare({ runs: [{ name: "x", rows: [row()], metrics: ["volume"], cfg }] })[0];
  assert.equal(mk({}).cfg.specSrc, "none", "缺 specSrc 不得預設示範規格");
  assert.equal(mk({ specSrc: "part", partSpec: null }).cfg.specSrc, "none", "part 無規格 id 不得放行");
  assert.equal(mk({ specSrc: "part", partSpec: { part: "PN" } }).cfg.specSrc, "none");
  assert.equal(mk({ specSrc: "custom" }).cfg.specSrc, "none", "未知來源不得放行");
  assert.equal(mk({ specSrc: "none" }).cfg.specSrc, "none");
  assert.equal(mk({ specSrc: "sample" }).cfg.specSrc, "sample");
  const part = mk({ specSrc: "part", partSpec: { id: "abc", part: "PN" } });
  assert.equal(part.cfg.specSrc, "part");
  assert.equal(part.cfg.partSpec.id, "abc");
});

test("B1：無規格回合 sharePackOf 拋錯；開啟分享的畫面閘門不直接進分析", async () => {
  const E = await loadEngine();
  const base = E.sampleRuns()[0];
  const noSpec = { ...base, cfg: { ...base.cfg, specSrc: "none", partSpec: null } };
  assert.throws(() => E.sharePackOf(noSpec, null, { metric: "volume", group: "ALL" }), /規格/);
  const badPart = { ...base, cfg: { ...base.cfg, specSrc: "part", partSpec: null } };
  assert.throws(() => E.sharePackOf(badPart, null, { metric: "volume", group: "ALL" }), /規格/);
  const app = readFileSync(new URL("../src/next/App.tsx", import.meta.url), "utf8");
  const shareOpen = app.slice(app.indexOf("openShare(fetch"), app.indexOf("openShare(fetch") + 1200);
  assert.match(shareOpen, /specSrc/, "開啟分享須檢查規格來源再決定是否進分析");
});

test("D1：板面圖同名焊墊不同子板分開，選取鍵不碰撞", async () => {
  const E = await loadEngine();
  const base = E.sampleRuns()[0];
  const rows = [
    row({ board: "P1-1", figure: "1", volume: 100, x: 0 }),
    row({ board: "P1-2", figure: "2", volume: 60, x: 50 }),
    row({ board: "P2-1", figure: "1", volume: 102, x: 0 }),
    row({ board: "P2-2", figure: "2", volume: 62, x: 50 }),
  ];
  const run = { ...base, rows, metrics: ["volume", "height", "area", "offx", "offy"] };
  const d = E.computeDetail(run, FULL, { metric: "volume", board: null, pad: null });
  assert.equal(d.map.points.length, 2, "兩個子板的同名焊墊是兩個位置");
  assert.notEqual(d.map.points[0].key, d.map.points[1].key);
  const fig2 = d.map.points.find((p) => p.x === 50);
  assert.ok(fig2, "子板 2 位置存在");
  assert.match(fig2.label || fig2.key, /子板 2/);
  const sel = E.computeDetail(run, FULL, { metric: "volume", board: null, pad: fig2.key });
  assert.ok(sel.pad);
  assert.deepEqual(sel.pad.trend.map((t) => t.board), ["P1-2", "P2-2"], "只看子板 2 的板");
});

test("D1：padReps 以 figure＋pad 為身分，同子板跨板仍去重", () => {
  const reps = padReps([
    row({ board: "P1-1", figure: "1" }), row({ board: "P1-2", figure: "2" }),
    row({ board: "P2-1", figure: "1" }), row({ board: "P2-2", figure: "2" }),
    row({ board: "B1", figure: undefined, pad: "U2-1" }),
  ]);
  assert.equal(reps.length, 3);
});

test("B18：Worker 逾時回 timeout 而非 fallback，呼叫端不自動同步", async () => {
  const E = await loadEngine();
  const silent = () => ({ postMessage() {}, terminate() {} });
  E.__setCalcWorkerFactoryForTest(silent, 40);
  try {
    const base = E.sampleRuns()[0];
    const r = await E.calcInBackground("computeView", [base], [FULL]).promise;
    assert.equal(r.via, "timeout");
    const rows = [];
    for (let c = 0; c < 8; c++) base.rows.forEach((x) => rows.push({ ...x, board: `${x.board}#${c}` }));
    assert.equal(await E.prepareIssues({ ...base, rows }, FULL), "timeout");
  } finally { E.__setCalcWorkerFactoryForTest(null); }
  const useCalc = readFileSync(new URL("../src/next/use-calc.tsx", import.meta.url), "utf8");
  assert.match(useCalc, /timeout/, "useCalcs 須分辨 timeout，不得 runSync 凍結");
  const app = readFileSync(new URL("../src/next/App.tsx", import.meta.url), "utf8");
  assert.match(app, /timeout/, "prepareIssues 逾時須揭露／重試，不得直接進同步計算");
});

test("B18：取消後還在算的舊工作擋住新工作時，收尾時間一到就換掉 Worker", async () => {
  // #413 審查後改為：取消不立刻換 Worker（量測列與問題清單會不見），有新工作在等、超過收尾時間才換
  const E = await loadEngine();
  let made = 0, terminated = 0;
  const factory = () => { made++; return { postMessage() {}, terminate() { terminated++; } }; };
  const until = async (fn) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > 5000) throw new Error("逾時"); await new Promise((r) => setTimeout(r, 5)); } };
  E.__setCalcWorkerFactoryForTest(factory, 5000, 30);
  try {
    const base = E.sampleRuns()[0];
    const a = E.calcInBackground("computeView", [base], [FULL]);
    await until(() => made === 1);
    await new Promise((r) => setTimeout(r, 20)); // 等 pump 把工作送出（load 分批讓出主執行緒）
    a.cancel();
    assert.equal((await a.promise).via, "stale", "取消立刻有結果");
    assert.equal(terminated, 0, "沒有人在等時不換");
    const b = E.calcInBackground("computeView", [base], [FULL]);
    await until(() => made === 2);
    assert.equal(terminated, 1, "不回應的舊工作不會一直堵住後面的");
    b.cancel();
    await b.promise;
  } finally { E.__setCalcWorkerFactoryForTest(null); }
});

test("FE7：CSV 未閉合引號拋錯揭露（含列號），正常引號照常解析", () => {
  assert.throws(() => csvTable('Board,Pad,Volume\nB1,"U1-1,100\nB2,U1-2,101\n'), /引號未關閉|未閉合/);
  assert.throws(() => csvTable('Board,Pad\nB1,"U1\n'), /第 2 列/);
  const ok = csvTable('Board,Pad,Volume\nB1,"U1,1",100\nB2,"U""2",101\n');
  assert.deepEqual(ok.data, [["B1", "U1,1", "100"], ["B2", 'U"2', "101"]]);
});

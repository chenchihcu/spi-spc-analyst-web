// 驗收第 7 項：板序由整個檔案一次決定，每個群組、每個量測項目共用；不能因為某個焊墊缺一片板就把那片排到最後。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";

const E = await loadEngine();
const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
const load = (csv, opt) => E.runFromFile("a_TOP.csv", new TextEncoder().encode(csv), opt);
const B = (n) => Array.from({ length: n }, (_, i) => "B" + String(i + 1).padStart(2, "0"));
const trend = (run, scope = FULL, metric = "volume") => E.computeItem(run, scope, { metric, chart: "xbars" }).main.pts.map((p) => p.lab);

/** 橫排（一列一焊墊）：C1 兩個焊墊、C2 兩個焊墊；miss(pad,b,k) 為 true 的格子空白 */
function wide(nb, miss) {
  const head = ["Component ID", "PAD ID"], out = [];
  for (let b = 1; b <= nb; b++) head.push(`Height(%)${b}`, `Volume(%)${b}`, `Area(%)${b}`, `Result${b}`);
  out.push(head.join(","));
  ["C1_1,1", "C1_1,2", "C2_1,1", "C2_1,2"].forEach((id, i) => {
    const c = [id];
    for (let b = 1; b <= nb; b++) for (const k of ["h", "v", "a", "r"]) c.push(miss(i, b, k) ? "" : k === "r" ? "PASS" : String(100 + b + i / 10));
    out.push(c.join(","));
  });
  return out.join("\n") + "\n";
}

test("第一個焊墊缺第 3 片：第 3 片仍排第 3，數值也對得上", async () => {
  const run = await load(wide(12, (i, b) => i === 0 && b === 3), { stencil: 120 });
  assert.deepEqual(E.runFacts(run).boards, B(12));
  assert.deepEqual(trend(run), B(12));
  const m = E.computeView(run, FULL).overview.metrics.find((x) => x.key === "volume");
  for (let i = 1; i < 12; i++) assert.ok(m.trend[i] > m.trend[i - 1], "每片平均遞增，順序錯就會折返");
});

test("某一群組的第一個焊墊缺板、或只缺一個量測項目：該群組與該項目的板序也相同", async () => {
  const run = await load(wide(12, (i, b, k) => (i === 2 && b === 5) || (i === 0 && b === 2 && k === "v")), { stencil: 120 });
  assert.deepEqual(trend(run), B(12));
  assert.deepEqual(trend(run, { ...FULL, group: "C2" }), B(12));
  assert.deepEqual(trend(run, { ...FULL, group: "C1" }), B(12));
  assert.deepEqual(trend(run, FULL, "area"), B(12));
});

test("兩個焊墊各缺不同板、沒有一個焊墊是完整的：仍依板號排", async () => {
  const run = await load(wide(9, (i, b) => (i % 2 ? [2, 4, 7].includes(b) : [3, 5, 8].includes(b))), { stencil: 120 });
  assert.deepEqual(E.runFacts(run).boards, B(9));
});

const HEAD = "Board,Component,Pad,Volume(%),Height(um),Area(%)";
test("直排檔、板號是序號（不是連號）：沿用檔案裡的先後，不改成字母順序", async () => {
  const sn = ["SN90", "SN12", "ZX3", "SN45"];
  const run = await load([HEAD, ...sn.flatMap((b) => [1, 2, 3].map((p) => `${b},U1,${p},10${p},120,100`))].join("\n"));
  assert.deepEqual(E.runFacts(run).boards, sn);
});

test("範圍選第 1–3 片：取到的是最前面 3 片", async () => {
  const run = await load(wide(12, (i, b) => i === 0 && b === 3), { stencil: 120 });
  assert.deepEqual(trend(run, { ...FULL, from: 1, to: 3 }), B(3));
});

const timed = (times, date = "") => [(date ? "Date,Time," : "Time,") + HEAD, ...times.flatMap((t, i) => [1, 2, 3, 4].map((p) => `${date ? date + "," : ""}${t},B${i + 1},U1,${p},10${p},120,100`))].join("\n");
test("只有時間、跨過午夜：先後正確，間隔不會變成倒退或 24 小時，並說明是推定的", async () => {
  const run = await load(timed(["23:40:00", "23:50:00", "00:00:00", "00:10:00", "00:20:00"]));
  assert.deepEqual(E.runFacts(run).boards, ["B1", "B2", "B3", "B4", "B5"]);
  const ts = E.runFacts(run).boards.map((b) => run.rows.find((r) => r.board === b).ts);
  for (let i = 1; i < ts.length; i++) assert.equal(ts[i] - ts[i - 1], 600000);
  assert.ok(run.readNotes.some((n) => /^推定：只有時間沒有日期/.test(n)), run.readNotes.join("\n"));
});

test("只有時間、沒有跨午夜：照時間排，沒有說明", async () => {
  const run = await load(timed(["08:20:00", "08:00:00", "08:10:00"]));
  assert.deepEqual(E.runFacts(run).boards, ["B2", "B3", "B1"]);
  assert.deepEqual(run.readNotes, []);
});

test("有日期與時間：照時間排；少數板沒有時間時留在檔案裡的相鄰位置", async () => {
  const csv = timed(["08:20:00", "08:30:00", "", "08:50:00"], "2026-12-01").replace(/2026-12-01,,B3/g, ",,B3");
  assert.deepEqual(E.runFacts(await load(csv)).boards, ["B1", "B2", "B3", "B4"]);
});

test("資料完整的橫排檔：量測列順序不變（結果逐位元相同）", async () => {
  const run = await load(wide(6, () => false), { stencil: 120 });
  assert.deepEqual(run.rows.slice(0, 7).map((r) => `${r.pad}|${r.board}`), [...B(6).map((b) => "C1-1|" + b), "C1-2|B01"]);
});

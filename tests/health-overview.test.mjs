// 健康檢查（2026-12-27）待修第 4、6、10、11 項：總覽結論、證據清單、熱圖與盒鬚圖的排序、PDF 的 X̄ 管制狀態。
// 另補健康檢查時改壞程式卻沒有測試變紅的 4 處：熱圖 1.33 分級、位置圖顏色方向、CSV 欄位對調、規格界限相等。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";
import { btn, openWith, until } from "./_open-csv.mjs";
import * as core from "../src/core/core.mjs";
import { cpkBand, heatRows } from "../src/app/overview.mts";
import { ctlStatus } from "../src/app/ctl-status.mts";
import { mapFill } from "../src/app/detail.mts";
import { evidenceTarget } from "../src/app/evidence.mts";

const E = await loadEngine();
const ALL = { group: "ALL", comp: null, from: 1, to: 0 };
const HEAD = "板號,元件位號,焊墊,元件群組,高度 µm,面積,體積";
const load = (csv, opt) => E.runFromFile("m_TOP.csv", new TextEncoder().encode(csv), { stencil: 120, side: "TOP", ...opt });
const two = (n) => String(n).padStart(2, "0");
/** boards 片板 × 群組 × 5 個焊墊；cell(b, g, p) 回傳 [高度, 面積, 體積] */
function csv(groups, cell, boards = 20) {
  const L = [HEAD];
  for (let b = 1; b <= boards; b++) for (const g of groups) for (let p = 1; p <= 5; p++) L.push([`B${two(b)}`, `${g}1`, `${g}1-${p}`, g, ...cell(b, g, p)].join(","));
  return L.join("\n");
}
const w = (b, p) => ((b * 7 + p * 3) % 5) - 2;   // −2…2 的固定小變動
const G6 = ["AA", "BB", "CC", "DD", "EE", "FF"];
const concl = async (c, opt) => E.computeView(await load(c, opt), ALL).overview.conclusion;

test("結論：整批偏高時，說出主要不良、偏多少、到處都有", async () => {
  // 每個群組高度都偏高；焊墊 1、2 每片板都過高（> 150），共 240 個不良
  const c = await concl(csv(G6, (b, g, p) => [(p <= 2 ? 156 : 138) + w(b, p), 100 + w(b, p), 105 + w(b, p)]));
  assert.equal(c.length, 3);
  assert.equal(c[0], "不良以「高度過高」為主：240 個不良焊墊裡有 240 個（100%）。");
  assert.match(c[1], /^高度平均 1\d\d(\.\d)? µm，比目標 120 高 \d+(\.\d)?（\d+(\.\d)?%）；6 個群組裡有 6 個平均偏高。$/);
  assert.equal(c[2], "「高度過高」出現在每一片板（共 20 片）、每一個群組（共 6 個），不是集中在少數位置。");
  assert.doesNotMatch(c.join(""), /鋼板|刮刀|印刷壓力|原因|建議/, "只說問題，不寫根因");
});

test("結論：集中在一片板或一個群組時點名，不說整批", async () => {
  const oneBoard = await concl(csv(G6, (b, g, p) => [120 + w(b, p), 100 + w(b, p), (b === 7 ? 60 : 100) + w(b, p)]));
  assert.match(oneBoard[0], /^不良以「少錫」為主：30 個不良焊墊裡有 30 個（100%）。$/);
  assert.equal(oneBoard[2], "「少錫」有 100% 集中在 B07 這片板。");
  const oneGroup = await concl(csv(G6, (b, g, p) => [120 + w(b, p), 100 + w(b, p), (g === "DD" ? 150 : 100) + w(b, p)]));
  assert.match(oneGroup[0], /「多錫」為主：100 個/);
  assert.match(oneGroup[1], /6 個群組裡有 \d 個平均偏高/);
  assert.equal(oneGroup[2], "「多錫」有 100% 集中在群組 DD。");
});

test("結論：沒有單一主要類型、沒有不良、沒有規格時都是完整的句子", async () => {
  const mixed = await concl(csv(G6, (b, g, p) => [g === "AA" ? 160 : 120 + w(b, p), g === "BB" ? 140 : 100 + w(b, p), g === "CC" ? 60 : 100 + w(b, p)]));
  assert.match(mixed[0], /^不良分散在 3 種類型，最多的是「.+」：300 個不良焊墊裡有 100 個（33%）。$/);
  const ok = csv(G6, (b, g, p) => [120 + w(b, p), 100 + w(b, p), 100 + w(b, p)]);
  assert.deepEqual(await concl(ok), ["沒有超出規格的焊墊，各項目最差群組的 Cpk 都在 1.33 以上。"]);
  const wide = await concl(csv(G6, (b, g, p) => [120 + w(b, p), 100 + w(b, p), g === "EE" ? 116 + w(b, p) * 5 : 100 + w(b, p)]));
  assert.match(wide[0], /^沒有超出規格的焊墊，但體積的能力不足：最差群組 EE 的 Cpk 0\.\d\d，低於 1\.33。$/);
  const st = { ...core.S, rows: core.sampleData(), metrics: ["volume", "height", "area"], metric: "volume", group: "ALL", comp: null, specs: {}, specsG: null, stencil: 120, heightUnit: "unknown" };
  const { buildOverview } = await import("../src/app/overview.mts");
  assert.deepEqual(buildOverview(st).conclusion, ["沒有規格界限，無法判定不良。"]);
  // 高度單位未知：高度不判定，其餘照算，不出現 undefined／NaN
  const un = buildOverview({ ...st, specs: JSON.parse(JSON.stringify(core.DEF_SPECS)) }).conclusion;
  assert.ok(un.length >= 1); assert.doesNotMatch(un.join(""), /undefined|NaN|高度過高/);
});

test("熱圖：群組由最差到最好；高度與高度 % 完全相同時併成一列；1.33 與 1.0 的分級", async () => {
  const run = await load(csv(G6, (b, g, p) => [120 + w(b, p), 100 + w(b, p), 100 + G6.indexOf(g) * 5 + w(b, p)]));
  const ov = E.computeView(run, ALL).overview;
  const worst = ov.groups.map((_, j) => Math.min(...ov.heat.map((r) => r[j].cpk).filter(Number.isFinite)));
  assert.deepEqual(worst, [...worst].sort((a, b) => a - b)); assert.equal(ov.groups[0], "FF");
  ov.heat.forEach((r) => assert.deepEqual(r.map((c) => c.group), ov.groups));
  assert.deepEqual(heatRows(ov).map((r) => r.key), ["volume", "area", "height"]);
  assert.match(heatRows(ov)[2].label, /^高度、高度 %/);
  const diff = { ...ov, heat: ov.heat.map((r, i) => (ov.metrics[i].key === "hpct" ? r.map((c) => ({ ...c, cpk: c.cpk + 0.01 })) : r)) };
  assert.equal(heatRows(diff).length, 4, "數字不同時兩列都留");
  assert.deepEqual([0.999, 1, 1.329, 1.33, NaN].map(cpkBand), ["bad", "warn", "warn", "ok", "na"]);
});

test("盒鬚圖：超過上限時列出 Ppk 最低的，由低到高", async () => {
  const gs = Array.from({ length: 32 }, (_, i) => `G${two(i + 1)}`);
  const run = await load(csv(gs, (b, g, p) => [120 + w(b, p), 100 + w(b, p), 100 + (Number(g.slice(1)) - 1) * 0.9 + w(b, p)]));   // G32 最偏、最差
  const d = E.computeIssueExt(run, ALL, { metric: "volume", matrixBy: "comp", boxBy: "group", factor: "pressure" }).diag;
  assert.equal(d.boxTotal, 32); assert.equal(d.boxBySpec, true);
  assert.deepEqual(d.box.slice(0, 3).map((b) => b.label), ["G32", "G31", "G30"]);
  const c = E.computeCapExt(run, ALL, { metric: "volume", boxBy: "pad", win: 5 });
  assert.equal(c.boxTotal, 160); assert.equal(c.box.length, 30);
  assert.ok(c.box.slice(0, 5).every((b) => b.lab.startsWith("G32")), c.box.slice(0, 5).map((b) => b.lab).join());
  assert.equal(E.computeCapExt(run, ALL, { metric: "volume", boxBy: "group", win: 5 }).box[0].lab, "G32");
  assert.deepEqual(E.computeCapExt(run, ALL, { metric: "volume", boxBy: "board", win: 5 }).box.slice(0, 2).map((b) => b.lab), ["B01", "B02"], "板維持板序");
});

test("PDF 管制狀態：每個項目各自判定，與選到哪個項目無關", async () => {
  const run = await load(csv(G6, (b, g, p) => [120 + w(b, p) + (b === 9 ? 20 : 0), 100 + w(b, p), 100 + w(b, p)], 30));
  const st = { ...core.S, rows: run.rows, metrics: ["volume", "height", "area"], group: "ALL", comp: null, specs: JSON.parse(JSON.stringify(core.DEF_SPECS)), specsG: null, stencil: 120, heightUnit: "um" };
  for (const metric of ["volume", "area", "hpct"]) {
    const s = { ...st, metric };
    assert.equal(ctlStatus(s, "hpct"), "判異（1 點超出界限）");
    for (const m of ["volume", "area"]) {
      const A = core.analyze({ ...st, metric: m });
      assert.equal(ctlStatus(s, m).startsWith("判異"), !A.stable, m);
    }
    assert.equal(ctlStatus(s, "offx"), "無資料");
  }
  const few = { ...st, rows: run.rows.filter((r) => r.board === "B01"), metric: "volume" };
  assert.equal(ctlStatus(few, "volume"), "無法判定");
});

test("畫面：結論在最上面，證據清單列出全部編號，每項開到對應的頁面與項目", async () => {
  const dom = await openWith(csv(G6, (b, g, p) => [(p <= 2 ? 156 : 138) + w(b, p) + (b === 4 ? 12 : 0), 100 + w(b, p), g === "CC" ? 122 + w(b, p) * 6 : 105 + w(b, p)]));
  try {
    const d = dom.window.document;
    assert.match(d.querySelector("[data-testid=conclusion] .headline").textContent, /^不良以「高度過高」為主/);
    assert.ok(d.querySelector("[data-testid=conclusion]").compareDocumentPosition(d.querySelector("[data-testid=headline]")) & 4, "結論在焦點問題句之前");
    assert.equal(d.querySelectorAll("table.mt tbody tr").length, 4, "所有量測項目仍同時列出");
    const total = Number(d.querySelector("[data-testid=headline]").textContent.match(/依據 (\d+) 項/)[1]);
    const rows = [...d.querySelectorAll("[data-testid=evidence] tr[data-ev]")];
    assert.equal(rows.length, total); assert.equal(new Set(rows.map((r) => r.dataset.ev)).size, total);
    const cap = rows.find((r) => /穩健 Cpk/.test(r.textContent) && /看 2 單項分析/.test(r.textContent));
    assert.ok(cap, rows.map((r) => r.textContent.slice(0, 90)).join("\n"));
    const metric = /高度%厚/.test(cap.textContent) ? "高度 %" : /體積/.test(cap.textContent) ? "體積" : "面積", group = cap.textContent.match(/[A-F]{2}/)[0];
    cap.querySelector("button.link").click();
    await until(() => d.querySelector("#h-l2"), "第 2 層");
    assert.ok(d.querySelector(".tab.on").textContent.startsWith(metric), "開到 " + metric);
    assert.equal(d.querySelector(".scope select").value, group);
    assert.ok(btn(d, "1 總覽"));
  } finally { dom.window.close(); }
});

test("證據目的地：依發現卡的位置換成現在的頁面", () => {
  const t = (go, sig = {}) => evidenceTarget({ id: 1, lv: "warn", title: "x", go, sig });
  assert.deepEqual(t({ tab: "capability", group: "G1", metric: "area" }), { layer: "l2", metric: "area", group: "G1", chart: null, board: null, pad: null });
  assert.deepEqual(t({ tab: "sim3d", board: "B03", metric: "volume", group: "ALL" }), { layer: "l3", metric: "volume", group: null, chart: null, board: "B03", pad: null });
  assert.equal(t({ tab: "control/acf" }).layer, "l2"); assert.equal(t({ tab: "deep/spatial" }).layer, "l4"); assert.equal(t({ tab: "dfm" }).layer, "l4");
  assert.equal(t({ tab: "data", sub: "stencil-spec" }).layer, "load");
  assert.deepEqual([t({ tab: "multi", pad: "R1-2" }).layer, t({ tab: "multi", pad: "R1-2" }).pad], ["l3", "R1-2"]);
  assert.equal(t({ tab: "control" }, { t: "gburst" }).chart, "p", "叢發看每板不良率圖");
});

test("規格界限相等算合格；不良明細 CSV 的欄位與標題對應；位置圖低於中心用低色、高於用高色", async () => {
  const sp = core.DEF_SPECS, row = (v) => ({ board: "B1", pad: "1", group: "G", volume: v, area: 100, height: 120 });
  assert.deepEqual([sp.volume.lsl, sp.volume.usl].map((v) => [...core.classify(row(v), sp, { ...core.S, specs: sp })]), [[], []]);
  assert.deepEqual([...core.classify(row(sp.volume.lsl - 0.01), sp, { ...core.S, specs: sp })], ["INS"]);
  assert.deepEqual([...core.classify(row(sp.volume.usl + 0.01), sp, { ...core.S, specs: sp })], ["EXC"]);
  const run = await load(csv(["AA"], (b, g, p) => [111 + w(b, p), 88, b === 3 && p === 1 ? 199 : 100 + w(b, p)]));
  const out = await E.exportFile(run, ALL, "def-csv", { metric: "volume" }).catch((e) => e);
  assert.ok(out && out.data, String(out));
  const lines = out.data.split("\n").filter(Boolean), h = lines.find((l) => l.startsWith("board,")).split(","), r = lines.at(-1).split(",");
  assert.deepEqual(["volume_pct", "height_um", "area_pct"].map((k) => Number(r[h.indexOf(k)])), [199, 111 + w(3, 1), 88]);
  assert.match(mapFill(-0.5), /var\(--lo\) 50%/); assert.match(mapFill(1), /var\(--hi\) 100%/);
});

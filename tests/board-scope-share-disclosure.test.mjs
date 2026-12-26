// 圖表審查 C1／C13：板序切片要揭露（範圍標籤、總筆數、分享還原板序）；
// 分享外流面要揭露實際欄位（幾何焊墊、開孔群組、規格備註、AOI 等），不縮小既有分享內容。
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { loadEngine } from "./_engine-bundle.mjs";

const require = createRequire(import.meta.url);
const { loadCore, baseState } = require("./_load.js");
const core = loadCore();
const ALL = { group: "ALL", comp: null, from: 1, to: 0 };

test("C1：scopeLabel 揭露板序切片，全部板不加註", () => {
  const rows = core.sampleData();
  const sliced = baseState(core, { rows, group: "ALL", boardFrom: 2, boardTo: 3, boardsTotal: 25 });
  assert.equal(core.scopeLabel(sliced), "全部元件，第 2–3 片板（共 25 片）");
  const grp = baseState(core, { rows, group: "R 0603", boardFrom: 2, boardTo: 3, boardsTotal: 25 });
  assert.equal(core.scopeLabel(grp), "元件群組 R 0603，第 2–3 片板（共 25 片）");
  const full = baseState(core, { rows, group: "ALL", boardFrom: 1, boardTo: 25, boardsTotal: 25 });
  assert.equal(core.scopeLabel(full), "全部元件");
  assert.equal(core.scopeLabel(baseState(core, { rows, group: "ALL" })), "全部元件", "舊狀態沒有板序欄位時不變");
});

test("C1：板序切片的報告寫匯入總筆數與板序範圍，不把切片後筆數當總筆數", async () => {
  const E = await loadEngine(), [run] = E.sampleRuns();
  const boards = [...new Set(run.rows.map((r) => r.board))];
  const sliced = run.rows.filter((r) => boards.slice(1, 3).includes(r.board)).length;
  assert.ok(sliced > 0 && sliced < run.rows.length);
  const md = (await E.exportFile(run, { ...ALL, from: 2, to: 3 }, "rep-md", {})).data;
  assert.match(md, new RegExp(`分析範圍：全部元件，第 2–3 片板（共 ${boards.length} 片）`));
  assert.match(md, new RegExp(`匯入總筆數：${run.rows.length} 筆；納入分析筆數：${sliced} 筆`));
  const full = (await E.exportFile(run, ALL, "rep-md", {})).data;
  assert.match(full, new RegExp(`匯入總筆數：${run.rows.length} 筆；納入分析筆數：${run.rows.length} 筆（分析範圍：全部元件）`));
});

test("C1：只有板序切片時問題清單 CSV 也標明分析範圍", async () => {
  const E = await loadEngine(), [run] = E.sampleRuns();
  const boards = [...new Set(run.rows.map((r) => r.board))];
  const csv = (await E.exportFile(run, { ...ALL, from: 2, to: 3 }, "iss-csv", {})).data;
  assert.match(csv, new RegExp(`分析範圍,全部元件，第 2–3 片板（共 ${boards.length} 片）`));
});

test("C1：分享帶入板序（新增欄位，舊連結相容），開啟時還原且夾在板數內", async () => {
  const E = await loadEngine(), [run] = E.sampleRuns();
  const boards = [...new Set(run.rows.map((r) => r.board))];
  const pack = E.sharePackOf(run, null, { metric: "volume", group: "ALL", comp: null, from: 2, to: 3 });
  assert.equal(pack.view.from, 2);
  assert.equal(pack.view.to, 3);
  assert.equal(pack.runs[0].rows.length, run.rows.length, "仍送全部列，開啟還原板序範圍");
  assert.deepEqual(E.viewFromShare(pack, run), { metric: "volume", group: "ALL", comp: null, from: 2, to: 3 });
  // 舊連結沒有 from／to：全部板
  assert.deepEqual(E.viewFromShare({ view: { metric: "volume", group: "ALL" } }, run),
    { metric: "volume", group: "ALL", comp: null, from: 1, to: 0 });
  // 別人給的異常板序：夾回有效範圍，不套用無效值
  assert.deepEqual(E.viewFromShare({ view: { from: -5, to: 9999 } }, run),
    { metric: null, group: "ALL", comp: null, from: 1, to: 0 }); // 夾回全部板
  assert.deepEqual(E.viewFromShare({ view: { from: 4, to: 2 } }, run),
    { metric: null, group: "ALL", comp: null, from: 1, to: 0 });
  assert.deepEqual(E.viewFromShare({ view: { from: "2", to: null } }, run),
    { metric: null, group: "ALL", comp: null, from: 1, to: 0 });
});

test("C13：分享揭露列出實際外流欄位，與 pack 內容一致", async () => {
  const E = await loadEngine(), [run] = E.sampleRuns();
  const aoi = [{ board: "B01", pad: "P1", result: "NG" }];
  const rich = {
    ...run,
    cfg: {
      ...run.cfg,
      geometryPads: [{ pad: "P1", x: 1, y: 2, w: 0.3, d: 0.4 }],
      aperture: { file: { name: "stencil.gbr" }, groups: { "U2 BGA": { red: -8 } } },
      partSpec: { id: "x", part: "DEMO", ver: 1, sha: "abc", user: "someone", note: "備註", groups: {} },
      specsG: { "U2 BGA": { volume: { lsl: 50, usl: 150 } } },
      step: { on: true, zones: [{ id: 1, name: "Z1", mode: "group", group: "U2 BGA", t: 100 }] },
    },
  };
  const pack = E.sharePackOf(rich, aoi, { metric: "volume", group: "ALL", comp: null });
  // 先證明 pack 真的含這些欄位（揭露不能憑空寫），且只有鋼板檔本身被拿掉
  assert.equal(pack.runs[0].cfg.geometryPads.length, 1);
  assert.deepEqual(Object.keys(pack.runs[0].cfg.aperture.groups), ["U2 BGA"]);
  assert.equal(pack.runs[0].cfg.aperture.file, undefined);
  assert.equal(pack.runs[0].cfg.partSpec.note, "備註");
  assert.equal(pack.runs[0].aoi.length, 1);
  const text = E.shareDisclosureOf(rich, aoi).join("；");
  assert.match(text, new RegExp(`全部 ${run.rows.length.toLocaleString("zh-Hant")} 筆量測列`));
  assert.match(text, /規格與鋼板設定/);
  assert.match(text, /幾何焊墊清單 1 筆/);
  assert.match(text, /開孔群組設定 1 組/);
  assert.match(text, /料號規格資訊（含規格備註與建立者）/);
  assert.match(text, /逐群組規格 1 組/);
  assert.match(text, /階梯鋼板區域 1 個/);
  assert.match(text, /AOI 結果 1 筆/);
  assert.match(text, /鋼板檔本身不隨連結分享/);
  // 沒有的欄位不宣稱有
  const plain = { ...run, cfg: { ...run.cfg, geometryPads: null, aperture: { groups: {} }, partSpec: null, specsG: null, step: { on: false, zones: [] } } };
  const plainText = E.shareDisclosureOf(plain, null).join("；");
  assert.doesNotMatch(plainText, /幾何焊墊|開孔群組|規格備註|逐群組規格|階梯鋼板|AOI/);
});

// 稽核批次8-A 回歸（N11 問題清單 MD 結論/規格來源、N12 AI payload 截斷揭露、N13 規格目標不合成）
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { refPage } from "./_ref-page.mjs";

const require = createRequire(import.meta.url);
const { loadCore } = require("./_load.js");
const { JSDOM } = (() => { try { return require("jsdom"); } catch { return {}; } })();
const tick = (ms) => new Promise((r) => setTimeout(r, ms));
async function ready(w) { for (let i = 0; i < 200; i++) { if (w.SPI_MODULES?.S?.F?.meta?.modes) return; await tick(5); } throw new Error("頁面未完成分析"); }

test("N11 問題清單 MD：表頭含整體判定（結論）與規格來源，空清單無資料判無法判定", () => {
  const c = loadCore();
  if (c.S) c.S.specSrc = "sample";
  const card = { no: 1, id: 1, lv: "ng", level: "嚴重", category: "能力", cat: "能力", title: "Cpk 不足", rule_id: "R1", rule_name: "能力", metric: "體積", boards: "B1", subboard: "", group: "G", refdes: "U1", pads: "1", observed: "Cpk 0.5", limit: "≥1.33", z: "", p: "", facts: ["事實一"], inference: "推論", cause: "推論", confidence: "中", conf: "中", action: "調整", corroborated_by: [], corrob: [] };
  const md = c.issuesMd([card], { source: "test.csv", stencil: 120, step: { on: false }, group: "ALL" });
  assert.match(md, /- 整體判定：異常/, "MD 表頭要有整體判定結論");
  assert.match(md, /- 規格來源：示範規格/, "MD 表頭要有規格來源");
  const empty = c.issuesMd([], { source: "test.csv", stencil: 120, step: { on: false }, group: "ALL", rows: [] });
  assert.match(empty, /- 整體判定：無法判定/, "無資料空清單不得判正常");
  assert.match(empty, /- 規格來源：/, "空清單也要有規格來源");
});

test("N12 AI payload：問題清單/事實/各板/長字串截斷都寫進 payload 本體的截斷揭露", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const w = refPage().window; await ready(w);
  const H = w.SPI_MODULES;
  H.S.F = Array.from({ length: 20 }, (_, i) => ({
    id: i + 1, lv: "warn", cat: "能力", metric: "體積",
    title: i === 0 ? "長".repeat(1000) : "問題" + (i + 1),
    facts: ["事實1", "事實2", "事實3", "事實4", "事實5"],
    cause: "推論", conf: "中", corrob: [],
  }));
  H.S.A.byBoard = Array.from({ length: 200 }, (_, i) => ({ board: "B" + (i + 1), mean: 100, sd: 5, defects: 0 }));
  const p = H.apiPayload(false, "截斷測試");
  assert.equal(p["系統偵測問題清單"].length, 15);
  assert.ok(p["各板"].length <= 60, "各板收斂至上限內：" + p["各板"].length);
  const notes = (p["截斷揭露"] || []).join("\n");
  assert.match(notes, /系統偵測問題清單共 20 項，僅送前 15 項/, "問題清單截斷要揭露總數");
  assert.match(notes, /事實僅送前 3 條/, "每項事實截斷要揭露");
  assert.match(notes, /各板共 200 板，僅送 60 板/, "各板收斂要揭露總數與送出數");
  assert.match(notes, /字串截斷/, "長字串截斷要揭露");
  assert.ok(!("前15不良焊墊" in p), "apiPayload 不送不良焊墊明細");
  assert.doesNotMatch(notes, /前15不良焊墊/, "未送出的欄位不得在揭露中宣稱已列");
});

test("N13 規格目標空白不合成中點：分析狀態、高度換算與存檔往返都保留 null", () => {
  const c = loadCore();
  const spec = { schema: "spi-part-spec/1", part: "P", stencilRef: 100, note: "",
    specs: { volume: { lsl: 60, tgt: null, usl: 140 }, hpct: { lsl: 80, tgt: null, usl: 120 }, area: { lsl: 70, tgt: 95, usl: 130 }, offx: { lsl: -50, tgt: null, usl: 50 }, offy: { lsl: -50, tgt: 0, usl: 50 } },
    groups: { G: { volume: { lsl: 80, tgt: null, usl: 120 } } } };
  const st = c.partSpecToState(spec, 150);
  assert.equal(st.specs.volume.tgt, null, "空白目標不得合成中點 100");
  assert.equal(st.specs.hpct.tgt, null);
  assert.equal(st.specs.height.tgt, null, "高度 µm 目標不得由合成的 % 目標換算");
  assert.equal(st.specs.area.tgt, 95, "使用者明定的目標保留");
  assert.equal(st.specsG.G.volume.tgt, null, "群組覆寫空白目標不合成");
  const back = c.stateToPartSpec("P", { specs: st.specs, groups: st.groups }, 150, "n");
  const enc = c.partSpecEncode(back);
  assert.ok(!enc.error, enc.error);
  assert.equal(enc.spec.specs.volume.tgt, null, "存檔往返不得把合成目標寫成使用者規格");
  assert.equal(enc.spec.specs.area.tgt, 95);
});

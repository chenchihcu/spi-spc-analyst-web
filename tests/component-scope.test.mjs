// 元件分析範圍（v10.26.0）：選單位號／群組後，圖表、問題清單、報告、匯出與 AI 皆依同一範圍
// 規格：docs/spec-component-scope-rfc.md；規則：AGENTS.md「分析範圍一致」
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { refPage } from "./_ref-page.mjs";
import { loadEngine } from "./_engine-bundle.mjs";

const require = createRequire(import.meta.url);
const { loadCore, baseState } = require("./_load.js");
const core = loadCore();
const key = (comp, figure = "") => JSON.stringify([figure, "comp", comp]);

/* ---------- 核心：範圍篩選與分析 ---------- */
test("單一元件範圍的分析＝只含該元件資料的分析；全部範圍不變", () => {
  const rows = core.sampleData();
  const u2 = rows.filter((r) => r.comp === "U2");
  assert.ok(u2.length > 0 && u2.length < rows.length);
  const scoped = core.analyze(baseState(core, { rows, group: "ALL", comp: key("U2") }));
  const alone = core.analyze(baseState(core, { rows: u2.map((r) => ({ ...r })), group: "ALL" }));
  const whole = core.analyze(baseState(core, { rows, group: "ALL" }));
  assert.equal(scoped.N, u2.filter((r) => r.volume != null).length);
  assert.equal(scoped.N, alone.N);
  assert.equal(scoped.gMean, alone.gMean);
  assert.equal(scoped.cap.cpk, alone.cap.cpk);
  assert.deepEqual([...scoped.boards], [...alone.boards]);
  assert.equal(whole.N, rows.filter((r) => r.volume != null).length, "全部範圍仍是全部資料");
  assert.notEqual(scoped.N, whole.N);
});

test("群組＋元件：元件不屬於所選群組時範圍退回群組（不報錯）", () => {
  const rows = core.sampleData();
  const st = baseState(core, { rows, group: "C 0402", comp: key("U2") });
  assert.equal(core.normalizeScope(st), true);
  assert.equal(st.comp, null);
  const st2 = baseState(core, { rows, group: "U2 BGA", comp: key("U2") });
  assert.equal(core.normalizeScope(st2), false);
  assert.equal(st2.comp, key("U2"));
  const gone = baseState(core, { rows, group: "ALL", comp: key("ZZ9") });
  core.normalizeScope(gone);
  assert.equal(gone.comp, null, "回合中已不存在的元件：退回全部");
});

test("分析快取鍵包含元件：不同元件不會共用同一份結果", () => {
  const rows = core.sampleData();
  const a = core.anKey(baseState(core, { rows, comp: key("U1") }));
  const b = core.anKey(baseState(core, { rows, comp: key("U2") }));
  const c = core.anKey(baseState(core, { rows, comp: null }));
  assert.notEqual(a, b);
  assert.notEqual(a, c);
});

test("元件清單：自然排序、子板分開、以位號分群時隱藏重複選單", () => {
  const mk = (comp, group, figure) => ({ board: "B1", pad: comp + "-1", comp, group, figure, volume: 100 });
  const P = core.scopeParts([mk("U10", "QFN"), mk("U2", "QFN"), mk("U2", "QFN", "2"), mk("R1", "0402")]);
  assert.deepEqual(Array.from(P.list, (p) => p.label), ["R1", "U2", "U2 · 子板 2", "U10"]);
  assert.equal(P.byRef, false);
  const byRef = core.scopeParts([mk("U1", "U1"), mk("U2", "U2")]);
  assert.equal(byRef.byRef, true);
  assert.equal(core.scopeParts([{ board: "B1", pad: "P1", group: "全部", volume: 1 }]).list.length, 0, "無位號欄：沒有元件可選");
});

test("規格群組與範圍文字", () => {
  const rows = core.sampleData();
  const st = baseState(core, { rows, group: "ALL", comp: key("U2") });
  assert.equal(core.scopeSpecGroup(st), "U2 BGA");
  assert.equal(core.scopeLabel(st), "元件 U2（群組 U2 BGA）");
  assert.equal(core.scopeLabel(baseState(core, { rows, group: "ALL" })), "全部元件");
  assert.equal(core.scopeLabel(baseState(core, { rows, group: "R 0603" })), "元件群組 R 0603");
  const esc = core.scopeLabel(baseState(core, { rows: [{ board: "B", pad: "p", comp: "<b>&", group: "G", volume: 1 }], comp: key("<b>&") }));
  assert.equal(esc, "元件 <b>&（群組 G）", "純文字：不轉成 HTML，由 textContent／esc 處理");
});

test("統計異常點清單依範圍篩選", () => {
  const rows = core.sampleData();
  const st = baseState(core, { rows, group: "ALL", comp: key("U1") });
  st.A = core.analyze(st);
  const out = core.buildStatsData(st);
  assert.ok(out.every((d) => d.refdes === "U1" || d.refdes === "全部" || d.refdes === "—"), "只留 U1 與範圍內的板級列");
  const all = baseState(core, { rows, group: "ALL" });
  all.A = core.analyze(all);
  assert.ok(core.buildStatsData(all).some((d) => d.refdes !== "U1" && d.refdes !== "全部"));
});

test("scopedDfmTable 與 statsDataCsv 在窄範圍下只保留範圍內群組與標示分析範圍", () => {
  const rows = core.sampleData();
  const stAll = baseState(core, { rows, group: "ALL" });
  const stU2 = baseState(core, { rows, group: "ALL", comp: key("U2") });
  stU2.A = core.analyze(stU2);
  const allDfm = core.scopedDfmTable(stAll);
  const u2Dfm = core.scopedDfmTable(stU2);
  assert.ok(allDfm.length > 1, "全板應有多個群組");
  assert.deepEqual(Array.from(u2Dfm, (d) => d.group), ["U2 BGA"], "窄範圍 DFM 表只留範圍內元件群組");
  const csvU2 = core.statsDataCsv(stU2);
  assert.match(csvU2, /^分析範圍,"?元件 U2（群組 U2 BGA）"?/, "窄範圍統計異常 CSV 首列需標示分析範圍");
});

/* ---------- Codex 審查（PR #161）回歸 ---------- */
test("統計清單以完整元件鍵（含子板）篩選", () => {
  const base = core.sampleData();
  const rows = [...base.map((r) => ({ ...r, figure: "1" })), ...base.map((r) => ({ ...r, figure: "2" }))];
  const st = baseState(core, { rows, group: "ALL", comp: key("U2", "1") });
  st.A = core.analyze(st);
  const u2 = Array.from(core.buildStatsData(st)).filter((d) => d.refdes === "U2");
  assert.ok(u2.length > 0, "需有 U2 的異常列（否則無鑑別力）");
  assert.ok(u2.every((d) => String(d.figure) === "1"), "不可混入子板 2 的 U2");
});

test("分析概況 Cpk 快照鍵包含元件", () => {
  const rows = core.sampleData();
  assert.notEqual(core.overviewCpkSnapshotKey(baseState(core, { rows, comp: key("U1") })), core.overviewCpkSnapshotKey(baseState(core, { rows, comp: null })));
});

test("診斷所有讀取端共用元件範圍",()=>{const rows=core.sampleData(),st=baseState(core,{rows,group:"ALL",comp:key("U2")}),M=core.buildDiagnosticModel(st);assert.ok(M.rows.length>0);assert.ok(M.rows.every(r=>r.comp==="U2"));assert.ok(M.details.every(d=>d.row.comp==="U2"));});

/* ---------- 報告、AI、匯出：同一範圍的發現 ---------- */
function openScoped(comp, rows) {
  const H = refPage().window.SPI_MODULES, S = H.S;
  if (rows) S.rows = rows(S.rows);
  S.comp = comp; S.group = "ALL"; H.normalizeScope(S); H.refresh();
  return { H, S };
}
test("選元件 → 分析、問題清單、報告、AI 與匯出都是同一範圍", async () => {
  const { H, S } = openScoped(key("U2"));
  const nU2 = S.rows.filter((r) => r.comp === "U2" && r.volume != null).length;
  assert.equal(S.A.N, nU2, "分析只用 U2 的資料");
  const sc = H.issueScope(), SF = H.scopedFindings();
  assert.ok(sc && sc.own.size > 0, "樣本資料中 U2 應有歸屬發現");
  assert.ok(SF.every((x) => sc.own.has(x.id) || sc.board.has(x.id)));
  const other = S.F.filter((x) => !sc.own.has(x.id) && !sc.board.has(x.id));
  assert.ok(other.length > 0, "樣本資料中應有其他元件的發現（否則本測試無鑑別力）");
  const md = H.reportMd();
  assert.match(md, /分析範圍：元件 U2（群組 U2 BGA）/);
  assert.match(md, new RegExp(`納入分析筆數：${nU2} 筆`));
  assert.ok(md.includes(`## 二、問題偵測清單（共 ${SF.length} 項）`), "報告問題數只計範圍內發現");
  assert.equal(H.currentAnalysisResult().evidenceCount, SF.length, "主數字只計範圍內發現");
  const sec7 = md.slice(md.indexOf("## 七、DFM 開孔建議"), md.indexOf("## 八、資料範圍揭露"));
  assert.match(sec7, /U2 BGA/);
  assert.doesNotMatch(sec7, /C 0402|R 0603/, "報告第七章 DFM 不可包含範圍外群組");
  assert.doesNotMatch(md, /\bNaN\b/);
  const ai = H.aiPayload();
  assert.equal(ai.分析範圍, "元件 U2（群組 U2 BGA）");
  assert.ok(ai.系統偵測問題清單.every((x) => sc.own.has(x.編號) || sc.board.has(x.編號)));
  assert.match(H.issuesMd(SF), /- 分析範圍：元件 U2（群組 U2 BGA）/);
  const csv = H.issuesCsvFile().data;
  for (const x of other) assert.doesNotMatch(csv, new RegExp(`^${x.id},`, "m"));
  const xlsx = await H.issuesXlsxFile();
  assert.equal(xlsx.data.length, H.issuesXlsx(SF).length, "Excel 只列範圍內的發現");
});
test("樣本極少的元件：分析、報告與 AI 摘要不出現 NaN", () => {
  const { H, S } = openScoped(key("C1"), (rows) => rows.filter((r) => r.board === rows[0].board));
  assert.equal(S.comp, key("C1"));
  assert.doesNotMatch(H.reportMd(), /\bNaN\b/);
  assert.doesNotMatch(JSON.stringify(H.aiPayload()), /\bNaN\b/);
});
test("範圍內的判定與問題定義只引用範圍內的卡", () => {
  const { H, S } = openScoped(key("U2"));
  const SF = H.scopedFindings(), keep = new Set(Array.from(SF, (x) => x.id));
  assert.ok(S.F.length > SF.length, "需有被排除的發現（否則無鑑別力）");
  for (const c of SF.meta.cases) for (const id of [...c.card_ids, ...(c.evidence_card_ids || [])]) assert.ok(keep.has(id), `案 ${c.id} 引用範圍外的 #${id}`);
  const v = H.overallVerdict(S, SF);
  for (const r of v.reasons) for (const m of r.matchAll(/#(\d+)/g)) assert.ok(keep.has(+m[1]), `判定理由引用範圍外的 #${m[1]}`);
  assert.ok(v.reasons.every((r) => !r.includes("最差群組")), "判定理由不可沿用全板最差群組");
  assert.equal(H.scopedFindings(), SF, "同一範圍重複呼叫回傳同一份結果");
});
test("製程能力四象限、偏移靶心與滑動 Cpk 依元件範圍篩選，單一元件自動改以焊墊為單位", async () => {
  const E = await loadEngine(), run = E.sampleRuns()[0];
  const FULL = { group: "ALL", comp: null, from: 1, to: 0 }, U2 = { ...FULL, comp: key("U2") };
  const all = E.computeCapExt(run, FULL, { metric: "volume" }), one = E.computeCapExt(run, U2, { metric: "volume" });
  assert.equal(all.cacpUnit, "群組");
  assert.equal(one.cacpUnit, "焊墊");
  assert.notDeepEqual(JSON.parse(JSON.stringify(one.roll)), JSON.parse(JSON.stringify(all.roll)));
  const bAll = E.computeDeepExt(run, FULL, { metric: "volume" }).bull.n, bOne = E.computeDeepExt(run, U2, { metric: "volume" }).bull.n;
  assert.ok(bOne > 0 && bOne < bAll, `單一元件偏移靶心 n=${bOne} 應小於全板 n=${bAll}`);
});

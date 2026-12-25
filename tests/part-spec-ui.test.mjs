// 規格一律由使用者定義：匯入必填鋼板厚度 → 未定義規格時分析鎖定 → 規格表驗證與草稿 → 存成料號規格（預設）解鎖
// → 同料號再匯入自動套用並帶入鋼板厚度 → 群組覆寫存 v2 → 版本清單套用／設預設 → 放棄草稿需確認；範例資料用示範規格
// 本機模式（IndexedDB），全部使用合成資料
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { JSDOM } = (() => { try { return require("jsdom"); } catch { return {}; } })();
const fs = require("fs");
const { HTML, withIdb, loadCore } = require("./_load.js");
import { createCloudHarness, installBrowserCloud } from './_cloud-harness.mjs';
import { openPickerTab, getPlacePart } from './_place-picker.mjs';
const tick = (ms) => new Promise((r) => setTimeout(r, ms));

function page(cloud) {
  const html = fs.readFileSync(HTML, "utf8").replace(/<script src=[^>]+><\/script>/g, "");
  const errs = [];
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", beforeParse(w) {
    w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => (k === "measureText" ? () => ({ width: 1 }) : t[k] ?? (() => {})), set: (t, k, v) => ((t[k] = v), true) });
    Object.defineProperty(w.HTMLElement.prototype, "offsetParent", { get() { let e = this; while (e) { if (e.hidden) return null; e = e.parentElement; } return w.document.body; } });
    w.Element.prototype.scrollIntoView = () => {}; w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.ResizeObserver = class { observe() {} }; w.scrollTo = () => {}; w.scrollBy = () => {};
    w.Chart = class { constructor() {} destroy() {} static register() {} };
    Object.assign(w, { Response, DecompressionStream });
    withIdb(w);
    if (cloud) installBrowserCloud(w, cloud);
    w.SPI_MODULES = { bootSample: true };
    w.addEventListener("error", (e) => errs.push(e.message));
  } });
  return { dom, errs };
}
// 兩個元件群組、10 片板；U2 的體積偏低（約 80%）
const CSV = "Board,Pad,Component,Volume,Height(um),Area\n" + Array.from({ length: 120 }, (_, i) => {
  const b = Math.floor(i / 12) + 1, p = i % 12, c = p < 6 ? "U1" : "U2", v = c === "U1" ? 100 + (i % 5) : 78 + (i % 5);
  return `B${b},P${p},${c},${v},${118 + (i % 4)},${100 + (i % 3)}`;
}).join("\n");
async function until(fn, n = 200) { for (let i = 0; i < n; i++) { if (fn()) return true; await tick(20); } return false; }
async function pickFile(dom, name, text) {
  const w = dom.window, inp = w.document.querySelector("#fileIn");
  Object.defineProperty(inp, "files", { configurable: true, value: [new w.File([Buffer.from(text)], name)] });
  inp.dispatchEvent(new w.Event("change"));
  await until(() => !w.document.querySelector("#mapBox").hidden || w.document.querySelector("#parseErr").textContent);
}
const J = (w, fn) => JSON.parse(JSON.stringify(fn(w.SPI_MODULES.S)));
const change = (w, el, v) => { el.value = String(v); el.dispatchEvent(new w.Event("change")); };

test("核心：料號規格 → 分析狀態（高度 µm＝鋼板厚度 × 高度 %、群組補齊全板）與草稿 → 規格物件往返一致", () => {
  const c = loadCore();
  const spec = { schema: "spi-part-spec/1", part: "P", stencilRef: 100, note: "",
    specs: { volume: { lsl: 70, tgt: 100, usl: 130 }, hpct: { lsl: 80, tgt: 100, usl: 120 }, area: { lsl: 70, tgt: null, usl: 130 }, offx: { lsl: -50, tgt: 0, usl: 50 }, offy: { lsl: -50, tgt: 0, usl: 50 } },
    groups: { G: { hpct: { lsl: 90, tgt: 100, usl: 110 } } } };
  const st = JSON.parse(JSON.stringify(c.partSpecToState(spec, 150)));
  assert.deepEqual(st.specs.height, { lsl: 120, usl: 180, tgt: 150 }, "150 µm × 80%–120%");
  assert.deepEqual(st.htol, { lo: 80, hi: 120 });
  assert.equal(st.specs.area.tgt, 100, "標準值空白時以 LSL／USL 中點補上");
  assert.deepEqual(st.specsG.G.height, { lsl: 135, usl: 165, tgt: 150 }, "群組高度 % 推出群組高度 µm");
  assert.deepEqual(st.specsG.G.volume, st.specs.volume, "群組未覆寫的項目補全板值");
  const back = c.stateToPartSpec("P", { specs: st.specs, groups: st.groups }, 150, "n");
  const enc = c.partSpecEncode(back);
  assert.ok(!enc.error, enc.error);
  assert.equal(enc.spec.stencilRef, 150); assert.equal(enc.spec.groups.G.hpct.lsl, 90);
  assert.equal(c.specReady({ specSrc: "sample" }), true);
  assert.equal(c.specReady({ specSrc: "part", partSpec: { id: "x" } }), true);
  assert.equal(c.specReady({ specSrc: "part", partSpec: null }), false);
  assert.equal(c.specReady({ specSrc: "none" }), false);
});

test("流程：鋼板厚度必填 → 未定義規格時鎖定 → 驗證與草稿 → 存 v1 預設解鎖 → 同料號自動套用 → 群組覆寫 v2 → 版本清單 → 放棄草稿需確認", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const cloud = await createCloudHarness();
  await cloud.upload({ kind: 'place', part: 'NEW-1', rev: 'V1', side: 'TOP', unit: 'mm', name: 'NEW-1-V1-TOP.csv' },
    'RefDes,X,Y,Layer\nU1,10,20,TOP\nU2,30,40,TOP\n');
  const { dom, errs } = page(cloud);
  await tick(60);
  const w = dom.window, d = w.document, $ = (s) => d.querySelector(s);
  assert.equal(w.SPI_MODULES.S.specSrc, "sample", "開機的範例資料用示範規格");
  assert.match($("#partSpecBar").textContent, /示範規格/);
  assert.ok(!!w.SPI_MODULES.S.A, "範例資料可直接分析");

  // 1. 鋼板厚度未填：不能套用
  $("[data-tab=data]").click();
  $("#btnSelectPlace").click();
  assert.ok(await until(() => $("#tblPickPlace [data-pact=use-place]")));
  $("#tblPickPlace [data-pact=use-place]").click();
  assert.ok(await until(() => getPlacePart(w) === 'NEW-1'));
  $("#recPickerClose").click();
  $("#selSide").value = 'TOP';
  await pickFile(dom, "NEW-1_TOP.csv", CSV);
  $("#inLot").value = "L1"; $("#inPart").value = "NEW-1"; $("#inRev").value = "V1"; $("#inWorkOrder").value = "WO-L1"; $("#inImpStencil").value = "";
  await $("#btnApply").onclick();
  assert.match($("#recNote").textContent, /請填寫鋼板厚度/);
  assert.equal($("#inImpStencil").getAttribute("aria-invalid"), "true");
  assert.equal(w.SPI_MODULES.S.runs.length, 2, "未填厚度不建立回合");

  // 2. 匯入厚度先與目前回合分開；按套用後才帶入新回合
  change(w, $("#inImpStencil"), 100);
  assert.equal(w.SPI_MODULES.S.stencil, 120, "修改待匯入厚度不改變目前回合");
  assert.equal($("#inStencil2").value, "120");
  await $("#btnApply").onclick();
  assert.ok(await until(() => w.SPI_MODULES.S.runs.length === 3));
  assert.equal(w.SPI_MODULES.S.specSrc, "none"); assert.equal(w.SPI_MODULES.S.A, null, "未定義規格不計算");
  assert.equal(w.SPI_MODULES.S.tab, "data", "未定義規格時打開資料與規格");
  assert.equal(w.SPI_MODULES.S.sub, "paste-spec", "未定義規格時打開錫膏印刷規格設定");
  assert.equal(w.SPI_MODULES.S.stencil, 100);
  assert.equal($("#inStencil2").value, "100", "套用匯入後，厚度帶入本回合設定欄");
  assert.equal($("label[for=inStencil2]").textContent, "本回合鋼板厚度 µm");
  assert.match($("#partSpecBar").textContent, /料號 NEW-1.*尚未定義規格，分析已鎖定/);
  assert.match($("#specSrcNote").textContent, /內建起始值，尚未存檔、不會用於判定/);
  $("[data-tab=issues]").click();
  assert.equal($("#p-gate").hidden, false, "分析頁顯示鎖定畫面"); assert.equal($("#p-issues").hidden, true);
  assert.match($("#gateMsg").textContent, /NEW-1.*儲存為新版本/);
  $("#btnGateSpec").click();
  assert.equal(w.SPI_MODULES.S.tab, "data", "閘門前往資料與規格");
  assert.equal(w.SPI_MODULES.S.sub, "paste-spec", "閘門前往錫膏印刷規格設定");
  assert.equal($('#p-data div[data-sub="paste-spec"]').hidden, false, "錫膏印刷規格設定應顯示");

  // 3. 欄位驗證：LSL ≥ USL 不寫入，並以紅框＋行內說明提示
  change(w, $("#sp-volume-lsl"), 140);
  assert.equal($("#sp-volume-lsl").getAttribute("aria-invalid"), "true");
  assert.match($("#specTblErr").textContent, /體積：LSL 必須小於 USL/);
  assert.equal((w.SPI_MODULES.S.specDraft&&w.SPI_MODULES.S.specDraft.dirty), false, "不合格的值不寫入草稿");
  // 高度用 µm 輸入 → 換成鋼板厚度 %
  change(w, $("#sp-height-lsl"), 80);
  assert.equal(w.SPI_MODULES.S.specDraft.specs.hpct.lsl, 80, "80 µm ÷ 100 µm = 80%");
  change(w, $("#sp-volume-lsl"), 75);
  assert.equal(w.SPI_MODULES.S.specDraft.dirty, true);
  assert.match($("#partSpecBar").textContent, /已修改，尚未存成新版本/);
  // 切到鋼板規格設定再切回，未儲存的修改仍在
  $('#p-data .subtab[data-sub="stencil-spec"]').click();
  $('#p-data .subtab[data-sub="paste-spec"]').click();
  assert.equal($("#sp-volume-lsl").value, "75", "切換子分頁後草稿值保留");
  assert.match($("#partSpecBar").textContent, /已修改，尚未存成新版本/, "切換子分頁後仍標示未儲存");
  assert.equal(w.SPI_MODULES.S.A, null, "存檔前仍鎖定");

  // 4. 儲存為新版本（預設）→ 解鎖並套用
  $("#btnSpecSave").click();
  assert.equal($("#specSaveModal").hidden, false);
  assert.equal($("#specSaveDefault").checked, true, "第一版預設勾選設為預設");
  assert.match($("#specSaveTarget").textContent, /料號 NEW-1 · 鋼板厚度 100 µm/);
  $("#specSaveNote").value = "依加工廠規格";
  await $("#specSaveOk").onclick();
  assert.equal($("#specSaveModal").hidden, true);
  assert.equal(w.SPI_MODULES.S.specSrc, "part");
  assert.deepEqual(J(w, (S) => ({ ver: S.partSpec.ver, isDefault: S.partSpec.isDefault, part: S.partSpec.part, note: S.partSpec.note })), { ver: 1, isDefault: true, part: "NEW-1", note: "依加工廠規格" });
  assert.equal(w.SPI_MODULES.S.specs.volume.lsl, 75); assert.equal(w.SPI_MODULES.S.specs.height.lsl, 80);
  assert.equal(w.SPI_MODULES.S.specDraft, null);
  assert.ok(await until(() => !!w.SPI_MODULES.S.A), "解鎖後開始分析");
  assert.match($("#partSpecBar").textContent, /料號 NEW-1 · v1（預設）/);
  assert.match(w.SPI_MODULES.reportMd(), /規格來源：料號規格 NEW-1 v1（SHA-256 [0-9a-f]{12}）/);

  // 5. 同料號再匯入：厚度空白也會自動套用預設版並帶入存檔時的鋼板厚度
  await pickFile(dom, "NEW-1_TOP_2.csv", CSV.replace("B1,P0,U1,100", "B1,P0,U1,101"));
  $("#inLot").value = "L2"; $("#inPart").value = "NEW-1"; $("#inRev").value = "V1"; $("#inWorkOrder").value = "WO-L2"; $("#inImpStencil").value = "";
  await $("#btnApply").onclick();
  assert.ok(await until(() => w.SPI_MODULES.S.runs.length === 4));
  assert.equal(w.SPI_MODULES.S.specSrc, "part"); assert.equal(w.SPI_MODULES.S.partSpec.ver, 1);
  assert.equal(w.SPI_MODULES.S.stencil, 100, "沿用規格存檔時的鋼板厚度");
  assert.equal(w.SPI_MODULES.S.tab, "issues", "有規格時直接進入分析");

  // 6. 群組覆寫 → 存 v2（不設預設）
  $("[data-tab=data]").click();
  $("#selSpecGrp").value = "U2"; $("#selSpecGrpM").value = "volume"; $("#btnSpecGrpAdd").click();
  assert.equal(d.querySelectorAll("#specGrpTbl input").length, 3);
  change(w, d.querySelector('#specGrpTbl input[data-q="lsl"]'), 70);
  assert.equal(w.SPI_MODULES.S.specDraft.groups.U2.volume.lsl, 70);
  $("#btnSpecSave").click();
  assert.equal($("#specSaveDefault").checked, true); $("#specSaveDefault").checked = false;
  await $("#specSaveOk").onclick();
  assert.equal(w.SPI_MODULES.S.partSpec.ver, 2); assert.equal(w.SPI_MODULES.S.partSpec.isDefault, false);
  assert.equal(w.SPI_MODULES.S.specsG.U2.volume.lsl, 70); assert.equal(w.SPI_MODULES.S.specsG.U2.area.lsl, 70, "群組未覆寫項目補全板值");
  assert.equal(('U1' in w.SPI_MODULES.S.specsG), false, "沒覆寫的群組沿用全板");

  // 7. 版本清單：套用 v1、把 v2 設為預設
  $("#btnSpecVers").click();
  assert.ok(await until(() => d.querySelectorAll("#specVerTbl tbody tr").length === 2));
  assert.match($("#specVerState").textContent, /共 2 個版本/);
  d.querySelector("#specVerTbl [data-vuse]").click();
  assert.ok(await until(() => w.SPI_MODULES.S.partSpec.ver === 1));
  assert.equal(w.SPI_MODULES.S.specsG, null, "v1 沒有群組覆寫");
  $("#btnSpecVers").click();
  assert.ok(await until(() => !!d.querySelector("#specVerTbl [data-vdef]")));
  d.querySelector("#specVerTbl [data-vdef]").click();
  assert.ok(await until(() => /v2 <span class="pill ok">預設/.test(d.querySelector("#specVerTbl").innerHTML)));
  assert.equal(w.SPI_MODULES.S.partSpec.isDefault, false, "目前套用的 v1 已不是預設");
  d.querySelector("#specVerModal [data-close]").click();

  // 8. 放棄草稿需確認；取消後草稿不變
  change(w, $("#sp-area-usl"), 125);
  assert.equal(w.SPI_MODULES.S.specDraft.dirty, true);
  $("#btnSpecDiscard").click();
  assert.equal($("#confirmModal").hidden, false);
  d.querySelector("#confirmModal [data-close]").click();
  await tick(10);
  assert.equal(w.SPI_MODULES.S.specDraft.dirty, true, "取消後草稿保留");
  $("#btnSpecDiscard").click();
  $("#confirmOk").click();
  await tick(10);
  assert.equal(w.SPI_MODULES.S.specDraft, null, "確認後回到套用的版本");

  // 9. 資料庫頁列出料號規格版本；在這裡設為預設 → 稽核頁顯示「設為預設」與前後版本；列印表頭與匯出帶規格來源
  openPickerTab(d, 'specs'); $("#recPickerReload").click();
  assert.ok(await until(() => d.querySelectorAll("#recSpec tbody tr").length === 2 && /v2/.test($("#recSpec").textContent)));
  const specRows = () => [...d.querySelectorAll("#recSpec tbody tr")].map((tr) => tr.textContent);
  assert.equal(specRows().length, 2);
  assert.match($("#recSpecSub").textContent, /2 個版本/);
  assert.match(specRows()[0], /NEW-1v2 預設/); assert.match(specRows()[1], /依加工廠規格/);
  assert.equal(d.querySelectorAll('#recSpec [data-ract="suse"]').length, 1, "只有非目前套用的 v2 可套用");
  assert.match(specRows()[1], /目前套用/);
  d.querySelector('#recSpec [data-ract="sdef"]').click();
  assert.ok(await until(() => /v1 預設/.test(specRows()[1] || "")), "v1 改為預設");
  assert.equal(w.SPI_MODULES.S.partSpec.isDefault, true, "目前套用的 v1 同步標成預設");
  $("#recAuditBox").open = true; $("#recAuditBox").dispatchEvent(new w.Event("toggle"));
  assert.ok(await until(() => /設為預設/.test($("#recAudit").textContent)));
  const auditTxt = [...d.querySelectorAll("#recAudit tbody tr")].map((tr) => tr.textContent);
  assert.match(auditTxt[0], /設為預設前一版：v2 → 新版：v1料號規格.*NEW-1v1/);
  assert.ok(auditTxt.some((t) => /設為預設前一版：v1 → 新版：v2/.test(t)), "版本清單的切換也有記錄");
  assert.ok(auditTxt.some((t) => /設為預設前一版：無 → 新版：v1/.test(t)), "第一版存檔即設為預設");
  // 舊「設為預設」紀錄沒有 sha256：指紋欄不可顯示 "undefined…"（2026-10-25 正式站唯讀驗收 not pass）
  assert.doesNotMatch(w.SPI_MODULES.auditFp({}), /undefined/, "缺指紋時不可出現 undefined");
  assert.match(w.SPI_MODULES.auditFp({}), /舊紀錄未記錄/, "缺指紋時標示舊紀錄未記錄");
  assert.match(w.SPI_MODULES.auditFp({ sha256: "0123456789abcdef" }), /title="0123456789abcdef">0123456789…</, "有指紋時沿用前 10 碼");
  assert.ok(auditTxt.every((t) => !/undefined/.test(t)), "稽核清單不可出現 undefined");
  w.SPI_MODULES.beforePrint(); w.SPI_MODULES.afterPrint();
  assert.match($("#printHead").textContent, /規格來源：料號規格 NEW-1 v1（SHA-256 [0-9a-f]{12}）/);
  const csv = w.SPI_MODULES.issuesCsv(w.SPI_MODULES.S.F).split("\n");
  assert.match(csv[0], /,spec_source,case_id,case_title$/); assert.match(csv[1], /料號規格 NEW-1 v1/);

  // 9b. 料號規格版本的檔案管理：匯出 JSON、刪除（需確認；取消不刪）；刪除套用中的預設版 → 規格值留在表單、分析鎖定
  $("#recPickerClose").click();
  $("[data-tab=data]").click();
  $("#btnSpecVers").click();
  assert.ok(await until(() => d.querySelectorAll("#specVerTbl tbody tr").length === 2));
  assert.equal(d.querySelectorAll("#specVerTbl [data-vdel]").length, 2, "建立者看得到每一版的刪除");
  assert.equal(d.querySelectorAll("#specVerTbl [data-vdl]").length, 2, "每一版都可匯出");
  w.URL.createObjectURL = () => "blob:test"; w.URL.revokeObjectURL = () => {};
  d.querySelector("#specVerTbl [data-vdl]").click();
  assert.ok(await until(() => /已匯出 料號規格_NEW-1_v2\.json/.test($("#specVerState").textContent)), $("#specVerState").textContent);
  const specCount = () => cloud.db.prepare("SELECT COUNT(*) AS c FROM records WHERE kind = 'spec' AND part = 'NEW-1'").get().c;
  d.querySelector("#specVerTbl [data-vdel]").click();
  assert.ok(await until(() => !$("#confirmModal").hidden));
  assert.match($("#confirmTitle").textContent, /刪除料號 NEW-1 規格 v2/);
  assert.equal($("#confirmOk").textContent, "刪除");
  d.querySelector("#confirmModal [data-close]").click();
  await tick(20);
  assert.equal(specCount(), 2, "取消不刪除");
  d.querySelector("#specVerTbl [data-vdel]").click();
  assert.ok(await until(() => !$("#confirmModal").hidden));
  $("#confirmOk").click();
  assert.ok(await until(() => d.querySelectorAll("#specVerTbl tbody tr").length === 1));
  assert.equal(specCount(), 1, "v2 已自雲端移除");
  assert.equal(w.SPI_MODULES.S.partSpec.ver, 1, "刪除未套用的版本不影響目前分析");
  const before = J(w, (S) => S.specs.volume);
  d.querySelector("#specVerTbl [data-vdel]").click();
  assert.ok(await until(() => !$("#confirmModal").hidden));
  assert.match($("#confirmBody").textContent, /預設版本/); assert.match($("#confirmBody").textContent, /回合正在套用這一版/);
  $("#confirmOk").click();
  assert.ok(await until(() => /尚無料號規格版本/.test($("#specVerState").textContent)));
  assert.equal(specCount(), 0);
  assert.equal(w.SPI_MODULES.S.specSrc, "none"); assert.equal(w.SPI_MODULES.S.partSpec, null);
  assert.equal(w.SPI_MODULES.S.specDraft.dirty, true, "規格值轉成未儲存的修改");
  assert.deepEqual(J(w, (S) => S.specDraft.specs.volume), { lsl: before.lsl, usl: before.usl, tgt: before.tgt }, "表單保留被刪版本的規格值");
  assert.equal(w.SPI_MODULES.S.runs.some(r => r.cfg && r.cfg.partSpec && r.cfg.partSpec.ver === 1), false, "其他回合也不再指向已刪除的版本");
  assert.match($("#partSpecBar").textContent, /尚未定義規格，分析已鎖定/);
  const audit = cloud.db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE action = 'delete'").get().c;
  assert.equal(audit, 2, "每次刪除寫入稽核紀錄");
  d.querySelector("#specVerModal [data-close]").click();
  // 另存為預設，分析解鎖（後續步驟沿用）；刪除的 v1、v2 在 30 天內還救得回，版本號不重複使用，新版本是 v3（docs/spec-part-spec-rfc.md）
  $("#btnSpecSave").click(); $("#specSaveDefault").checked = true;
  await $("#specSaveOk").onclick();
  assert.equal(w.SPI_MODULES.S.specSrc, "part"); assert.equal(w.SPI_MODULES.S.partSpec.ver, 3);

  // 10. 調整本回合厚度只更新回合分析，不回寫資料庫的匯入厚度
  assert.equal($("#inImpStencil").value, "100", "匯入欄保留當時使用的厚度");
  change(w, $("#inStencil2"), 130);
  assert.equal(w.SPI_MODULES.S.stencil, 130, "本回合設定立即套用新厚度");
  assert.equal($("#inImpStencil").value, "100", "調整本回合不改動匯入厚度欄");
  const savedImportMeta = cloud.db.prepare("SELECT meta FROM records WHERE kind = 'spi' AND part = 'NEW-1'").all().map(({ meta }) => JSON.parse(meta));
  assert.equal(savedImportMeta.length, 2);
  assert.ok(savedImportMeta.every((meta) => meta.stencil === 100), "不可變資料庫紀錄仍保存匯入時厚度");

  // 11. 範例回合仍可直接分析
  w.SPI_MODULES.switchRun(w.SPI_MODULES.S.runs[0].id);
  assert.equal(w.SPI_MODULES.S.specSrc, "sample"); assert.ok(!!w.SPI_MODULES.S.A);
  assert.deepEqual(errs, []);
});

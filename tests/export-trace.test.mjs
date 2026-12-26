// 匯出檔的來源與推定狀態：以前要靠頁面上的「目前回合」，模組化後一直是空的，追溯與料號不符的提醒都沒有出現
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";

const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
const src = { id: "rec1", part: "PN-A", lot: "L1", side: "TOP", supplierWo: "S9", outsourceWo: "", sha256: "ab".repeat(32) };

test("分析報告：由雲端紀錄開啟時寫出來源與原始檔指紋；本機檔案不寫", async () => {
  const E = await loadEngine();
  const run = E.sampleRuns()[0];
  const md = (await E.exportFile(run, FULL, "rep-md", { src })).data;
  assert.match(md, /- 資料來源追溯：批號 L1｜產品料號 PN-A｜廠商工單 S9｜TOP 面｜紀錄 rec1\n- 原始檔 SHA-256：(ab){32}\n/);
  assert.doesNotMatch((await E.exportFile(run, FULL, "rep-md", {})).data, /資料來源追溯|SHA-256：/);
});

test("規格料號與紀錄料號不同：匯出檔寫明；相同或沒有紀錄時不寫，也不會留到下一次匯出", async () => {
  const E = await loadEngine();
  const base = E.sampleRuns()[0];
  const run = { ...base, cfg: { ...base.cfg, specSrc: "part", partSpec: { part: "PN-B", ver: 2, sha: "cd".repeat(32), stencilRef: base.cfg.stencil } } };
  const md = async (o) => (await E.exportFile(run, FULL, "rep-md", o)).data;
  assert.match(await md({ src }), /⚠ 規格料號 PN-B 與本回合料號 PN-A 不同/);
  assert.doesNotMatch(await md({}), /與本回合料號/);
  assert.doesNotMatch(await md({ src: { ...src, part: "PN-B" } }), /與本回合料號/);
});

test("板號推定只屬於那一個回合：開過沒有板號的檔案後，其他回合不會跟著寫推定", async () => {
  const E = await loadEngine();
  const known = E.sampleRuns()[0];
  const rows = known.rows.slice(0, 200).map((r) => ({ ...r, boardInferred: true, boardInferredN: 100 }));
  const guessed = { ...known, id: 99, rows };
  const md = async (r) => (await E.exportFile(r, FULL, "rep-md", {})).data;
  assert.match(await md(guessed), /板號為推定（每 100/);
  assert.doesNotMatch(await md(known), /板號為推定（每/);
});

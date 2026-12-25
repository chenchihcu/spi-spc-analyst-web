// 面積比 × 轉移效率：0.7 mm 估算幾何不可畫成面積比，也不可用來判定風險；圖例只列判讀等級（以位號分群時曾逐一列出約 800 個群組）
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";

const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
const EST = { w: 0.7, d: 0.7, apL: undefined, apW: undefined, dimAssumed: true };
const PICK = { metric: "volume" };
async function sample(map) {
  const E = await loadEngine(), run = E.sampleRuns()[0];
  return { E, run: map ? { ...run, rows: run.rows.map(map) } : run };
}

test("每個有真實開孔幾何的焊墊各一點，等級只有風險／注意／正常三種，與群組數無關", async () => {
  const { E, run } = await sample((r) => ({ ...r, group: "X" + r.pad })); // 每個焊墊各成一群，模擬大量位號群組
  const { ar } = E.computeDeepExt(run, FULL, PICK);
  const pads = new Set(run.rows.filter((r) => r.volume != null).map((r) => r.pad));
  assert.ok(new Set(run.rows.map((r) => r.group)).size > 6);
  assert.equal(ar.pads.length + ar.nEst, pads.size, "每個焊墊仍各有一點");
  assert.ok(ar.pads.every((p) => ["ng", "warn", "ok"].includes(p.level)));
});

test("全部焊墊尺寸未提供：沒有面積比資料點，表格不判定風險，開孔建議不列 0.7 mm 估算開孔", async () => {
  const { E, run } = await sample((r) => ({ ...r, ...EST }));
  const { ar } = E.computeDeepExt(run, FULL, PICK);
  assert.equal(ar.pads.length, 0, "不應建立面積比資料點");
  assert.ok(ar.nEst > 0);
  for (const g of ar.groups) {
    assert.ok(["na", "warn"].includes(g.st), "估算幾何不可判定風險");
    assert.match(g.txt, /面積比無法判定/);
  }
  for (const r of E.computeDfm(run).rows) assert.equal(r.apDim, "—", "開孔建議不可列出估算開孔");
});

test("部分焊墊尺寸未提供：只畫有真實幾何的焊墊，並計數未納入的焊墊", async () => {
  const base = await sample(), est = base.run.rows[0].group;
  const { E, run } = await sample((r) => (r.group === est ? { ...r, ...EST } : r));
  const { ar } = E.computeDeepExt(run, FULL, PICK);
  const real = new Set(run.rows.filter((r) => r.volume != null && r.group !== est).map((r) => r.pad));
  assert.equal(ar.pads.length, real.size);
  assert.ok(ar.pads.every((p) => p.group !== est));
  assert.ok(ar.nEst > 0);
});

test("所有焊墊面積比相同：標記為單一面積比，畫面據此顯示說明", async () => {
  const { E, run } = await sample((r) => ({ ...r, apL: 0.8, apW: 0.8, dimAssumed: false, shape: "rect" }));
  const { ar } = E.computeDeepExt(run, FULL, PICK);
  assert.equal(new Set(ar.pads.map((p) => p.ar.toFixed(2))).size, 1);
  assert.equal(ar.single, true);
});

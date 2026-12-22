// 健檢 M8：只有元件座標時（受控座標匯入，使用者主要的資料），板面位置圖的 key 是元件名稱。
// 從直方圖清單、散佈點點一個焊墊（傳的是焊墊名稱）開到「3 板與焊墊細節」時，位置圖要標出它所屬的元件、單一焊墊區要開得出來。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";

test("只有元件座標：用焊墊名稱開細節，位置圖選到所屬元件、單一焊墊區有資料", async () => {
  const E = await loadEngine();
  const r0 = E.sampleRuns()[0];
  const cx = new Map();
  const rows = r0.rows.map((r) => {
    const o = { ...r };
    delete o.x; delete o.y; // 沒有焊墊座標，只有元件中心
    if (!cx.has(r.comp)) cx.set(r.comp, [cx.size * 3, (cx.size % 5) * 2]);
    [o.componentX, o.componentY] = cx.get(r.comp);
    return o;
  });
  const run = { ...r0, rows };
  const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
  const hit = rows.find((r) => r.comp && r.comp !== r.pad);
  const d = E.computeDetail(run, FULL, { metric: "volume", board: hit.board, pad: hit.pad });
  assert.equal(d.map.level, "comp");
  assert.ok(d.pad, "單一焊墊區開得出來");
  assert.equal(d.pad.key, hit.comp, "位置圖選到該焊墊所屬的元件");
  assert.ok(d.map.points.some((p) => p.key === d.pad.key), "選到的 key 在位置圖上");
  // 直接傳元件名稱（點位置圖本身）結果相同
  const d2 = E.computeDetail(run, FULL, { metric: "volume", board: hit.board, pad: hit.comp });
  assert.equal(d2.pad.key, hit.comp);
  // 有焊墊座標時維持原樣：key 是焊墊名稱
  const d3 = E.computeDetail(r0, FULL, { metric: "volume", board: hit.board, pad: hit.pad });
  if (d3.map.level === "pad") assert.equal(d3.pad.key, hit.pad);
});

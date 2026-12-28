// 稽核批次11 C路（BE4/BE5/N28）：
// BE4 管理者分享 all 清單第101筆翻頁：pageSize=100 時多取一筆探測不得被 LIMIT 上限截斷。
// BE5 初始管理者 bootstrap 路由一致：第一個請求打 share/batch-delete 也須先 bootstrap。
// N28 快取凍結防原地污染：analyze 快取（量測層 B 與逐列分類 codes）交出的物件原地修改不得污染下次結果。
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createCloudHarness } from "./_cloud-harness.mjs";

const require = createRequire(import.meta.url);
const { loadCore, baseState } = require("./_load.js");
const c = loadCore();

test("BE4 管理者 all 分享清單 101 筆可翻到第 101 筆，非管理者仍 403", async () => {
  const h = await createCloudHarness();
  try {
    await h.fetch("/api/records?counts=1"); // 先經既有路由 bootstrap，隔離 BE5
    const ins = h.db.prepare("INSERT INTO shares (id, token_hash, user, name, created, exp, bytes) VALUES (?, ?, ?, ?, ?, ?, ?)");
    for (let i = 0; i < 101; i++) {
      ins.run("s" + String(i).padStart(21, "0"), "h" + i, "u" + (i % 3) + "@example.test", "n" + i, 1000000 + i, Date.now() + 86400000, 10);
    }
    const r1 = await h.fetch("/api/share?all=1");
    assert.equal(r1.status, 200);
    const p1 = await r1.json();
    assert.equal(p1.shares.length, 100, "第一頁 100 筆");
    assert.ok(p1.nextCursor, "有第 101 筆時 nextCursor 不得為 null");
    const r2 = await h.fetch("/api/share?all=1&cursor=" + encodeURIComponent(p1.nextCursor));
    assert.equal(r2.status, 200);
    const p2 = await r2.json();
    assert.equal(p2.shares.length, 1, "第二頁應有第 101 筆（最舊）");
    assert.equal(p2.shares[0].name, "n0");
    assert.equal(p2.nextCursor, null, "最後一頁 nextCursor 為 null");
    // 權限 fail-closed：非管理者 all 清單仍拒絕
    assert.equal((await h.fetch("/api/share?all=1", {}, true)).status, 403);
  } finally { h.close(); }
});

test("BE5 初始管理者第一個請求打 share all / batch-delete 即具管理者身分", async () => {
  const h1 = await createCloudHarness();
  try {
    const r = await h1.fetch("/api/share?all=1"); // 不先打 records/admin
    assert.equal(r.status, 200, "share all 首請求應先 bootstrap 初始管理者");
  } finally { h1.close(); }

  const h2 = await createCloudHarness();
  try {
    const r = await h2.fetch("/api/records/batch-delete", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids: ["nonexistent-id"] }),
    });
    assert.notEqual(r.status, 403, "batch-delete 首請求應先 bootstrap 初始管理者");
  } finally { h2.close(); }

  // 非初始管理者不因 bootstrap 取得權限（fail-closed）
  const h3 = await createCloudHarness();
  try {
    assert.equal((await h3.fetch("/api/share?all=1", {}, true)).status, 403);
  } finally { h3.close(); }
});

test("N28 analyze 快取物件原地修改不污染下次結果（凍結或隔離）", () => {
  const rows = [];
  for (let b = 0; b < 6; b++) for (let i = 0; i < 20; i++) {
    rows.push({ board: "B" + b, pad: "P" + i, comp: "P" + i, group: "G", volume: i === 0 ? 200 : 100 + (i % 5) - 2, height: 120, area: 100 });
  }
  const st = baseState(c, { rows, metrics: ["volume", "height", "area"], metric: "volume" });
  const A1 = c.analyze(st);
  const mean0 = A1.byBoard[0].mean, defN = A1.defRows.length, pareto0 = { ...A1.pareto };
  const codes0 = A1.defRows[0] ? [...A1.defRows[0].codes] : [];
  assert.ok(defN > 0, "前提：有不良列");
  // 模擬下游原地修改（凍結時會拋錯，屬預期防護）
  const mutate = (fn) => { try { fn(); } catch { /* frozen */ } };
  mutate(() => { A1.byBoard[0].mean = -999; });
  mutate(() => { A1.byBoard.push({ board: "X", n: 1, mean: 0 }); });
  mutate(() => { A1.pareto.HIGH = 99999; });
  mutate(() => { A1.defRows[0].codes.push("FAKE"); });
  mutate(() => { A1.defRows.length = 0; });
  mutate(() => { A1.xs.pts[0].v = -999; });
  mutate(() => { A1.nelX.flag.add(999); });
  mutate(() => { A1.xOut.add("FAKEBOARD"); });

  const A2 = c.analyze(st); // 同 rows＋同設定 → 快取命中
  assert.equal(A2.byBoard[0].mean, mean0, "byBoard 不得被原地污染");
  assert.equal(A2.byBoard.length, 6, "byBoard 不得被 push 污染");
  assert.deepEqual({ ...A2.pareto }, pareto0, "pareto 不得被污染");
  assert.equal(A2.defRows.length, defN, "defRows 不得被截斷污染");
  assert.deepEqual([...A2.defRows[0].codes], codes0, "分類 codes 快取不得被污染");
  assert.notEqual(A2.xs.pts[0].v, -999, "xs.pts 不得被污染");
  assert.ok(!A2.nelX.flag.has(999), "nelX.flag 不得被污染");
  assert.ok(!A2.xOut.has("FAKEBOARD"), "xOut 不得被污染");
  // 使用者原始列與規格不得被凍結（仍可編輯）
  assert.ok(!Object.isFrozen(rows[0]), "原始量測列不得凍結");
  if (st.specs && typeof st.specs === "object") assert.ok(!Object.isFrozen(st.specs), "規格物件不得凍結");
});

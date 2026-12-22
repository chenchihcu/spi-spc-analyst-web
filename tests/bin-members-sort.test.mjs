// #277 小項：直方圖區間清單同數值時依板號、焊墊排序要用自然排序（B2 在 B10 前），不是字典序
import test from "node:test";
import assert from "node:assert/strict";
import { binMembers } from "../src/app/item.mts";

test("binMembers：同數值依板號與焊墊的自然順序排列", () => {
  const rows = ["B10", "B2", "B1"].flatMap((board) => ["P10", "P9"].map((pad) => ({ board, pad, group: "C", volume: 100 })));
  rows.push({ board: "B1", pad: "P1", group: "C", volume: 200 });
  const A = { rows, m: "volume" };
  const res = binMembers(A, 0);
  assert.deepEqual(res.rows.map((r) => `${r.board}/${r.pad}`), ["B1/P9", "B1/P10", "B2/P9", "B2/P10", "B10/P9", "B10/P10"]);
});

// lib 正本與 HTML 內嵌副本：同步後不得有差異；總覽 Cpk 快照鍵須含元件範圍
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { overviewCpkSnapshotKey } from "../lib/windows-parity.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

test("四個內嵌區塊與 lib 一致", () => {
  const r = spawnSync(process.execPath, ["tools/check-sync.mjs"], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test("總覽 Cpk 快照鍵隨單一元件範圍改變", () => {
  const st = { metric: "volume", group: "ALL", specs: {} };
  assert.notEqual(overviewCpkSnapshotKey(st), overviewCpkSnapshotKey({ ...st, comp: "B1|U1" }));
});

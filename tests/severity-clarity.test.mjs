// 嚴重度顯示一致性：彙總卡的子項依嚴重度排序（測試資料為自行組出的合成資料）
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { loadCore, baseState } = createRequire(import.meta.url)("./_load.js");

test("孤立極端焊墊卡：嚴重子項排在警示子項前面（即使警示子項 |z| 較大）", () => {
  const core = loadCore();
  let s = 12345;
  const noise = () => { s = (s * 1103515245 + 12345) % 2147483648; return (s / 2147483648 - 0.5) * 2; };
  const rows = [];
  for (let b = 1; b <= 20; b++) {
    const board = "B" + String(b).padStart(2, "0");
    for (const [g, sd] of Object.entries({ C1: 0.1, C2: 1, C3: 1, C4: 1 })) for (let p = 1; p <= 10; p++) {
      let v = 100 + noise() * sd;
      if (board === "B03" && g === "C2" && p === 4) v = 135; // 超出 USL 130 → 嚴重
      if (board === "B07" && g === "C1" && p === 6) v = 112; // 規格內，但 C1 群組很集中，|z| 遠大於上面那筆 → 警示
      rows.push({ board, comp: g, pad: `${g}-${p}`, group: g, volume: v });
    }
  }
  const F = core.detectIssues(baseState(core, { rows, metrics: ["volume"], metric: "volume", group: "ALL" }));
  const iso = F.find((x) => x.cat === "孤立極端焊墊");
  assert.ok(iso, "應有孤立極端焊墊卡");
  assert.equal(iso.lv, "ng");
  assert.deepEqual(JSON.parse(JSON.stringify(iso.sig.rows.map((c) => [c.lv, c.r.board]))), [["ng", "B03"], ["warn", "B07"]]);
  assert.ok(Math.abs(iso.sig.rows[1].z) > Math.abs(iso.sig.rows[0].z), "前提：警示子項 |z| 較大");
  assert.match(iso.facts[0], /B03.*（嚴重）$/, "第一筆事實是嚴重子項");
  assert.match(iso.title, /（B03\/C2-4、B07\/C1-6）/);
});

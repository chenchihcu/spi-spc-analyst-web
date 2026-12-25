// Codex 審查遺留第 1、3、4 項回歸測試：
// 1 取代回合保留原 cfg 開孔／階梯／幾何／規格；3 FileAsk 存 place＋replaceId，補填重試傳回；
// 4 振順豐帶入 cfg.aperture／geometryPads 開孔尺寸，缺時讓使用者提供。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import { loadEngine } from "./_engine-bundle.mjs";
import { createCloudHarness, installBrowserCloud } from "./_cloud-harness.mjs";

const enc = (s) => new TextEncoder().encode(s);
const PLACE = { items: [{ ref: "R1", side: "TOP", x: 10, y: 10, pkg: "R0402" }] };
function zsfCsv() {
  const head = ["Component ID", "PAD ID"];
  for (let b = 1; b <= 2; b++) head.push(`Height(mm)${b}`, `Volume(mm)${b}`, `Area(mm)${b}`);
  return [head.join(","), "R1,1,0.12,0.03,0.25,0.12,0.03,0.25"].join("\n") + "\n";
}

test("第 4 項：振順豐帶入 cfg.aperture 開孔尺寸換算", async () => {
  const E = await loadEngine();
  const run = await E.runFromFile("z_TOP.csv", enc(zsfCsv()), {
    stencil: 120, side: "TOP", place: PLACE,
    aperture: { groups: { R0402: { L: 0.5, W: 0.5 } } },
  });
  assert.equal(run.rows.length, 2);
  assert.equal(run.rows[0].volume, 100, "0.03 / (0.5×0.5×0.12) = 100%");
  assert.equal(run.rows[0].area, 100);
  assert.equal(run.rows[0].height, 120);
  assert.deepEqual(run.cfg.aperture.groups.R0402, { L: 0.5, W: 0.5 });
});

test("第 4 項：振順豐帶入 geometryPads 尺寸；缺尺寸時拋 code=aperture 並列出缺少項目，補填後存回 cfg", async () => {
  const E = await loadEngine();
  const geo = [{ pkg: "R0402", apL: 0.5, apW: 0.5 }];
  const run = await E.runFromFile("z_TOP.csv", enc(zsfCsv()), { stencil: 120, side: "TOP", place: PLACE, geometryPads: geo });
  assert.equal(run.rows[0].volume, 100);
  assert.deepEqual(run.cfg.geometryPads, geo);

  await assert.rejects(
    E.runFromFile("z_TOP.csv", enc(zsfCsv()), { stencil: 120, side: "TOP", place: PLACE }),
    (e) => e.code === "aperture" && e.missing.length === 1 && e.missing[0].key === "R0402" && e.missing[0].ref === "R1",
  );
  const filled = await E.runFromFile("z_TOP.csv", enc(zsfCsv()), {
    stencil: 120, side: "TOP", place: PLACE, apertures: { R0402: { L: 0.5, W: 0.5 } },
  });
  assert.equal(filled.rows[0].volume, 100);
  assert.deepEqual(filled.cfg.aperture.groups.R0402, { L: 0.5, W: 0.5 }, "補填尺寸存回開孔設定");
});

test("第 1 項：取代回合保留原 cfg 開孔／階梯／幾何／規格，新補填開孔併入", async () => {
  const E = await loadEngine();
  const [prev] = E.sampleRuns();
  prev.cfg.aperture = { groups: { "U2 BGA": { red: -8, L: 0.4, W: 0.4 } } };
  prev.cfg.step = { on: true, zones: [{ id: 1, name: "減薄區", mode: "group", group: "U2 BGA", x0: 1, y0: 2, x1: 3, y1: 4, t: 100 }] };
  prev.cfg.geometryPads = ["U2-1", "U2-2"];
  prev.cfg.specs = { ...prev.cfg.specs, volume: { lsl: 55, usl: 145, tgt: 100 } };
  prev.cfg.specSrc = "part";
  prev.cfg.partSpec = { id: "spec1", part: "P1", groups: {} };
  prev.cfg.specsG = { "U2 BGA": { volume: { lsl: 60, usl: 140, tgt: 100 } } };
  prev.cfg.htol = { lo: 70, hi: 130 };
  prev.cfg.sqDir = "X";
  prev.cfg.wipe = 7;
  prev.cfg.stencil = 120;

  const plain = "Board,Component,Pad,Volume,Height(um),Area\nB1,R1,1,100,120,100\nB2,R1,1,101,121,100\n";
  const next = await E.runFromFile("plain.csv", enc(plain), { apertures: { R0402: { L: 0.5, W: 0.5 } } });
  const kept = E.withPreservedCfg(next, prev);
  assert.deepEqual(kept.cfg.aperture.groups["U2 BGA"], { red: -8, L: 0.4, W: 0.4 }, "開孔保留");
  assert.deepEqual(kept.cfg.aperture.groups.R0402, { L: 0.5, W: 0.5 }, "新補填開孔併入");
  assert.deepEqual(kept.cfg.step, prev.cfg.step, "階梯保留");
  assert.deepEqual(kept.cfg.geometryPads, ["U2-1", "U2-2"], "幾何保留");
  assert.deepEqual(kept.cfg.specs.volume, { lsl: 55, usl: 145, tgt: 100 }, "規格保留");
  assert.equal(kept.cfg.specSrc, "part");
  assert.deepEqual(kept.cfg.partSpec, { id: "spec1", part: "P1", groups: {} });
  assert.deepEqual(kept.cfg.specsG, prev.cfg.specsG);
  assert.deepEqual(kept.cfg.htol, { lo: 70, hi: 130 });
  assert.equal(kept.cfg.sqDir, "X");
  assert.equal(kept.cfg.wipe, 7);
  assert.equal(kept.cfg.stencil, 120, "沒給新厚度時保留原厚度");

  const rethk = E.withPreservedCfg(next, prev, 100);
  assert.equal(rethk.cfg.stencil, 100, "這次讀檔用的厚度為準");
  assert.deepEqual(rethk.cfg.specs.volume, { lsl: 55, usl: 145, tgt: 100 }, "換厚度不丟規格");
});


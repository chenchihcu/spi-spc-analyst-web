// 規格一律由使用者定義：料號規格與分析狀態的換算（畫面流程見 next-cloud、next-local-stencil-spec）
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { loadCore } = createRequire(import.meta.url)("./_load.js");

test("核心：料號規格 → 分析狀態（高度 µm＝鋼板厚度 × 高度 %、群組補齊全板）與草稿 → 規格物件往返一致", () => {
  const c = loadCore();
  const spec = { schema: "spi-part-spec/1", part: "P", stencilRef: 100, note: "",
    specs: { volume: { lsl: 70, tgt: 100, usl: 130 }, hpct: { lsl: 80, tgt: 100, usl: 120 }, area: { lsl: 70, tgt: null, usl: 130 }, offx: { lsl: -50, tgt: 0, usl: 50 }, offy: { lsl: -50, tgt: 0, usl: 50 } },
    groups: { G: { hpct: { lsl: 90, tgt: 100, usl: 110 } } } };
  const st = JSON.parse(JSON.stringify(c.partSpecToState(spec, 150)));
  assert.deepEqual(st.specs.height, { lsl: 120, usl: 180, tgt: 150 }, "150 µm × 80%–120%");
  assert.deepEqual(st.htol, { lo: 80, hi: 120 });
  assert.equal(st.specs.area.tgt, null, "N13：目標空白保留 null，不合成中點冒充使用者規格");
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

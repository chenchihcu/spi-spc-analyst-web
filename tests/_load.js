// 統計核心載入（模組匯入）與頁面測試共用的載入輔助
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
// 頁面測試用的建置：入口為 tests/_entry.mjs（攤平成 window.SPI_MODULES），來源比輸出新時才重建
const HTML = path.join(ROOT, ".build", process.env.SPI_TEST_MINIFY === "1" ? "spi-spc.test.min.html" : "spi-spc.test.html");
function newestMtime(dir) {
  let t = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    t = Math.max(t, e.isDirectory() ? newestMtime(p) : fs.statSync(p).mtimeMs);
  }
  return t;
}
function ensureTestHtml() {
  const inputs = [path.join(ROOT, "src"), path.join(ROOT, "lib")];
  const files = ["tools/build-spa.mjs", "tests/_entry.mjs", "tests/_entry-options.mjs", "tests/_globals.mjs", "tests/_build-test-html.mjs"].map((f) => path.join(ROOT, f));
  const newest = Math.max(...inputs.map(newestMtime), ...files.map((f) => fs.statSync(f).mtimeMs));
  const built = fs.existsSync(HTML) ? fs.statSync(HTML).mtimeMs : 0;
  if (built < newest) {
    const r = require("child_process").spawnSync(process.execPath, [path.join(ROOT, "tests", "_build-test-html.mjs")], { cwd: ROOT, encoding: "utf8" });
    if (r.status !== 0) throw new Error("測試頁面建置失敗：" + r.stderr + r.stdout);
  }
}
ensureTestHtml();

function loadCore() {
  // 統計核心已拆為 ES 模組（src/core/core.mjs）；以 require(esm) 同步匯入，不再從 HTML 取出腳本。
  return require("../src/core/core.mjs");
}

function baseState(core, extra = {}) {
  const clone = (o) => JSON.parse(JSON.stringify(o));
  return {
    ...core.S,
    specs: clone(core.DEF_SPECS),
    stencil: 120,
    htol: { lo: 75, hi: 125 },
    step: { on: false, zones: [] },
    aperture: { groups: {} },
    wipe: 5,
    ...extra,
  };
}

// jsdom 沒有 IndexedDB：每個測試頁面給一個獨立的記憶體版（資料庫功能在 claude.ai／本機檔案時存在瀏覽器）
function withIdb(w) {
  const { IDBFactory, IDBKeyRange } = require("fake-indexeddb");
  w.indexedDB = new IDBFactory(); w.IDBKeyRange = IDBKeyRange;
  if (!w.TextEncoder) w.TextEncoder = TextEncoder; // jsdom 沒有，瀏覽器都有
  if (!w.TextDecoder) w.TextDecoder = TextDecoder;
}

// 規格一律由使用者定義：匯入流程測試先替料號存一版料號規格並設為預設（數值等同內建起始值、鋼板 120 µm），
// 匯入同料號時就會自動套用並帶入鋼板厚度，分析結果與改版前相同
async function seedPartSpec(w, part, { stencil = 120, specs = null, groups = {} } = {}) {
  const M = w.SPI_MODULES;
  const sp = { schema: "spi-part-spec/1", part, stencilRef: stencil, specs: {}, groups: JSON.parse(JSON.stringify(groups)), note: "測試" };
  const src = specs ? JSON.parse(JSON.stringify(specs)) : M.DEF_SPECS;
  for (const k of M.PART_SPEC_METRICS) sp.specs[k] = { ...src[k] };
  const e = M.partSpecEncode(sp);
  if (e.error) throw new Error(e.error);
  // Historical fixture only: product RecDB.create remains cloud-only.
  try { return await M.LocalRec.create({ kind: "spec", part: sp.part, makeDefault: true }, e.bytes, "fixture@example.test"); }
  catch (er) { if (er.existing) return null; throw er; }
}

module.exports = { loadCore, baseState, HTML, withIdb, seedPartSpec };

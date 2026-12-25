// 統計核心載入（模組匯入）與頁面測試共用的載入輔助
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
// 頁面測試用的建置：入口為 tests/_entry.mjs（攤平成 window.SPI_MODULES），來源比輸出新時才重建
const HTML = path.join(ROOT, ".build", "spi-spc.test.html");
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
  const files = ["tools/build-next.mjs", "tools/ai-meta-plugin.mjs", "tests/_entry.mjs", "tests/_build-test-html.mjs"].map((f) => path.join(ROOT, f));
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

module.exports = { loadCore, baseState, HTML, withIdb };

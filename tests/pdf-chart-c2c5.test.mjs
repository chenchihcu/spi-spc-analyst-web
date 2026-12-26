// 圖表審查 C2–C5：PDF 排除筆數真實揭露、直方圖規格線與軸名、圖保持比例、精簡版 JPEG 真轉碼與大小檢查
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { JSDOM } = (() => { try { return require("jsdom"); } catch { return {}; } })();
const { HTML } = require("./_load.js");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PNG_1PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const JPG_1PX = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";

function createPage() {
  const html = fs.readFileSync(HTML, "utf8");
  const rec = { charts: [], images: [], texts: [], dataUrls: [] };
  const dom = new JSDOM(html, {
    runScripts: "dangerously",
    url: "https://spi.example/",
    beforeParse(w) {
      w.HTMLCanvasElement.prototype.getContext = (type) => {
        if (/webgl/.test(type)) return null;
        return new Proxy({
          measureText: () => ({ width: 8 }),
          canvas: null,
        }, {
          get: (t, k) => t[k] ?? (() => {}),
          set: (t, k, v) => ((t[k] = v), true),
        });
      };
      // 依要求格式回傳對應 mime 的真實 1px 圖，並記錄轉碼要求（C5：宣告必須與實際格式一致）
      w.HTMLCanvasElement.prototype.toDataURL = function (type, quality) {
        rec.dataUrls.push({ type: type || "image/png", quality, w: this.width, h: this.height });
        return type === "image/jpeg" ? JPG_1PX : PNG_1PX;
      };
      w.fetch = async (reqUrl) => {
        const u = String(reqUrl);
        if (u.includes("NotoSansTC-400") || u.includes("NotoSansTC-700")) {
          const buf = fs.readFileSync(path.join(ROOT, "vendor", path.basename(u)));
          return { ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
        }
        return { ok: false, status: 404 };
      };
      Object.defineProperty(w.HTMLElement.prototype, "offsetParent", { get() { return w.document.body; } });
      w.Element.prototype.scrollIntoView = () => {};
      w.matchMedia = () => ({ matches: false, addEventListener() {} });
      w.ResizeObserver = class { observe() {} };
      w.scrollTo = () => {};
      const { jsPDF } = require("../vendor/jspdf-4.2.1.umd.min.js");
      // jsPDF 的 API 是逐實例掛的，包裝建構子才能記錄 addImage／text 呼叫
      function WrappedJsPdf(...args) {
        const doc = new jsPDF(...args);
        const addImage = doc.addImage, text = doc.text;
        doc.addImage = function (data, format, x, y, w2, h2, ...rest) {
          rec.images.push({ mime: String(data).slice(0, 30), format, x, y, w: w2, h: h2 });
          return addImage.call(doc, data, format, x, y, w2, h2, ...rest);
        };
        doc.text = function (t, ...rest) {
          rec.texts.push(Array.isArray(t) ? t.join(" ") : String(t));
          return text.call(doc, t, ...rest);
        };
        return doc;
      }
      w.jspdf = { jsPDF: WrappedJsPdf };
      w.Chart = class MockChart {
        constructor(canvas, cfg) { rec.charts.push({ cfg, w: canvas.width, h: canvas.height }); this.canvas = canvas; this.config = cfg; }
        destroy() {}
        static register() {}
      };
      w.SPI_MODULES = { bootSample: true };
    },
  });
  return { dom, w: dom.window, H: dom.window.SPI_MODULES, rec };
}
const plain = (v) => JSON.parse(JSON.stringify(v));

test("C2：PDF 排除筆數是真實計算（缺值列），匯入略過照讀檔紀錄揭露，沒有紀錄時明示無法計算", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const { dom, H, rec } = createPage();
  // 範圍內 3 筆沒有體積量測值：以前硬寫「排除 0 筆／無格式錯誤欄位」
  const base = H.S.rows[0];
  for (let i = 0; i < 3; i++) H.S.rows.push({ ...base, pad: `ZZ${i}`, volume: null });
  H.refresh();
  const total = H.S.rows.length, used = H.S.A.rows.length;
  assert.equal(total - used, 3, "前置：3 筆缺值不納入分析");

  rec.texts.length = 0;
  await H.generateReportPdfBlob({ ctx: { src: null, place: null, sha: "", readNotes: ["略過：40 筆沒有任何量測值（空白或不是數字），沒有讀入，也不算進不良 PPM"] } });
  const t1 = rec.texts.join("\n");
  assert.match(t1, /排除筆數/, "有排除筆數欄位");
  assert.ok(t1.includes("3 筆"), `排除筆數應為真實 3 筆，實際文字：${t1.split("\n").filter((s) => s.includes("筆")).join(" | ")}`);
  assert.match(t1, /無「體積」量測值|沒有體積/, "排除原因寫明缺哪個項目");
  assert.ok(!t1.includes("無格式錯誤欄位"), "不再硬寫無格式錯誤");
  assert.ok(t1.includes("略過：40 筆沒有任何量測值"), "匯入略過照讀檔紀錄列出");

  // 沒有讀檔紀錄（範例／分享還原）：明示無法計算，不假裝 0
  rec.texts.length = 0;
  await H.generateReportPdfBlob();
  const t2 = rec.texts.join("\n");
  assert.match(t2, /匯入時略過筆數無法計算|無法計算.*匯入/, "沒有讀檔紀錄時明示無法計算");
  dom.window.close();
});

test("C2：板序切片加缺值時，PDF 與 Markdown 的總筆數、納入與排除筆數相同", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const { dom, H, rec } = createPage();
  const base = H.S.rows[0];
  for (let i = 0; i < 3; i++) H.S.rows.push({ ...base, pad: `ZZ${i}`, volume: null });
  H.refresh();
  // 切片前比切片後多 100 筆
  const inScope = H.S.rows.length, total = inScope + 100;
  H.S.rowsTotal = total;
  rec.texts.length = 0;
  await H.generateReportPdfBlob();
  const pdf = rec.texts.join("\n").replace(/\s+/g, ""), md = H.reportMdFile(null, "R").data;
  assert.ok(pdf.includes(`${total}筆`) && pdf.includes(`${inScope - 3}筆`) && pdf.includes("103筆"), "PDF：總筆數、納入、排除");
  assert.match(md, new RegExp(`匯入總筆數：${total} 筆；納入分析筆數：${inScope - 3} 筆`));
  assert.match(md, /排除筆數：103 筆（不在分析範圍（板序／群組／元件） 100 筆；範圍內 3 筆無「體積」量測值）/);
  dom.window.close();
});

test("C3：直方圖規格線 plugin 有註冊且真的畫線，軸名含項目與單位，固定 X̄ 有揭露", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const { dom, H, rec } = createPage();
  await H.generateReportPdfBlob();
  const A = H.S.A;
  const hist = rec.charts.find((c) => c.cfg.data.datasets[0].label === "實測頻數");
  assert.ok(hist, "有直方圖");
  const plugins = hist.cfg.plugins || [];
  const vlines = plugins.find((p) => p.id === "vlines");
  assert.ok(vlines, "vlines plugin 已隨圖註冊（以前只有 options、沒有 plugin，規格線不畫）");
  const lines = plain(hist.cfg.options.plugins.vlines.lines);
  assert.deepEqual(lines.map((l) => [l.t, l.v]), [["LSL", A.sp.lsl], ["USL", A.sp.usl], ["目標 T", A.sp.tgt]], "規格線值與規格一致");
  // plugin 真的畫：以假 chart 呼叫 afterDatasetsDraw，記錄描線與標籤
  const drawn = [];
  const fakeCtx = new Proxy({}, {
    get: (t, k) => (k === "fillText" ? (s) => drawn.push(String(s)) : () => drawn.push(String(k))),
    set: () => true,
  });
  vlines.afterDatasetsDraw({ ctx: fakeCtx, chartArea: { top: 0, bottom: 100, left: 0, right: 200 }, scales: { x: { getPixelForValue: (v) => v } } }, {}, { lines });
  assert.ok(drawn.includes("stroke"), "規格線有描線");
  for (const t of ["LSL", "USL"]) assert.ok(drawn.some((s) => s.includes(t)), `規格線標籤 ${t} 有畫`);
  assert.match(hist.cfg.options.scales.x.title.text, /體積.*%/, "直方圖 X 軸名含項目與單位");
  assert.match(hist.cfg.options.scales.y.title.text, /頻數/, "直方圖 Y 軸名為頻數");

  const ctrl = rec.charts.find((c) => c.cfg.data.datasets[0].label === "每板平均");
  assert.match(ctrl.cfg.options.scales.y.title.text, /體積.*%/, "管制圖 Y 軸名含項目與單位");
  assert.match(ctrl.cfg.options.scales.x.title.text, /板/, "管制圖 X 軸名為板");
  const t = rec.texts.join("\n");
  assert.match(t, /固定為 X̄ 圖/, "揭露管制圖固定為 X̄ 圖");
  assert.match(t, /不隨畫面所選管制圖/, "揭露不隨畫面所選圖種變動");
  dom.window.close();
});

test("C4：離線圖的畫布比例與貼進 PDF 的比例一致，不拉伸", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const { dom, H, rec } = createPage();
  await H.generateReportPdfBlob();
  const placements = rec.images.filter((i) => i.w >= 88);
  assert.ok(placements.length >= 4, `至少 4 張圖貼入（實際 ${placements.length}）`);
  assert.ok(rec.charts.length >= placements.length - 1, "圖表數與貼入數相符（3D 快照在測試環境缺席）");
  // 圖表依產生順序貼入；逐張比對畫布比例與貼入比例
  rec.charts.forEach((c, i) => {
    const p = placements[i];
    if (!p) return;
    const canvasRatio = c.w / c.h, placeRatio = p.w / p.h;
    assert.ok(Math.abs(canvasRatio - placeRatio) / placeRatio < 0.02,
      `第 ${i + 1} 張圖畫布 ${c.w}×${c.h}（${canvasRatio.toFixed(2)}）貼成 ${p.w}×${p.h}mm（${placeRatio.toFixed(2)}），比例不一致會拉伸`);
  });
  dom.window.close();
});

test("C5：精簡版圖檔真的轉 JPEG 且宣告一致，回傳大小檢查；完整版維持 PNG", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const { dom, H, rec } = createPage();
  rec.images.length = 0; rec.dataUrls.length = 0;
  const lite = await H.generateReportPdfBlob({ lite: true });
  const chartImgs = rec.images.filter((i) => i.w >= 88);
  assert.ok(chartImgs.length >= 4, "精簡版有圖");
  for (const i of chartImgs) {
    assert.equal(i.format, "JPEG", "精簡版宣告 JPEG");
    assert.match(i.mime, /^data:image\/jpeg/, "精簡版實際資料也是 JPEG（以前 PNG 以 JPEG 宣告）");
  }
  assert.ok(rec.dataUrls.some((d) => d.type === "image/jpeg" && typeof d.quality === "number"), "canvas 以 JPEG＋品質參數轉碼");
  assert.ok(lite.lite, "回傳精簡版大小檢查");
  assert.equal(lite.lite.bytes, lite.blob.size, "大小檢查的 bytes 與實際 Blob 一致");
  assert.equal(lite.lite.limit, 5 * 1024 * 1024, "上限 5 MB");
  assert.equal(lite.lite.overLimit, lite.blob.size > lite.lite.limit, "overLimit 與實際大小一致");

  rec.images.length = 0;
  await H.generateReportPdfBlob();
  for (const i of rec.images.filter((x) => x.w >= 88)) {
    assert.equal(i.format, "PNG", "完整版宣告 PNG");
    assert.match(i.mime, /^data:image\/png/, "完整版實際資料是 PNG");
  }
  // 匯出說明不再保證小於 5MB
  const exportsTsx = fs.readFileSync(path.join(ROOT, "src/next/exports.tsx"), "utf8");
  assert.ok(!exportsTsx.includes("小於 5MB"), "精簡版說明不保證小於 5MB");
  assert.match(exportsTsx, /實際大小依內容而定/, "精簡版說明揭露實際大小依內容而定");
  dom.window.close();
});

test("C5：降品質路徑真的觸發（注入上限）：降一級通過與降到底仍超過", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const { dom, H, rec } = createPage();
  const base = await H.generateReportPdfBlob({ lite: true });
  const size = base.blob.size;
  // 上限設為實際大小-1：0.75 必超過，必須降品質重產；mock 圖大小不隨品質變，最終 overLimit 且品質降到底 0.4
  rec.dataUrls.length = 0;
  const over = await H.generateReportPdfBlob({ lite: true, liteLimit: 1 });
  const quals = [...new Set(rec.dataUrls.filter((d) => d.type === "image/jpeg").map((d) => d.quality))];
  assert.deepEqual(quals, [0.75, 0.55, 0.4], `依序降品質重產，實際 ${quals}`);
  assert.equal(over.lite.overLimit, true);
  assert.equal(over.lite.quality, 0.4);
  assert.equal(over.lite.limit, 1);
  // 上限足夠：第一級就通過，不降品質
  rec.dataUrls.length = 0;
  const ok = await H.generateReportPdfBlob({ lite: true, liteLimit: size * 2 });
  assert.equal(ok.lite.overLimit, false);
  assert.equal(ok.lite.quality, 0.75);
  dom.window.close();
});

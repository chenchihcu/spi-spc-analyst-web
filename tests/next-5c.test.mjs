// 新版面第 5c 批：AI 診斷（送出內容、請求、串流與結果）與 PDF 報告、AI 報告、3D 快照匯出，和現行版同一份程式比對。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import { refPage } from "./_ref-page.mjs";
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (root, t) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t));

const AI_TEXT = "### 結論摘要\n\n- 第一項：U2 BGA 體積偏低\n- 第二項：B09 整板平移\n";
// 兩個頁面共用的瀏覽器替身：2D canvas、PDF 字型、jsPDF、Chart.js（只要能產生圖片網址）、網站的 AI 服務
function stubs(w, calls) {
  w.HTMLCanvasElement.prototype.getContext = (type) => (/webgl/.test(type) ? null : new Proxy({ measureText: () => ({ width: 8 }) }, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => ((t[k] = v), true) }));
  w.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
  w.Element.prototype.scrollIntoView = () => {};
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.ResizeObserver = class { observe() {} disconnect() {} };
  w.scrollTo = () => {};
  w.File = File; // 與替身的 Blob 同一套，否則內容會變成文字「[object Blob]」
  w.Chart = class { constructor() {} destroy() {} static register() {} };
  const { jsPDF } = require("../vendor/jspdf-4.2.1.umd.min.js");
  w.jspdf = { jsPDF };
  Object.assign(w, { TextDecoder, TextEncoder, ReadableStream, Response, Headers });
  w.fetch = async (u, o = {}) => {
    const s = String(u);
    if (/NotoSansTC-(400|700)/.test(s)) {
      const buf = fs.readFileSync(path.join(ROOT, "vendor", path.basename(s)));
      return new Response(buf);
    }
    if (s.startsWith("/api/analyze")) {
      if (!o.method) return new Response(JSON.stringify({ ok: true, providers: {} }), { headers: { "Content-Type": "application/json" } });
      calls.push({ headers: o.headers, body: JSON.parse(o.body) });
      const enc = new TextEncoder(), parts = [AI_TEXT.slice(0, 20), AI_TEXT.slice(20)];
      const body = new ReadableStream({ start(c) { for (const p of parts) c.enqueue(enc.encode(p)); c.close(); } });
      return new Response(body, { headers: { "X-AI-Model": "test-model" } });
    }
    return new Response("{}", { status: 404 });
  };
}

async function nextPage(calls) {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(w) { stubs(w, calls); } });
  const d = dom.window.document;
  (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
  (await until(() => btn(d, "填入範例值"), "範例")).click();
  await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
  btn(d, "③ 開始分析").click();
  await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
  return dom;
}
function captureDownloads(w) {
  const got = [];
  w.Blob = Blob;
  w.URL.createObjectURL = (b) => { got.push({ blob: b }); return "blob:test"; };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () { const g = got[got.length - 1]; if (g && !g.name) g.name = this.download; };
  return got;
}

test("第 5c 批 AI 診斷與 PDF／AI 報告／3D 快照匯出：送出內容與共用函式相同，結果進入報告", async () => {
  const cCalls = [], nCalls = [];
  const ref = refPage({ stubs: (rw) => stubs(rw, cCalls) });
  const dom = await nextPage(nCalls);
  const w = dom.window, d = w.document;
  const q = (id) => d.querySelector(`[data-testid=${id}]`);
  const tab = (label) => [...d.querySelectorAll("[role=tab]")].find((b) => b.textContent.trim() === label);
  try {
    const hook = ref.window.SPI_MODULES;
    await until(() => hook.S.runs && hook.S.runs.length === 2 && hook.S.A && hook.S.F && hook.S.F.meta, "範例狀態");
    const runName = hook.S.runs.find((r) => r.id === hook.S.runId).name;
    const got = captureDownloads(w);

    btn(d, "比較與報告").click();
    (await until(() => tab("AI 診斷"), "AI 診斷分頁")).click();
    await until(() => q("ai"), "AI 卡");
    // 預覽送出內容＝同一回合直接用 apiPayload() 算出的統計摘要
    const det = q("ai").querySelector("details");
    det.open = true;
    det.dispatchEvent(new w.Event("toggle"));
    const pre = await until(() => q("ai").querySelector("pre"), "送出內容預覽");
    const want = JSON.parse(JSON.stringify(hook.apiPayload(false, runName)));
    assert.deepEqual(JSON.parse(pre.textContent), want, "送出內容與共用函式相同");

    q("ai-run").click();
    await until(() => /^完成 · /.test(q("ai-state").textContent), "AI 完成");
    assert.equal(nCalls.length, 1);
    assert.deepEqual(nCalls[0].body.payload, want, "實際送出的內容");
    assert.equal(nCalls[0].headers["X-AI-Provider"], hook.loadAiCfg().activeProvider);
    assert.match(q("ai-state").textContent, /模型 test-model/);
    assert.equal(q("ai-out").querySelector("div").innerHTML, hook.mdLite(AI_TEXT), "結果的呈現與共用函式相同");

    // 匯出：AI 報告與含 AI 段落的分析報告
    tab("匯出與分享").click();
    const exportBtn = (k) => until(() => { const b = q("exp-" + k); return b && !b.disabled && b; }, k + " 按鈕");
    const fresh = async (k) => {
      const n0 = got.length;
      (await exportBtn(k)).click();
      await until(() => got.length > n0 && got[got.length - 1].name, k + " 下載");
      return got[got.length - 1];
    };
    const ai = await fresh("ai-md");
    assert.equal(ai.name, "spi-ai-analysis.md");
    const aiTxt = await ai.blob.text();
    assert.match(aiTxt, new RegExp(`試產回合：${runName}`));
    assert.ok(aiTxt.includes(AI_TEXT), "AI 報告含結果全文");
    const rep = await (await fresh("rep-md")).blob.text();
    assert.ok(rep.includes("### AI 品質工程診斷摘要") && rep.includes(AI_TEXT), "分析報告含 AI 段落");

    // PDF：檔名規則與共用函式相同（時間戳記除外），內容是多頁 PDF
    const pdf = await fresh("rep-pdf");
    const stamp = (n) => n.replace(/_\d{8}-\d{4}(_lite)?\.pdf$/, "");
    assert.equal(stamp(pdf.name), stamp(hook.pdfFileName()), "PDF 檔名");
    assert.match(pdf.name, /\.pdf$/);
    const head = Buffer.from(await pdf.blob.arrayBuffer());
    assert.equal(head.subarray(0, 5).toString(), "%PDF-");
    assert.ok(head.length > 20000, "PDF 有內容");
    const ref2 = await hook.generateReportPdfBlob();
    assert.equal(ref2.doc.getNumberOfPages() > 1, true);
    const lite = await fresh("rep-pdf-lite");
    assert.match(lite.name, /_lite\.pdf$/);

    // Email 轉寄：先產生 PDF，再用裝置分享；分享內容是同一份精簡版 PDF 與畫面上的主旨、內文
    const shared = [];
    Object.assign(q("mail").ownerDocument.defaultView.navigator, { canShare: () => true, share: async (o) => { shared.push(o); } });
    assert.match(q("mail-subject").value, /^SPI·SPC 分析報告｜/);
    assert.ok(q("mail-body").value.includes(`試產回合：${runName}`));
    q("mail-make").click();
    (await until(() => q("mail-share"), "分享鍵")).click();
    await until(() => shared.length, "分享");
    assert.match(shared[0].files[0].name, /_lite\.pdf$/);
    assert.ok(shared[0].files[0].size > 20000);
    assert.equal(shared[0].title, q("mail-subject").value);
    assert.equal(shared[0].text, q("mail-body").value);
    const mw = q("mail").ownerDocument.defaultView, to = q("mail-to");
    Object.getOwnPropertyDescriptor(mw.HTMLInputElement.prototype, "value").set.call(to, "不是地址");
    to.dispatchEvent(new mw.Event("input", { bubbles: true }));
    await until(() => q("mail-bad"), "地址提醒");
    assert.ok(q("mail-open").disabled);

    // 3D 快照：沒有 WebGL 時照實說明
    (await exportBtn("snap-3d")).click();
    await until(() => /無法匯出 3D 快照：環境不支援 WebGL/.test(q("exp-msg").textContent), "3D 快照說明");
  } finally {
    dom.window.close();
    ref.window.close();
  }
});

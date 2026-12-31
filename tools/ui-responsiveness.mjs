// 大量資料時畫面能不能操作（健檢 M10）：用真的 Chromium 開新版面首頁，載入合成的大量測檔，
// 逐步操作並量每一步「主執行緒最長被占用多久」（期間按鈕、捲動與輸入都沒有反應）。
// 資料由本檔合成（確定性、無亂數來源），不含任何實際量測內容。
//
// 用法：node tools/ui-responsiveness.mjs［--html <檔>］［--boards 50］［--pads 2365］［--max-block <ms>］
//   --html       量指定的首頁檔；沒有給時以目前原始碼建置
//   --max-block  任何一步超過這個毫秒數就以非零碼結束；沒有給時只印結果
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { renderNextHtml } from "./build-next.mjs";
import { enforcedCsp, inlineScriptHashes } from "../lib/csp.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };

/** 合成量測檔：boards × pads 筆，58 個元件群組，有板間趨勢、群組差異與少量超規點 */
export function syntheticCsv(boards, pads) {
  let seed = 20261225;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const nd = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const out = ["板號,元件位號,焊墊,元件群組,x,y,padl,padw,刮刀方向,高度(µm),面積,體積,offsetx,offsety"];
  for (let b = 1; b <= boards; b++) for (let p = 0; p < pads; p++) {
    const comp = Math.floor(p / 8), g = comp % 58, bias = ((g % 7) - 3) * 1.5 + b * 0.05, bad = (b * 31 + p * 17) % 997 === 0;
    const h = 120 + bias + nd() * 4, a = 100 + bias * 0.6 + nd() * 3, v = bad ? 62 : (h / 120) * a + nd() * 1.5;
    out.push([`B${String(b).padStart(3, "0")}`, `C${comp + 1}`, `C${comp + 1}-${(p % 8) + 1}`, `PKG${g + 1}`, ((comp % 40) * 5 + (p % 4) * 0.5).toFixed(2), (Math.floor(comp / 40) * 5 + Math.floor((p % 8) / 4) * 2).toFixed(2), 0.3, 1.1, b % 2 ? "前" : "後", h.toFixed(1), a.toFixed(1), v.toFixed(1), (nd() * 9 + 2).toFixed(1), (nd() * 9 - 1).toFixed(1)].join(","));
  }
  return out.join("\n");
}

const PROBE = () => {
  const s = (window.__probe = { last: performance.now(), max: 0, blocked: 0 });
  setInterval(() => { const t = performance.now(), gap = t - s.last - 10; s.last = t; if (gap > s.max) s.max = gap; if (gap > 50) s.blocked += gap; }, 10);
};

export async function measure({ html, boards = 50, pads = 2365, log = console.log }) {
  const csp = enforcedCsp(inlineScriptHashes(html)); // 與正式站相同的規則，背景計算也在同樣的限制下執行
  const server = createServer((req, res) => {
    if (req.url === "/") { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp }); res.end(html); return; }
    if (req.url === "/vendor/spi-process-kb-rules.json") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(readFileSync(join(root, "vendor", "spi-process-kb-rules.json"))); return; }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch();
  const steps = [], errors = [], dir = mkdtempSync(join(tmpdir(), "spi-ui-"));
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    page.setDefaultTimeout(120_000);
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await page.addInitScript(PROBE);
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    const cost = async () => { const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value * 1000])); return { js: m.ScriptDuration, lay: m.LayoutDuration + m.RecalcStyleDuration }; };
    const step = async (name, act, ready) => {
      await page.evaluate(() => { const s = window.__probe; s.last = performance.now(); s.max = 0; s.blocked = 0; });
      const t0 = Date.now(), c0 = await cost();
      await act();
      await page.locator(ready).first().waitFor({ state: "visible" });
      await page.waitForFunction(() => ![...document.querySelectorAll("[role=status],[aria-busy=true]")].some((e) => e.getAttribute("aria-busy") === "true" || /計算|讀取中|畫圖中/.test(e.textContent || "")));
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))));
      const p = await page.evaluate(() => ({ max: window.__probe.max, blocked: window.__probe.blocked }));
      const c1 = await cost();
      steps.push({ 步驟: name, "完成(ms)": Date.now() - t0, "最長沒反應(ms)": Math.round(p.max), "沒反應合計(ms)": Math.round(p.blocked), "程式(ms)": Math.round(c1.js - c0.js), "版面(ms)": Math.round(c1.lay - c0.lay) });
    };
    const btn = (name) => page.getByRole("button", { name });
    // 用真的檔案：直接傳內容時，測試工具會在頁面裡解碼整份檔案，那段時間會算到畫面頭上
    const file = join(dir, "large.csv");
    writeFileSync(file, syntheticCsv(boards, pads));
    await step("載入量測檔", () => page.getByLabel("選擇 SPI 量測檔").setInputFiles(file), "ul[aria-label=讀取結果]");
    const form = page.locator(".form");
    for (const [label, value] of [[/^產品料號/, "PERF"], [/^版次/, "A1"], [/^面別/, "TOP"], [/^鋼板厚度/, "120"], [/^自訂工單號碼/, "W-1"], [/^批號/, "L-1"], [/^量測日期/, "2026-12-01"], [/^量測時間/, "08:30"]]) await form.getByLabel(label).fill(value);
    await step("開始分析 → 1 總覽", () => btn(/開始分析/).click(), "[data-testid=l1-heat-pareto]");
    await step("2 單項分析", () => btn("2 單項分析").click(), "[data-testid=padcpk]");
    await step("換量測項目（高度）", () => page.getByRole("tab", { name: /^高度/ }).first().click(), "[data-testid=padcpk]");
    await step("3 板與焊墊細節", () => btn("3 板與焊墊細節").click(), "[data-testid=diag-matrix]");
    await step("4 關聯分析", () => btn("4 關聯分析").click(), "[data-testid=variance]");
    await step("關聯分析換量測項目（面積）", () => page.getByRole("tab", { name: /^面積/ }).first().click(), "[data-testid=variance]");
    await step("換元件群組", () => page.getByRole("button", { name: "PKG5", exact: true }).first().click(), "[data-testid=variance]");
    await step("比較與報告", () => btn("比較與報告").click(), "[role=tablist]");
    await step("開孔建議", () => page.getByRole("tab", { name: "開孔建議" }).click(), "[data-testid=dfm-tbl]");
    await step("分析報告", () => page.getByRole("tab", { name: "分析報告" }).click(), "[data-testid=report-metrics]");
  } finally {
    await browser.close();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
  log(`資料：${boards} 片板 × ${pads} 焊墊＝${boards * pads} 筆（合成）；${process.platform}，Node ${process.version}`);
  for (const s of steps) log(Object.entries(s).map(([k, v]) => `${k} ${v}`).join("｜"));
  return { steps, errors };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = arg("html", ""), max = Number(arg("max-block", 0));
  const html = file ? readFileSync(file, "utf8") : await renderNextHtml();
  const r = await measure({ html, boards: Number(arg("boards", 50)), pads: Number(arg("pads", 2365)) });
  if (r.errors.length) { console.log("頁面錯誤：\n" + r.errors.join("\n")); process.exitCode = 1; }
  const slow = max ? r.steps.filter((s) => s["最長沒反應(ms)"] > max) : [];
  if (slow.length) { console.log(`超過 ${max} ms 的步驟：${slow.map((s) => s.步驟).join("、")}`); process.exitCode = 1; }
}

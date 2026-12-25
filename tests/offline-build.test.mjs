// 離線版：打包產物是新版面（舊版主畫面已移除），不引用外部資源，即使放在網站上開啟也不連雲端。
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildOffline } from "../tools/build-offline.mjs";

const require = createRequire(import.meta.url);
const { JSDOM } = (() => { try { return require("jsdom"); } catch { return {}; } })();
const fs = require("fs");
const tick = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, n = 250) { for (let i = 0; i < n; i++) { if (fn()) return true; await tick(20); } return false; }

test("離線打包：單一檔案、無外部腳本或 vendor 資源、含離線旗標與內嵌資料", async () => {
  const out = await mkdtemp(join(tmpdir(), "spi-offline-"));
  try {
    const { file, bytes } = await buildOffline({ out, now: new Date("2026-01-02T03:04:05Z") });
    const html = fs.readFileSync(file, "utf8");
    assert.ok(bytes < 15 * 1024 * 1024, "產物需小於 15 MB");
    assert.doesNotMatch(html, /<script[^>]*\ssrc=/, "不可有外部 <script src>");
    assert.doesNotMatch(html, /url\(vendor\//, "字型不可引用 vendor/");
    assert.doesNotMatch(html, /document\.write\('<script src="https:/, "不可保留 CDN 備援");
    assert.match(html, /<head>\r?\n<script>window\.SPI_OFFLINE=true<\/script>/, "離線旗標需在 head 最前面");
    assert.match(html, /window\.SPI_PDF_FONTS=\{reg:"[A-Za-z0-9+/=]{1000,}",bold:"/, "需內嵌 PDF 中文字型");
    assert.match(html, /window\.SPI_KB_RULES=\{/, "需內嵌製程規則");
    assert.match(html, /id="appBuilt">2026-01-02 11:04:05</, "更新時間依 UTC+8 注入");
    // 內嵌資料必須在主腳本之前，且每個內嵌腳本都能通過語法檢查（曾因錨點落在註解內而產生壞腳本）
    assert.ok(html.indexOf("window.SPI_KB_RULES=") < html.indexOf("<body"), "規則資料需在新版面程式（body）之前");
    assert.match(html, /<div id="root"><\/div>/, "離線版是新版面");
    assert.doesNotMatch(html, /id="fileIn"/, "不再含舊版主畫面");
    const vm = require("vm");
    for (const m of html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new vm.Script(m[1]), "離線版內嵌腳本語法需正確");
  } finally { await rm(out, { recursive: true, force: true }); }
});

test("離線版（新版面）：放在網站上開啟也不連雲端；不顯示記錄庫與設定；範例資料可分析", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const out = await mkdtemp(join(tmpdir(), "spi-offline-"));
  try {
    const { file } = await buildOffline({ out });
    const fetched = [];
    const dom = new JSDOM(fs.readFileSync(file, "utf8"), { runScripts: "dangerously", url: "https://spi.example.test/", pretendToBeVisual: true, beforeParse(w) {
      w.HTMLCanvasElement.prototype.getContext = () => null;
      w.fetch = async (u) => { fetched.push(String(u)); throw new Error("離線版不應連網"); };
      w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
      w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.scrollTo = () => {};
    } });
    const d = dom.window.document;
    try {
      assert.equal(dom.window.SPI_OFFLINE, true);
      assert.ok(await until(() => [...d.querySelectorAll("button")].some((b) => /載入範例資料/.test(b.textContent))), "新版面載入頁");
      const texts = [...d.querySelectorAll("button, a")].map((b) => b.textContent.trim());
      assert.ok(!texts.includes("記錄庫") && !texts.includes("設定") && !texts.includes("登出"), "離線版沒有雲端功能入口");
      [...d.querySelectorAll("button")].find((b) => /載入範例資料/.test(b.textContent)).click();
      assert.ok(await until(() => [...d.querySelectorAll("button")].some((b) => b.textContent.trim() === "填入範例值")), "範例資料載入");
      assert.deepEqual(fetched.filter((u) => /\/(api|__me)/.test(u)), [], "沒有呼叫雲端 API");
    } finally { dom.window.close(); }
  } finally { await rm(out, { recursive: true, force: true }); }
});

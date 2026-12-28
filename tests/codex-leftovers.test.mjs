// Codex 審查遺留問題的回歸測試（v10.134.0）：單一元件範圍、AI 摘要的 DOE 範圍、分享連結還原檢視、
// 切換回合後不留舊連結、比較報告確認 A／B 兩邊的紀錄狀態、AI 上限可填非整格數值。
import { settled } from "./_wait.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import * as core from "../src/core/core.mjs";
import { loadEngine } from "./_engine-bundle.mjs";
import { createCloudHarness, installBrowserCloud } from "./_cloud-harness.mjs";
import { pagesSource } from "./_sources.mjs";

const ALL = { group: "ALL", comp: null, from: 1, to: 0 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
const tab = (d, txt) => [...d.querySelectorAll('[role="tab"]')].find((b) => b.textContent.trim() === txt);
const scopeSel = (d, i) => d.querySelectorAll('[aria-label="分析範圍"] select')[i];
function pick(w, sel, v) {
  Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(sel, v);
  sel.dispatchEvent(new w.Event("change", { bubbles: true }));
}
function setVal(w, input, v) {
  Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(input, v);
  input.dispatchEvent(new w.Event("input", { bubbles: true }));
}
let HTML = null;
const html = async () => (HTML ||= await renderNextHtml({ minify: false }));

test("單一元件範圍：元件清單給元件鍵，選了就只算該元件的量測列", async () => {
  const E = await loadEngine(), [run] = E.sampleRuns();
  const u2 = E.compsOf(run, "ALL").find((c) => c.label === "U2");
  const n = run.rows.filter((r) => r.comp === "U2").length;
  assert.ok(n > 0 && n < run.rows.length);
  const v = E.computeView(run, { ...ALL, comp: u2.key }, {});
  assert.equal(v.overview.pads, n);
  assert.equal(E.compLabel(run, u2.key), "U2");
  assert.equal(E.compsOf(run, "U2 BGA").every((c) => run.rows.some((r) => r.comp === c.label && r.group === "U2 BGA")), true);
});

test("AI 摘要的 DOE 只用範圍內的量測列，並寫明反應變數", async () => {
  const E = await loadEngine(), run = E.doeSampleRun();
  const group = [...new Set(run.rows.map((r) => r.group))].find((g) => g.startsWith("C"));
  const doe = (scope) => JSON.parse(E.aiPreview(run, scope, "volume", false));
  const find = (o) => { if (!o || typeof o !== "object") return null; if (o.DOE交互作用) return o.DOE交互作用; for (const v of Object.values(o)) { const x = find(v); if (x) return x; } return null; };
  const got = find(doe({ ...ALL, group }));
  assert.ok(got, "摘要含 DOE 交互作用");
  const st = { ...core.S, ...JSON.parse(JSON.stringify(run.cfg)), group: "ALL", comp: null, rows: run.rows.filter((r) => r.group === group) };
  const want = core.doeAnalyze(st, "vol").interaction.pairs.map((p) => (p.p != null ? Number(p.p.toFixed(4)) : null));
  assert.deepEqual(got.map((p) => p.p), want);
  assert.notDeepEqual(want, find(doe(ALL)).map((p) => p.p), "此例範圍內外的 p 不同，才分辨得出用了哪一份資料");
  assert.ok(got.every((p) => p.反應變數 === core.RESP.vol.label));
});

test("分享檢視還原：元件鍵與舊版只存位號都認得；資料裡沒有的值不套用", async () => {
  const E = await loadEngine(), [run] = E.sampleRuns();
  const u2 = E.compsOf(run, "ALL").find((c) => c.label === "U2").key;
  const f = (view) => E.viewFromShare({ view }, run);
  assert.deepEqual(f({ metric: "height", group: "U2 BGA", comp: u2 }), { metric: "height", group: "U2 BGA", comp: u2, from: 1, to: 0 });
  assert.deepEqual(f({ metric: "height", group: "ALL", comp: "U2" }), { metric: "height", group: "ALL", comp: u2, from: 1, to: 0 });
  assert.deepEqual(f({ metric: "bogus", group: "沒有", comp: "X9" }), { metric: null, group: "ALL", comp: null, from: 1, to: 0 });
  assert.deepEqual(E.viewFromShare({}, run), { metric: null, group: "ALL", comp: null, from: 1, to: 0 });
});

test("開啟分享連結：畫面回到分享時的項目、群組與元件；各頁在單一元件下都畫得出來", async () => {
  const E = await loadEngine(), [run] = E.sampleRuns();
  const u2 = E.compsOf(run, "ALL").find((c) => c.label === "U2").key;
  const pack = gzipSync(Buffer.from(JSON.stringify(E.sharePackOf(run, null, { metric: "height", group: "U2 BGA", comp: u2 }))));
  const errors = [];
  const dom = new JSDOM(await html(), {
    runScripts: "dangerously", url: "https://example.test/?share=" + "A".repeat(22), pretendToBeVisual: true,
    beforeParse(w) {
      Object.assign(w, { TextDecoder, DecompressionStream, ReadableStream, Response, Blob });
      w.addEventListener("error", (e) => errors.push(e.message));
      w.fetch = async (u) => (String(u).startsWith("/api/share?id=")
        ? { ok: true, status: 200, arrayBuffer: async () => pack.buffer.slice(pack.byteOffset, pack.byteOffset + pack.byteLength), json: async () => ({}) }
        : { ok: true, status: 200, json: async () => ({ records: [] }), text: async () => "" });
    },
  });
  const w = dom.window, d = w.document;
  try {
    await until(() => d.querySelector("[data-testid=headline]"), "分享內容開啟到第 1 層");
    assert.equal(scopeSel(d, 0).value, "U2 BGA");
    assert.equal(scopeSel(d, 1).value, u2);
    const n = run.rows.filter((r) => r.comp === "U2").length;
    assert.match(d.querySelector(".scope .now").textContent, new RegExp(`U2 BGA ∩ 元件 U2.*${n.toLocaleString("zh-Hant")} 筆`));
    for (const name of ["2 單項分析", "3 板與焊墊細節", "4 關聯分析", "3D 錫膏模擬", "比較與報告"]) {
      btn(d, name).click();
      await until(() => btn(d, name).className.includes("on") || btn(d, name).getAttribute("aria-current"), name);
      await settled(d.defaultView);
      assert.ok(d.querySelector("main").textContent.length > 200, name + " 有內容");
    }
    assert.deepEqual(errors, []);
  } finally { dom.window.close(); }
});

test("比較報告確認 A、B 兩邊的紀錄狀態；切換回合後不留前一回合的分享連結", async () => {
  const h = await createCloudHarness();
  const pads = ["C1_1,1", "C1_1,2", "U1_1,1", "U1_1,2"], head = ["Component ID", "PAD ID"];
  for (let b = 1; b <= 6; b++) head.push(`Height(%)${b}`, `Volume(%)${b}`, `Area(%)${b}`, `Result${b}`);
  const ids = {};
  for (const part of ["CMP-A", "CMP-B"]) {
    const csv = [head.join(","), ...pads.map((p, i) => [p, ...Array.from({ length: 6 }, (_, b) => `${100 + ((i + b) % 5)},${101 + ((i * 2 + b) % 7) + (part === "CMP-B" ? 1 : 0)},${99 + (b % 3)},PASS`)].join(","))].join("\n") + "\n";
    const place = await h.upload({ kind: "place", part, rev: "V1", side: "TOP", unit: "mm", name: "pl.csv" }, "RefDes,X,Y,PartType,Layer\nC1,10,20,C0402,TOP\nU1,30,25,QFN16,TOP\n");
    const specs = {};
    for (const k of core.PART_SPEC_METRICS) specs[k] = { ...core.DEF_SPECS[k] };
    const enc = core.partSpecEncode(core.stateToPartSpec(part, { specs, groups: {} }, 120, "測試"));
    await h.upload({ kind: "spec", part, name: "s.json", makeDefault: true }, Buffer.from(enc.bytes));
    ids[part] = (await h.upload({ kind: "spi", part, rev: "V1", side: "TOP", placeId: place.id, workOrder: "WO", lot: "L", measuredDate: "2026-12-01", name: part + "_TOP.csv", vendor: "lirong", stencil: 120 }, csv)).id;
  }
  const dom = new JSDOM(await html(), {
    runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true,
    beforeParse(w) {
      installBrowserCloud(w, h);
      Object.assign(w, { ReadableStream, TextDecoder, TextEncoder, Blob });
      Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
    },
  });
  const w = dom.window, d = w.document, q = (id) => d.querySelector(`[data-testid="${id}"]`);
  const names = [], asked = [];
  let answer = false;
  w.confirm = (m) => { asked.push(m); return answer; };
  w.URL.createObjectURL = () => "blob:t";
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () { names.push(this.download); };
  try {
    for (const part of ["CMP-A", "CMP-B"]) {
      const li = await until(() => [...d.querySelectorAll(".recs li")].find((x) => x.textContent.includes(part)), part);
      li.querySelector('[data-testid="cloud-open"]').click();
      await until(() => d.querySelector(".readout")?.textContent.includes(`料號 ${part}`), part + " 開啟");
    }
    await until(() => btn(d, "③ 開始分析") && !btn(d, "③ 開始分析").disabled, "可開始");
    btn(d, "③ 開始分析").click();
    await until(() => q("headline"), "第 1 層");
    btn(d, "比較與報告").click();
    (await until(() => tab(d, "匯出與分享"), "分頁")).click();

    // 畫面上是 B；A 被修正取代 → 比較報告要問，單一回合的檔案不用問
    h.db.prepare("UPDATE records SET lifecycle='superseded' WHERE id=?").run(ids["CMP-A"]);
    const cmp = await until(() => q("exp-cmp-md") && !q("exp-cmp-md").disabled && q("exp-cmp-md"), "比較報告");
    cmp.click();
    await until(() => /已取消匯出/.test(q("exp-msg").textContent), "取消");
    assert.equal(names.length, 0);
    assert.match(asked[0], /比較的回合是「歷史修正前版本」紀錄/);
    answer = true;
    q("exp-cmp-md").click();
    await until(() => names.length === 1, "確認後下載");
    assert.match(names[0], /-歷史修正前版本\.md$/);
    const n = asked.length;
    (await until(() => !q("exp-rep-md").disabled && q("exp-rep-md"), "分析報告")).click();
    await until(() => names.length === 2, "分析報告下載");
    assert.equal(asked.length, n, "B 是有效紀錄，單一回合報告不用確認");

    assert.match(q("share-desc").textContent, /連結將含：全部 .* 筆量測列/, "分享前揭露實際外流內容");
    assert.match(q("share-desc").textContent, /鋼板檔本身不隨連結分享/);
    q("share-make").click();
    await until(() => q("share-url"), "B 的分享連結");
    [...d.querySelectorAll("button.node")].find((b) => b.textContent.includes("CMP-A")).click();
    await until(() => [...d.querySelectorAll("button.node.on")].some((b) => b.textContent.includes("CMP-A")), "切到 A");
    await until(() => !q("share-url"), "A 的畫面沒有 B 的連結");
    // A 已被修正取代：分享同樣要逐次確認（以前繞過），取消就不建立，確認後才建立
    answer = false;
    const askedBefore = asked.length;
    q("share-make").click();
    await until(() => /已取消建立分享連結/.test(q("share-msg").textContent), "取消分享");
    assert.equal(q("share-url"), null);
    assert.match(asked[askedBefore], /此回合是「歷史修正前版本」紀錄/);
    assert.match(asked[askedBefore], /連結將含：全部 .* 筆量測列/);
    answer = true;
    q("share-make").click();
    await until(() => q("share-url"), "確認後建立 A 的分享連結");
  } finally { dom.window.close(); h.close(); }
});

test("AI 上限：1.25 美元、1,500 token 可通過表單檢查並存檔", async () => {
  const calls = [];
  const dom = new JSDOM(await html(), {
    runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true,
    beforeParse(w) {
      Object.assign(w, { TextDecoder });
      w.fetch = async (u, o = {}) => {
        if (o.method === "PUT") calls.push(JSON.parse(o.body));
        const j = String(u).startsWith("/api/analyze") ? { ok: true, provider: "openai", hasServerKey: true, usage: { dailyRequests: 0, monthlyTotalTokens: 0, monthlyUsd: 0 }, providers: {} } : { records: [] };
        return { ok: true, status: 200, json: async () => j, text: async () => JSON.stringify(j) };
      };
    },
  });
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "設定"), "設定")).click();
    const usd = await until(() => d.querySelector("[data-testid=ai-monthlyUsdLimit]"), "費用上限"), tok = d.querySelector("[data-testid=ai-monthlyTokenLimit]");
    setVal(w, usd, "1.25");
    setVal(w, tok, "1500");
    assert.equal(usd.validity.stepMismatch, false);
    assert.equal(tok.validity.stepMismatch, false);
    btn(d, "儲存設定").click();
    await until(() => calls.length, "存檔");
    assert.equal(calls[0].limits.monthlyUsdLimit, 1.25);
    assert.equal(calls[0].limits.monthlyTokenLimit, 1500);
  } finally { dom.window.close(); }
});

test("本機檔原始位元組快取：回合逐出時釋放；板面位置圖不加「怎麼看：」前綴", () => {
  const app = pagesSource();
  assert.match(app, /function pruneLocalSrc\(next: Run\[\]\)/, "有釋放函式");
  assert.equal((app.match(/pruneLocalSrc\(/g) || []).length, 3, "定義加上 loadRuns 與 DOE 範例兩處逐出都呼叫");
  assert.doesNotMatch(app, /怎麼看：/);
});

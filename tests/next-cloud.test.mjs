// 新版面的雲端紀錄：用真的 Worker＋D1 測試台（_cloud-harness）存一筆立榮橫排量測紀錄、受控座標檔與料號預設規格，
// 在新版面列出、搜尋、開啟，確認製程資料帶入且鎖住、座標檔與規格的說明，以及主數字與現行版開啟同一筆紀錄時相同。
// 另測：指紋不符停止開啟、高度欄沒標單位時讓使用者選、沒有座標檔與規格時照實說明。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import * as core from "../src/core/core.mjs";
import { createCloudHarness, installBrowserCloud } from "./_cloud-harness.mjs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { HTML, withIdb } = require("./_load.js");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}

// 立榮橫排：每列一個焊墊，第 1–8 片板橫向排列；數值固定（可重現）
function wideCsv() {
  const nb = 8, pads = [["C1_1", "1"], ["C1_1", "2"], ["C2_1", "1"], ["C2_1", "2"], ["U1_1", "1"], ["U1_1", "2"], ["U1_1", "3"], ["U1_1", "4"]];
  const head = ["Component ID", "PAD ID"];
  for (let b = 1; b <= nb; b++) head.push(`Height(%)${b}`, `Volume(%)${b}`, `Area(%)${b}`, `Result${b}`);
  const lines = [head.join(",")];
  pads.forEach(([c, p], i) => {
    const cells = [c, p];
    for (let b = 1; b <= nb; b++) {
      const w = Math.sin(i * 7 + b * 3) * 6, v = Math.cos(i * 5 + b * 2) * 8;
      cells.push((100 + w).toFixed(1), (102 + v + (b === 6 && i === 4 ? -45 : 0)).toFixed(1), (99 + w / 2).toFixed(1), "PASS");
    }
    lines.push(cells.join(","));
  });
  return lines.join("\n") + "\n";
}
const PLACE = "RefDes,X,Y,PartType,Layer\nC1,10,20,C0402,TOP\nC2,14,20,C0402,TOP\nU1,30,25,QFN16,TOP\n";

function specBody(part, volume = { lsl: 85, usl: 115, tgt: 100 }) {
  const specs = {};
  for (const k of core.PART_SPEC_METRICS) specs[k] = { ...core.DEF_SPECS[k] };
  specs.volume = volume; // 與示範規格不同，套錯規格時 Cpk 會不同
  const enc = core.partSpecEncode(core.stateToPartSpec(part, { specs, groups: {} }, 120, "測試規格"));
  assert.ok(!enc.error, enc.error);
  return Buffer.from(enc.bytes);
}

async function seed() {
  const h = await createCloudHarness();
  const place = await h.upload({ kind: "place", part: "PW", rev: "V1", side: "TOP", unit: "mm", name: "pl.csv" }, PLACE);
  await h.upload({ kind: "spec", part: "PW", name: "規格_PW.json", makeDefault: true }, specBody("PW"));
  const spi = await h.upload({ kind: "spi", part: "PW", rev: "V1", side: "TOP", placeId: place.id, workOrder: "WO-9", lot: "L-7", measuredDate: "2026-12-01", name: "W_TOP.csv", vendor: "lirong", stencil: 120 }, wideCsv());
  return { h, place, spi };
}

function nextPage(h) {
  return renderNextHtml({ minify: false }).then((html) => new JSDOM(html, {
    runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true,
    beforeParse(w) {
      installBrowserCloud(w, h);
      Object.assign(w, { ReadableStream, TextDecoder });
      Object.defineProperty(w, "crypto", { configurable: true, value: globalThis.crypto });
    },
  }));
}

const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
const fieldOf = (d, label) => [...d.querySelectorAll(".field")].find((l) => l.querySelector("span").textContent.replace("＊", "") === label).querySelector("input");
function setVal(w, input, v) {
  const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set;
  setter.call(input, v);
  input.dispatchEvent(new w.Event("input", { bubbles: true }));
}

test("雲端紀錄：列出、搜尋、開啟後帶入製程資料，主數字與現行版開啟同一筆相同", async () => {
  const { h, spi } = await seed();
  const dom = await nextPage(h);
  const w = dom.window, d = w.document;
  let classic;
  try {
    const panel = await until(() => d.querySelector("[data-testid=cloud-panel]"), "雲端紀錄區");
    await until(() => panel.querySelectorAll(".recs li").length === 1, "清單 1 筆");
    const li = panel.querySelector(".recs li");
    assert.match(li.textContent, /PW V1 TOP/);
    assert.match(li.textContent, /受控/);
    assert.match(li.textContent, /批號 L-7 · 工單 WO-9 · 量測 2026-12-01 · 8 片/);

    const search = panel.querySelector("input[type=search]");
    setVal(w, search, "沒有這筆");
    await until(() => /符合 0／1 筆/.test(panel.textContent), "搜尋不到");
    assert.equal(panel.querySelectorAll(".recs li").length, 0);
    setVal(w, search, "wo-9");
    await until(() => panel.querySelectorAll(".recs li").length === 1, "依工單找到（不分大小寫）");

    panel.querySelector("[data-testid=cloud-open]").click();
    const readout = await until(() => d.querySelector(".readout"), "開啟後的讀取結果");
    assert.match(readout.textContent, /8 片板、64 筆焊墊量測/);
    assert.match(readout.textContent, /座標檔：PW V1 TOP/);
    assert.match(readout.textContent, /規格：料號 PW 預設規格 v1/);
    for (const [label, v] of [["產品料號", "PW"], ["版次", "V1"], ["面別", "TOP"], ["自訂工單號碼", "WO-9"], ["批號", "L-7"], ["量測日期", "2026-12-01"], ["鋼板厚度 µm", "120"]]) {
      const inp = fieldOf(d, label);
      assert.equal(inp.value, v, label + " 帶入");
      assert.ok(inp.readOnly, label + " 鎖住");
    }
    assert.equal(fieldOf(d, "數量（片）").readOnly, false, "數量由使用者填");
    assert.ok(btn(d, "③ 開始分析").disabled, "量測時間與數量還沒填");
    setVal(w, fieldOf(d, "量測時間"), "08:30");
    setVal(w, fieldOf(d, "數量（片）"), "8");
    await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
    btn(d, "③ 開始分析").click();
    const head = await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    assert.match(d.querySelector(".trace").textContent, /PW.*V1.*TOP.*工單 WO-9.*2026-12-01 08:30.*8 片/);

    // 現行版開啟同一筆紀錄（自動套用）→ 量測列、規格與主數字要一樣
    classic = new JSDOM(fs.readFileSync(HTML, "utf8").replace(/<script src=[^>]+><\/script>/g, ""), {
      runScripts: "dangerously", url: "https://example.test/",
      beforeParse(cw) {
        cw.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => (k === "measureText" ? () => ({ width: 1 }) : t[k] ?? (() => {})), set: (t, k, v) => { t[k] = v; return true; } });
        cw.Element.prototype.scrollIntoView = () => {};
        cw.matchMedia = () => ({ matches: false, addEventListener() {} });
        cw.ResizeObserver = class { observe() {} disconnect() {} };
        cw.scrollTo = () => {};
        Object.assign(cw, { Response, DecompressionStream, TextDecoder });
        withIdb(cw);
        installBrowserCloud(cw, h);
        cw.SPI_MODULES = { bootSample: true };
      },
    });
    const hook = classic.window.SPI_MODULES;
    await hook.RecDB.ready;
    const rec = (await hook.RecDB.list()).find((r) => r.id === spi.id);
    await hook.openRecord(rec, { autoApply: true });
    await until(() => hook.S.rows.length === 64 && hook.S.partSpec, "現行版套用完成");
    const res = hook.currentAnalysisResult();
    assert.equal(head.textContent, res.headline, "焦點問題句與現行版相同");
    const ppm = [...d.querySelectorAll(".tile")].find((t) => t.textContent.startsWith("實際不良 PPM"));
    assert.equal(ppm.textContent.replace("實際不良 PPM", ""), res.defectPpm == null ? "—" : Math.round(res.defectPpm).toLocaleString("zh-Hant"));
    assert.equal(hook.S.specSrc, "part");
    // 6 項總表的平均與 Cpk、熱圖的元件群組＝現行版同一份量測列與規格算出的值
    const f = (v, dd) => (Number.isFinite(v) ? v.toLocaleString("zh-Hant", { minimumFractionDigits: dd, maximumFractionDigits: dd }) : "—");
    for (const tr of d.querySelectorAll("table.mt tbody tr")) {
      const A = hook.analyze({ ...hook.S, metric: tr.dataset.metric });
      const cells = tr.querySelectorAll("td");
      assert.equal(cells[1].textContent, f(A.gMean, 1), tr.dataset.metric + " 平均");
      assert.ok(cells[3].textContent.startsWith(f(A.cap.cpk, 2)), tr.dataset.metric + " Cpk");
    }
    const groups = [...d.querySelectorAll(".heat thead th[scope=col]")].map((th) => th.textContent.trim()).sort();
    assert.deepEqual(groups, [...new Set(hook.S.rows.map((r) => r.group))].sort(), "元件群組（來自座標檔封裝）相同");
    await sleep(500); // 現行版套用後還會非同步讀板面圖檔；等它結束再關頁
  } finally {
    dom.window.close();
    if (classic) classic.window.close();
    h.close();
  }
});

test("雲端紀錄：指紋不符停止開啟；高度欄沒標單位時讓使用者選；沒有座標檔與規格時照實說明", async () => {
  const { h, spi } = await seed();
  // 改掉 R2 裡的原始檔（長度相同、內容不同）→ 指紋不符
  const key = [...h.objects.keys()].find((k) => k.includes(spi.id));
  assert.ok(key, "找到原始檔物件");
  h.objects.set(key, new Uint8Array(gzipSync(Buffer.from(wideCsv().replace("PASS", "FAIL")))));
  // 一筆通用格式、高度欄沒標單位的舊紀錄（直接寫入，模擬受控匯入前的資料）
  const raw = Buffer.from(fs.readFileSync(new URL("./fixtures/stable-25.csv", import.meta.url)));
  await h.repo.createRecord({ id: "legacyspi0000000000001", kind: "spi", part: "PS", rev: "", side: "TOP", lot: "L-S", name: "s.csv", vendor: "generic", stencil: 120,
    sha256: createHash("sha256").update(raw).digest("hex"), bytes: raw.length, user: "admin@example.test" }, gzipSync(raw));
  const dom = await nextPage(h);
  const w = dom.window, d = w.document;
  try {
    const panel = await until(() => d.querySelector("[data-testid=cloud-panel]"), "雲端紀錄區");
    await until(() => panel.querySelectorAll(".recs li").length === 2, "清單 2 筆");
    const row = (t) => [...panel.querySelectorAll(".recs li")].find((li) => li.textContent.includes(t));

    row("PW V1").querySelector("[data-testid=cloud-open]").click();
    await until(() => panel.querySelector(".err"), "錯誤訊息");
    assert.match(panel.querySelector(".err").textContent, /無法開啟 PW V1：原始檔指紋與上傳時不同，已停止開啟/);
    assert.equal(d.querySelector(".readout"), null, "沒有建立回合");

    assert.match(row("PS TOP").textContent, /舊資料/);
    row("PS TOP").querySelector("[data-testid=cloud-open]").click();
    const ask = await until(() => panel.querySelector(".ask"), "問高度單位");
    assert.match(ask.textContent, /高度欄沒有標單位/);
    btn(d, "µm").click();
    const readout = await until(() => d.querySelector(".readout"), "選單位後開啟");
    assert.match(readout.textContent, /25 片板/);
    assert.match(readout.textContent, /當時沒有使用座標檔/);
    assert.match(readout.textContent, /料號 PS 沒有預設規格/);
    assert.match(readout.textContent, /高度單位：依您選的 µm/);
    assert.equal(fieldOf(d, "版次").readOnly, false, "紀錄沒有版次時由使用者填");
    // 沒有料號規格時與現行版相同：不分析（不拿示範規格代替）
    for (const [label, v] of [["版次", "A"], ["自訂工單號碼", "W-1"], ["量測日期", "2026-12-02"], ["量測時間", "09:00"], ["數量（片）", "25"]]) setVal(w, fieldOf(d, label), v);
    await until(() => /必填 8／8 已填/.test(d.body.textContent), "必填填完");
    assert.ok(btn(d, "③ 開始分析").disabled, "沒有規格不能開始分析");
    assert.match(d.querySelector("[data-testid=no-spec]").textContent, /還沒有預設規格/);
  } finally {
    dom.window.close();
    h.close();
  }
});

test("雲端紀錄回合的匯出與分享：匯出前確認紀錄狀態（非有效要確認、檔名加註、讀不到就停止），分享連結可建立、列出、撤銷", async () => {
  const { h, spi } = await seed();
  const dom = await nextPage(h);
  const w = dom.window, d = w.document;
  const got = [];
  w.Blob = Blob;
  w.TextEncoder = TextEncoder;
  w.URL.createObjectURL = (b) => { got.push({ blob: b }); return "blob:test"; };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () { const g = got[got.length - 1]; if (g && !g.name) g.name = this.download; };
  const asked = [];
  let answer = true;
  w.confirm = (m) => { asked.push(m); return answer; };
  const q = (id) => d.querySelector(`[data-testid=${id}]`);
  const msg = () => q("exp-msg").textContent;
  const exportBtn = (k) => until(() => { const b = q("exp-" + k); return b && !b.disabled && b; }, k + " 按鈕");
  try {
    const panel = await until(() => d.querySelector("[data-testid=cloud-panel]"), "雲端紀錄區");
    await until(() => panel.querySelectorAll(".recs li").length === 1, "清單 1 筆");
    panel.querySelector("[data-testid=cloud-open]").click();
    await until(() => d.querySelector(".readout"), "開啟後的讀取結果");
    setVal(w, fieldOf(d, "量測時間"), "08:30");
    setVal(w, fieldOf(d, "數量（片）"), "8");
    await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
    btn(d, "③ 開始分析").click();
    await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    btn(d, "比較與報告").click();
    (await until(() => [...d.querySelectorAll("[role=tab]")].find((b) => b.textContent.trim() === "匯出與分享"), "匯出與分享分頁")).click();
    assert.match((await until(() => q("exp-src"), "雲端來源說明")).textContent, /每次匯出前都會重新確認紀錄狀態/);

    // 有效紀錄：不用確認，檔名照舊；報告寫明套用的座標檔
    (await exportBtn("rep-md")).click();
    await until(() => /^已下載 spi-spc-report\.md$/.test(msg()), "有效紀錄直接下載");
    assert.equal(asked.length, 0);
    const rep = await got[got.length - 1].blob.text();
    assert.match(rep, /已套用元件中心座標檔：PW V1/);
    assert.match(rep, /試產回合：PW V1 TOP L-7/);

    // 紀錄被修正（舊版）：要確認；取消就不下載，確定則檔名加註
    h.db.prepare("UPDATE records SET lifecycle='superseded' WHERE id=?").run(spi.id);
    answer = false;
    const n0 = got.length;
    (await exportBtn("board-csv")).click();
    await until(() => /已取消匯出/.test(msg()), "取消");
    assert.equal(got.length, n0, "取消後沒有下載");
    assert.match(asked[0], /此回合是「歷史修正前版本」紀錄，不在預設匯出範圍。\n\n仍要匯出？檔名會加註「歷史修正前版本」。/);
    answer = true;
    (await exportBtn("board-csv")).click();
    await until(() => /^已下載 /.test(msg()), "確認後下載");
    assert.match(got[got.length - 1].name, /-歷史修正前版本\.csv$/);

    // 讀不到紀錄狀態：停止匯出
    const realFetch = w.fetch;
    w.fetch = (u, o) => (/meta=1/.test(String(u)) ? Promise.reject(new Error("網路中斷")) : realFetch(u, o));
    const n1 = got.length;
    (await exportBtn("iss-csv")).click();
    await until(() => /無法確認來源紀錄目前狀態，已停止匯出：網路中斷/.test(msg()), "停止匯出");
    assert.equal(got.length, n1);
    w.fetch = realFetch;

    // 分享連結：建立 → 內容是現行版讀得懂的分享格式 → 列出 → 撤銷
    q("share-make").click();
    const url = (await until(() => q("share-url"), "分享連結")).value;
    assert.match(url, /^https:\/\/example\.test\/\?share=[A-Za-z0-9_-]{22}$/);
    assert.match(q("share-msg").textContent, /連結已建立（\d+ KB），.* 前有效。/);
    const id = url.split("=")[1];
    const pack = JSON.parse(gunzipSync(Buffer.from(await (await h.fetch("/api/share?id=" + id)).arrayBuffer())).toString("utf8"));
    assert.equal(pack.kind, "spi-share");
    assert.equal(pack.runs.length, 1);
    assert.equal(pack.runs[0].rows.length, 64);
    assert.equal(pack.runs[0].name, "PW V1 TOP L-7");
    assert.ok(pack.runs[0].cfg.specs && pack.runs[0].cfg.specs.volume, "規格一起分享");
    q("share-mine").click();
    const list = await until(() => q("share-list"), "我的分享清單");
    assert.equal(list.querySelectorAll("tbody tr").length, 1);
    assert.match(list.textContent, /PW V1 TOP L-7.*有效/);
    q("share-revoke").click();
    await until(() => /已撤銷失效/.test(q("share-msg").textContent), "撤銷");
    await until(() => /已撤銷/.test(q("share-list").textContent) && !/有效/.test(q("share-list").querySelector("tbody").textContent), "清單顯示已撤銷");
    assert.equal((await h.fetch("/api/share?id=" + id)).status, 404, "撤銷後連結失效");
  } finally {
    dom.window.close();
    h.close();
  }
});

test("雲端載入兩回合：回合比較與 Markdown 均顯示實際 A/B 規格、不判改善", async () => {
  const h = await createCloudHarness();
  let dom;
  try {
    const raw = wideCsv();
    for (const [part, lsl, usl] of [["PAIR-A", 90, 110], ["PAIR-B", 70, 130]]) {
      const place = await h.upload({ kind: "place", part, rev: "V1", side: "TOP", unit: "mm", name: "pl.csv" }, PLACE);
      await h.upload({ kind: "spec", part, name: "limits.json", makeDefault: true }, specBody(part, { lsl, usl, tgt: 100 }));
      await h.upload({ kind: "spi", part, rev: "V1", side: "TOP", placeId: place.id, workOrder: "WO-9", lot: "L-7",
        measuredDate: "2026-12-01", name: part + "_TOP.csv", vendor: "lirong", stencil: 120 }, raw);
    }
    dom = await nextPage(h);
    const w = dom.window, d = w.document;
    const downloads = [];
    w.Blob = Blob;
    w.TextEncoder = TextEncoder;
    w.URL.createObjectURL = (blob) => { downloads.push(blob); return "blob:compare"; };
    w.URL.revokeObjectURL = () => {};
    w.HTMLAnchorElement.prototype.click = () => {};
    const q = (id) => d.querySelector(`[data-testid="${id}"]`);
    const open = async (part) => {
      const row = await until(() => [...d.querySelectorAll(".recs li")].find(li => li.textContent.includes(part)), part);
      row.querySelector('[data-testid="cloud-open"]').click();
      await until(() => d.querySelector(".readout")?.textContent.includes(`料號 ${part}`), `${part} 套用規格`);
    };
    await open("PAIR-A");
    await open("PAIR-B");
    setVal(w, fieldOf(d, "量測時間"), "08:30");
    setVal(w, fieldOf(d, "數量（片）"), "8");
    await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
    btn(d, "③ 開始分析").click();
    await until(() => q("headline"), "分析畫面");
    btn(d, "比較與報告").click();
    const verdict = await until(() => q("cmp-verdict"), "回合比較");
    assert.match(verdict.querySelector("h2").textContent, /不可直接比較/);
    const specs = d.querySelector('[aria-label="各回合套用規格"]');
    assert.match(specs.children[0].textContent, /PAIR-A.*90–110/);
    assert.match(specs.children[1].textContent, /PAIR-B.*70–130/);
    assert.doesNotMatch(q("cmp-table").textContent, /[▲▼]|p [<=]/);
    assert.equal(q("cmp-issues"), null, "不得把不同基準的問題數標記為增加或減少");

    [...d.querySelectorAll('[role="tab"]')].find(b => b.textContent === "匯出與分享").click();
    (await until(() => q("exp-cmp-md") && !q("exp-cmp-md").disabled && q("exp-cmp-md"), "比較報告按鈕")).click();
    const report = await (await until(() => downloads[0], "比較報告下載")).text();
    assert.match(report, /不可直接比較/);
    assert.match(report, /A 套用規格[\s\S]*90–110[\s\S]*B 套用規格[\s\S]*70–130/);
    assert.doesNotMatch(report, /（p /);
  } finally {
    dom?.window.close();
    h.close();
  }
});

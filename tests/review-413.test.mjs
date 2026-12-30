// #413 審查（v10.203.0）找到的 6 點：每一點都有一條修正前會失敗的測試。全部使用合成資料。
// B1 本機檔案的分享連結、BE2 登出寫入、D1 連板子板的選取鍵、B18 取消與逾時、BE1 本文中斷、FE7 檔案列號。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { JSDOM, VirtualConsole } from "jsdom";
import { handle, issueToken, COOKIE } from "../lib/auth-handler.mjs";
import { Repo } from "../lib/repo.mjs";
import { csvTable } from "../src/domain/import.mjs";
import { createCalcHost } from "../src/next/calc-host.mjs";
import { renderNextHtml } from "../tools/build-next.mjs";
import { syntheticCsv } from "../tools/ui-responsiveness.mjs";
import { loadEngine } from "./_engine-bundle.mjs";
import { gzipSync } from "node:zlib";

const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
const enc = (s) => new TextEncoder().encode(s);
const until = async (fn, what, ms = 30000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await new Promise((r) => setTimeout(r, 5)); } };

/** 連板：8 片 × 2 子板，兩個子板的位號與焊墊同名；子板 2 錫量明顯偏低 */
function panelCsv() {
  const L = ["Board,Figure,Component,PAD ID,X(mm),Y(mm),Volume(%),Height(um),Area(%)"];
  for (let b = 1; b <= 8; b++) for (const f of [1, 2]) for (let c = 1; c <= 6; c++) for (const k of [1, 2])
    L.push(`B${b},${f},U${c},U${c}-${k},${(f - 1) * 60 + c * 4 + k * 0.5},${c * 2},${(f === 1 ? 100 : 62) + ((b * 3 + c * 5 + k) % 5)},${120 + ((b + c) % 3)},99`);
  return L.join("\n") + "\n";
}
const key2 = (level, name) => JSON.stringify(["2", level, name]);

/* ---------- B1 ---------- */
test("B1：本機檔案 → 建立分享 → 開啟分享，仍可分析且標示為示範規格", async () => {
  const E = await loadEngine();
  const run = await E.runFromFile("local_TOP.csv", enc(panelCsv()));
  const pack = JSON.parse(JSON.stringify(E.sharePackOf(run, null, { metric: "volume", group: "ALL" })));
  const [got] = E.runsFromShare(pack);
  assert.equal(got.cfg.specSrc, "sample");
  assert.deepEqual(JSON.parse(JSON.stringify(got.cfg.specs)), JSON.parse(JSON.stringify(run.cfg.specs)), "沿用連結內的規格");
  assert.equal(got.sample, false, "分享回合不是內建範例，載入別的檔案時不會被移除");
});

test("B1：舊連結沒有 specSrc 時沿用連結內的規格；沒有規格值、明確無規格或料號規格資訊不全仍擋下", async () => {
  const E = await loadEngine();
  const base = E.sampleRuns()[0], specs = JSON.parse(JSON.stringify(base.cfg.specs));
  specs.volume = { lsl: 61, usl: 139, tgt: 100 };
  const open = (cfg) => E.runsFromShare({ runs: [{ name: "x", rows: base.rows.slice(0, 40), metrics: ["volume"], cfg }] })[0].cfg;
  const old = open({ specs });
  assert.equal(old.specSrc, "sample");
  assert.equal(old.specs.volume.lsl, 61);
  for (const cfg of [{}, { specs: {} }, { specs, specSrc: "none" }, { specs, partSpec: { part: "PN" } }, { specs, specSrc: "part", partSpec: { part: "PN" } }, { specs, specSrc: "x" }])
    assert.equal(open(cfg).specSrc, "none", JSON.stringify(Object.keys(cfg)) + (cfg.specSrc || ""));
});

test("B1：畫面從分享連結開啟本機檔案的回合，直接到總覽；沒有規格的連結說明要重新索取", async () => {
  const E = await loadEngine();
  const run = await E.runFromFile("local_TOP.csv", enc(panelCsv()));
  const good = E.sharePackOf(run, null, { metric: "volume", group: "ALL" }), none = structuredClone(good);
  none.runs[0].cfg.specSrc = "none";
  for (const [pack, ok] of [[good, true], [none, false]]) {
    const body = gzipSync(JSON.stringify(pack));
    const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://example.test/?share=" + "a".repeat(22), pretendToBeVisual: true, virtualConsole: new VirtualConsole(), beforeParse(w) {
      Object.assign(w, { TextDecoder, Response, DecompressionStream, ReadableStream, Blob });
      w.fetch = async (u) => (String(u).includes("/api/share?id=") ? new Response(body, { headers: { "content-type": "application/gzip" } }) : new Response("{}", { status: 404 }));
    } });
    try {
      const d = dom.window.document;
      if (ok) await until(() => d.querySelector("[data-testid=headline]"), "分享直接開到總覽");
      else {
        const p = await until(() => [...d.querySelectorAll("p.err")].find((x) => /分享內容沒有規格/.test(x.textContent)), "沒有規格的說明");
        assert.match(p.textContent, /向分享者索取/);
        assert.equal(d.querySelector("[data-testid=headline]"), null);
      }
    } finally { dom.window.close(); }
  }
});

/* ---------- BE2、BE1 ---------- */
const ORIGIN = "https://spi.example.test", USER = "a@example.test", T = 1_800_000_000;
function auth() {
  const db = new DatabaseSync(":memory:");
  for (const f of ["0002_free_plan_schema.sql", "0003_v110.sql", "0007_controlled_coordinate_import.sql", "0008_shares_token_hash.sql"]) db.exec(fs.readFileSync(new URL(`../cloudflare/migrations/${f}`, import.meta.url), "utf8"));
  const wrap = (sql, args = []) => ({
    bind(...v) { return wrap(sql, v); },
    async first() { return db.prepare(sql).get(...args) || null; },
    async all() { return { results: db.prepare(sql).all(...args) }; },
    async run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
  });
  const repo = new Repo({ prepare: (sql) => wrap(sql) }, {});
  const env = { AUTH_USERS: JSON.stringify({ [USER]: `pepper-hmac-sha256$600000$${"a".repeat(64)}` }), AUTH_PEPPER: "p".repeat(40), AUTH_SECRET: "s".repeat(40), LOGIN_LIMIT: { limit: async () => ({ success: true }) } };
  const send = (path, init, sec = T) => handle(new Request(ORIGIN + path, init), env, () => new Response("PAGE"), { now: sec * 1000, repo, ip: "203.0.113.1" });
  const logout = (cookie, sec) => send("/__logout", { method: "POST", headers: { cookie, origin: ORIGIN } }, sec);
  return { env, repo, send, logout };
}

test("BE2：登出時讀不到登出時間點，仍要寫入；之後舊憑證不能用", async () => {
  const s = auth(), cookie = `${COOKIE}=${await issueToken(s.env, USER, T - 60)}`;
  const read = s.repo.sessionEpoch.bind(s.repo);
  let fail = 1;
  s.repo.sessionEpoch = async (u) => { if (fail-- > 0) throw new Error("D1 down"); return read(u); };
  const out = await s.logout(cookie);
  assert.equal(out.status, 303);
  assert.match(out.headers.get("set-cookie"), /Max-Age=0/);
  const page = await s.send("/", { headers: { cookie } });
  assert.equal(page.status, 303, "舊憑證已失效");
  assert.match(page.headers.get("location"), /^\/__login/);
});

test("BE2：讀不到也寫不進去時回 503，不清 cookie、不說已登出", async () => {
  const s = auth(), cookie = `${COOKIE}=${await issueToken(s.env, USER, T - 60)}`;
  s.repo.sessionEpoch = s.repo.setSessionEpoch = async () => { throw new Error("D1 down"); };
  const out = await s.logout(cookie);
  assert.equal(out.status, 503);
  assert.equal(out.headers.get("set-cookie"), null);
});

test("BE2：已登出的舊憑證再送登出，不會把後來重新登入的人登出", async () => {
  const s = auth(), old = `${COOKIE}=${await issueToken(s.env, USER, T - 60)}`;
  await s.logout(old);
  const now = `${COOKIE}=${await issueToken(s.env, USER, T + 10)}`;
  assert.equal((await s.logout(old, T + 20)).status, 303);
  assert.equal((await s.send("/", { headers: { cookie: now } }, T + 21)).status, 200);
});

test("BE1：登入本文傳到一半中斷回 400，不往外丟例外", async () => {
  const s = auth();
  let n = 0;
  const body = new ReadableStream({ pull(c) { if (n++) c.error(new Error("reset")); else c.enqueue(enc('{"user":')); } });
  const r = await s.send("/__login", { method: "POST", headers: { origin: ORIGIN }, body, duplex: "half" });
  assert.equal(r.status, 400);
  assert.equal(r.headers.get("set-cookie"), null);
});

/* ---------- FE7 ---------- */
test("FE7：未關閉的引號寫檔案的實際列號（空白列、三種換行、引號內換行都算）", () => {
  for (const nl of ["\n", "\r\n", "\r"]) {
    assert.throws(() => csvTable(["Board,Pad", "", "", "", 'B1,"U1', "B2,U2"].join(nl)), /第 5 列/, JSON.stringify(nl));
    assert.throws(() => csvTable(["Board,Pad", `B1,"U${nl}1"`, 'B2,"U2'].join(nl)), /第 4 列/, JSON.stringify(nl));
  }
});

/* ---------- D1 ---------- */
/** 把連板檔讀成回合；compOnly 時只留元件中心座標 */
async function panelRun(E, compOnly) {
  const run = await E.runFromFile("panel_TOP.csv", enc(panelCsv()));
  assert.equal(new Set(run.rows.map((r) => r.figure)).size, 2, "前提：有兩個子板");
  if (!compOnly) return run;
  const rows = run.rows.map(({ x, y, ...r }) => ({ ...r, componentX: Math.round(x / 4) * 4, componentY: y }));
  return { ...run, rows };
}
const opened = (E, run, pad, board = null) => E.computeDetail(run, FULL, { metric: "volume", board, pad }).pad;

for (const compOnly of [false, true]) test(`D1：原始資料、直方圖清單、散佈點點到的都是同一個子板（${compOnly ? "只有元件座標" : "焊墊座標"}）`, async () => {
  const E = await loadEngine(), run = await panelRun(E, compOnly);
  const all = E.computeDetail(run, FULL, { metric: "volume", board: null, pad: null });
  const raw = all.raw.find((r) => r.board === "B3-2" && r.pad === "U4-1");
  const bins = Array.from({ length: 40 }, (_, i) => E.computeBinRows(run, FULL, { metric: "volume", chart: "xbars", pad: null }, i, 500).rows).flat();
  const bin = bins.find((r) => r.board === "B3-2" && r.pad === "U4-1");
  const sc = E.computeIssueExt(run, FULL, { metric: "volume", matrixBy: "comp", boxBy: "group", factor: "pressure" }).scatter;
  const rel = E.computeDeepExt(run, FULL, { metric: "volume", bins: 10, alignBoard: null, rel: "specScatter" }).rel;
  const pt = (p) => { const id = [...p.okIds, ...p.badIds].find(([b, n]) => b === "B3-2" && n === "U4-1"); return id[2]; };
  for (const [what, key] of [["原始資料", raw.key], ["直方圖清單", bin.key], ["高度與面積散佈", pt(sc)], ["體積與高度散佈", pt(rel)]]) {
    const pad = opened(E, run, key); // 不選板：只靠鍵分辨子板
    assert.ok(pad, what);
    assert.match(pad.label, /子板 2/, what);
    assert.ok(pad.trend.length === 8 && pad.trend.every((t) => t.board.endsWith("-2")), what + "：只有子板 2 的板");
  }
});

test("D1：只有元件座標時，3D 選的焊墊鍵在細節頁選得到同子板的元件；反過來 3D 也找得到", async () => {
  const E = await loadEngine(), run = await panelRun(E, true);
  const pad = opened(E, run, key2("pad", "U4-1"));
  assert.ok(pad, "細節頁有選取");
  assert.equal(pad.key, key2("comp", "U4"));
  const { simFind } = await import("../src/app/sim3d.mts");
  const { model } = E.sim3dTerrain(run, FULL, { boards: null, metric: "volume", base: "target" });
  const byPad = simFind(model, key2("pad", "U4-1")), byComp = simFind(model, key2("comp", "U4"));
  assert.equal(model.comps[byPad.comp].key, key2("comp", "U4"));
  assert.equal(byPad.pad, key2("pad", "U4-1"), "焊墊範圍圖要標示的鍵");
  assert.equal(byComp.comp, byPad.comp);
  assert.equal(simFind(model, "不存在"), null);
  const part = E.sim3dPart(run, FULL, { boards: null, comp: byPad.comp, metric: "volume" });
  assert.ok(part.pads.some((p) => p.key === byPad.pad), "特寫的焊墊用同一種鍵");
});

test("D1：只有名稱的統計（Ppk 排行、面積比、問題證據）開離目標最遠的子板；沒有子板時維持名稱", async () => {
  const E = await loadEngine(), run = await panelRun(E, false);
  assert.equal(E.hasSubBoards(run), true);
  assert.equal(E.spotOfPad(run, FULL, "volume", "U4-1"), key2("pad", "U4-1"), "子板 2 錫量偏低");
  assert.equal(E.spotOfPad(run, FULL, "volume", "U4-1", "B3-1"), JSON.stringify(["1", "pad", "U4-1"]), "證據指定了板就依那片板");
  const plain = E.sampleRuns()[0], p = plain.rows[5].pad;
  assert.equal(E.hasSubBoards(plain), false);
  assert.equal(E.spotOfPad(plain, FULL, "volume", p), p);
  assert.equal(E.computeDetail(plain, FULL, { metric: "volume", board: null, pad: null }).raw[5].key, p);
});

test("D1：空間群聚的點開到畫在那個位置的子板；含子板的鍵換得回位號（板面圖檔依位號找實際焊墊）", async () => {
  const E = await loadEngine(), { compSpotKey, spotName } = await import("../src/app/spot.mts");
  for (const compOnly of [false, true]) {
    const run = await panelRun(E, compOnly);
    // 補審 #408：同名位置依子板分開，不再只留先出現的子板；把子板 2 排到前面，順序也不得影響結果
    const rows = [...run.rows].sort((a, b) => b.figure.localeCompare(a.figure));
    const r2 = { ...run, rows: compOnly ? rows.flatMap((r) => (r.pad.endsWith("-1") ? [r, { ...r, comp: r.comp + "b", pad: r.comp + "b-1", componentY: r.componentY + 30 }] : [r])) : rows };
    const { lisa } = E.computeDeepExt(r2, FULL, { metric: "volume", bins: 10, alignBoard: null, rel: "radar" });
    assert.ok(lisa.valid, lisa.reason);
    const map = new Map(E.computeDetail(r2, FULL, { metric: "volume", board: null, pad: null }).map.points.map((p) => [p.key, p]));
    for (const p of lisa.pts) { const at = map.get(p.key); assert.ok(at, p.pad); assert.deepEqual([at.x, at.y, at.figure], [p.x, p.y, p.pad.split(" · 子板 ")[1]]); }
    assert.deepEqual([...new Set(lisa.pts.map((p) => map.get(p.key).figure))].sort(), ["1", "2"], "兩個子板都有點");
    assert.equal(new Set(lisa.pts.map((p) => p.key)).size, lisa.pts.length, "一點一個位置");
    assert.equal(spotName(compSpotKey(run.rows[0])), run.rows[0].comp);
  }
});

/** 開頁載入一個檔並開始分析 */
async function openPage(csv, prep) {
  const errors = [], vc = new VirtualConsole();
  vc.on("jsdomError", (e) => { if (!/HTMLCanvasElement/.test(String(e))) errors.push(String(e)); }); // jsdom 沒有 canvas
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) { Object.assign(w, { TextDecoder, Response, DecompressionStream }); if (prep) prep(w); } });
  const w = dom.window, d = w.document, u8 = enc(csv);
  const btn = (t) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t));
  const inp = await until(() => d.querySelector("input[type=file]"), "檔案欄");
  Object.defineProperty(inp, "files", { configurable: true, value: [{ name: "p_TOP.csv", arrayBuffer: async () => u8.buffer.slice(0) }] });
  inp.dispatchEvent(new w.Event("change", { bubbles: true }));
  const start = async () => {
    await until(() => d.querySelector(".readout"), "讀取結果");
    const vals = { 產品料號: "P", 版次: "A1", 面別: "TOP", 鋼板厚度: "120", 自訂工單號碼: "W-1", 批號: "L-1", 量測日期: "2026-12-01", 量測時間: "08:30" };
    for (const l of d.querySelectorAll(".form label")) {
      const k = Object.keys(vals).find((x) => l.textContent.trim().startsWith(x)), i = l.querySelector("input");
      if (!k) continue;
      Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(i, vals[k]);
      i.dispatchEvent(new w.Event("input", { bubbles: true }));
    }
    await until(() => !btn("③ 開始分析").disabled, "必填填完");
    btn("③ 開始分析").click();
  };
  return { dom, w, d, btn, errors, start };
}

test("D1：畫面上點子板 2 的原始資料列 → 細節頁與 3D 都選到子板 2，讀屏文字不唸原始鍵", async () => {
  const p = await openPage(panelCsv());
  try {
    await p.start();
    await until(() => p.d.querySelector("[data-testid=headline]"), "總覽");
    p.btn("3 板與焊墊細節").click();
    const row = await until(() => [...p.d.querySelectorAll("table.raw tbody tr")].find((r) => r.cells[0].textContent === "B3-2" && r.cells[1].textContent.trim() === "U4-1"), "子板 2 的列");
    row.querySelector("button").click();
    const h = () => p.d.querySelector("[data-testid=pad] h2").textContent;
    await until(() => /U4-1/.test(h()), "單一焊墊");
    assert.equal(h(), "焊墊 U4-1 · 子板 2");
    assert.equal(p.d.querySelector("[data-testid=bmap] .on").getAttribute("data-key"), key2("pad", "U4-1"));
    p.btn("3D 錫膏模擬").click();
    const on = await until(() => p.d.querySelector("[data-testid=sim3d-ranges] [aria-pressed=true]"), "3D 的焊墊範圍圖有標示");
    assert.equal(on.getAttribute("data-pad"), "U4-1");
    const live = p.d.querySelector("[data-testid=sim3d-live]").textContent;
    assert.match(live, /已選零件 U4 · 子板 2，焊墊 U4-1$/);
    // 在 3D 改點同一顆零件的另一個焊墊，回細節頁仍是子板 2
    [...p.d.querySelectorAll("[data-testid=sim3d-ranges] [data-pad]")].find((g) => g.dataset.pad === "U4-2").dispatchEvent(new p.w.MouseEvent("click", { bubbles: true }));
    await until(() => /焊墊 U4-2$/.test(p.d.querySelector("[data-testid=sim3d-live]").textContent), "改選");
    p.btn("3 板與焊墊細節").click();
    await until(() => p.d.querySelector("[data-testid=pad] h2")?.textContent === "焊墊 U4-2 · 子板 2", "回細節頁");
    assert.deepEqual(p.errors, []);
  } finally { p.dom.window.close(); }
});

/* ---------- B18 ---------- */
function bigRun(E) {
  const base = E.sampleRuns()[0], rows = [];
  for (let c = 0; c < 8; c++) for (const r of base.rows) rows.push({ ...r, board: `${r.board}#${c}` });
  return { ...base, rows };
}
/** 與正式 Worker 相同的 calc-host；st.block 為真時收到計算就不回應（模擬很慢） */
const host = (st) => () => {
  st.made = (st.made || 0) + 1;
  let dead = false;
  const w = { terminate() { dead = true; st.killed = (st.killed || 0) + 1; } };
  const run = createCalcHost((m) => { const data = structuredClone(m); setTimeout(() => { if (!dead) w.onmessage({ data }); }, 0); });
  w.postMessage = (m) => {
    const x = structuredClone(m);
    if (x.op === "rows") st.rows = (st.rows || 0) + x.part.length;
    if (x.op === "call") { (st.calls ||= []).push(x.fn); if (st.block?.(x)) return; }
    setTimeout(() => { if (!dead) run(x); }, 0);
  };
  return w;
};
async function withWorker(E, factory, ms, stale, fn) {
  E.__setCalcWorkerFactoryForTest(factory, ms, stale);
  try { return await fn(); } finally { E.__setCalcWorkerFactoryForTest(null); }
}

test("B18：取消一整批計算只用同一個背景，量測列不重送", async () => {
  const E = await loadEngine(), st = {}, run = bigRun(E);
  await withWorker(E, host(st), 20000, 10000, async () => {
    const batch = ["computeView", "computeDfm", "computeStatsList", "computeRelations"].map((fn) => E.calcInBackground(fn, [run], fn === "computeView" ? [FULL] : fn === "computeDfm" ? [] : [FULL, { metric: "volume" }]));
    await until(() => st.calls?.length, "第一件送出");
    for (const c of batch) c.cancel();
    for (const c of batch) assert.equal((await c.promise).via, "stale");
    assert.equal((await E.calcInBackground("computeDoe", [run], ["vol"]).promise).via, "worker");
    assert.equal(st.made, 1, "背景沒有重建");
    assert.equal(st.killed || 0, 0);
    assert.equal(st.rows, run.rows.length, "量測列只送一次");
    assert.deepEqual(st.calls, ["computeView", "computeDoe"], "排隊中的沒有送出");
  });
});

test("B18：逾時後重試會等更久；選「仍要計算」直接用最長的上限，都在背景算完", async () => {
  const E = await loadEngine(), run = E.sampleRuns()[0];
  for (const toEnd of [false, true]) {
    // 每次計算要 150 ms：第一級 40 ms 一定逾時，第二級 90 ms 也不夠，第三級夠
    const slow = () => { const w = { terminate() { w.dead = true; }, postMessage(m) { if (m.op === "call") setTimeout(() => { if (!w.dead) w.onmessage({ data: { op: "result", seq: m.seq, out: 7 } }); }, 150); } }; return w; };
    await withWorker(E, slow, [40, 90, 5000], undefined, async () => {
      const go = async () => (await E.calcInBackground("computeDoe", [run], ["vol"]).promise).via;
      assert.equal(await go(), "timeout");
      E.waitLonger(toEnd);
      if (!toEnd) { assert.equal(await go(), "timeout"); E.waitLonger(false); }
      assert.equal(await go(), "worker");
    });
  }
});

test("B18：匯出全板檔案時，問題清單先在背景算好；逾時不在主執行緒算，再按一次會等到算完", async () => {
  const E = await loadEngine(), run = bigRun(E), st = {}, part = { ...FULL, from: 1, to: 60 };
  await withWorker(E, host(st), 20000, undefined, async () => {
    const f = await E.exportFile(run, part, "dfm-csv", {});
    assert.ok(f.data.length > 100);
    assert.deepEqual(st.calls, ["detectForTransfer"], "全板的問題清單由背景算");
  });
  const cold = bigRun(E), hang = { block: () => true };
  await withWorker(E, host(hang), [60, 100, 200], undefined, async () => {
    await assert.rejects(E.exportFile(cold, FULL, "iss-csv", {}), /再按一次會等到算完/);
    assert.equal(await E.prepareIssues(cold, FULL), "timeout", "主執行緒沒有自己算");
  });
});

/** 以 calc-host 代替 Worker 開頁；st.hold 為真時不回應計算（模擬很慢的裝置）。逾時壓縮成 30 秒 → 0.3 秒、10 分鐘 → 60 秒 */
const slowPage = (st) => openPage(syntheticCsv(12, 1750), (w) => {
  const T0 = w.setTimeout.bind(w);
  w.setTimeout = (f, ms, ...a) => T0(f, ms >= 600000 ? 60000 : ms >= 30000 ? (st.read ? ms / 100 : ms) : ms, ...a);
  w.Worker = class {
    constructor() { this.h = createCalcHost((m) => { const data = structuredClone(m); setTimeout(() => this.onmessage && this.onmessage({ data }), 0); }); }
    postMessage(m) { const x = structuredClone(m); if (x.op === "call") { st.calls.push(x.fn); if (st.hold) return; } this.h(x); }
    terminate() { this.onmessage = null; }
  };
  w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
});

test("B18：問題偵測逾時有「重試」與「仍要計算」；選仍要計算後在背景算完並顯示結果", async () => {
  const st = { hold: true, calls: [] }, p = await slowPage(st);
  try {
    await until(() => p.d.querySelector(".readout"), "讀檔");
    st.read = true; // 讀完檔才壓縮逾時
    await p.start();
    const card = await until(() => p.d.querySelector("[data-testid=detect-timeout]"), "偵測逾時說明");
    assert.match(card.textContent, /沒有回應，已停止/);
    assert.ok([...card.querySelectorAll("button")].some((b) => b.textContent === "重試"));
    assert.deepEqual(st.calls, ["detectForTransfer"], "偵測逾時時不接著算各頁（會再逾時一次）");
    st.hold = false;
    card.querySelector("[data-testid=calc-anyway]").click();
    await until(() => p.d.querySelector("[data-testid=headline]"), "算完顯示總覽", 60000);
    assert.equal(p.d.querySelector("[data-testid=detect-timeout]"), null);
    assert.deepEqual(p.errors, []);
  } finally { p.dom.window.close(); }
});

test("B18：某個範圍偵測逾時後離開再回來會重新偵測，算好就收掉逾時說明並顯示各頁", async () => {
  const st = { hold: false, calls: [] }, p = await slowPage(st);
  try {
    await p.start();
    await until(() => p.d.querySelector("[data-testid=headline]"), "總覽", 60000);
    const to = () => [...p.d.querySelectorAll(".scope select")].at(-1);
    const pick = (v) => { to().value = v; to().dispatchEvent(new p.dom.window.Event("change", { bubbles: true })); };
    const timedOut = () => p.d.querySelector("[data-testid=detect-timeout]"), shown = () => !timedOut() && p.d.querySelector("[data-testid=headline]") && !/背景計算/.test(p.d.querySelector("main").textContent);
    const full = to().value, part = [...to().options].map((o) => o.value).find((v) => v !== full && Number(v) >= 6);
    st.hold = st.read = true;
    pick(part);
    await until(timedOut, "逾時說明");
    st.hold = st.read = false;
    pick(full);
    await until(shown, "回到原範圍");
    pick(part);
    await until(() => to().value === part && shown(), "同一範圍重新算好", 20000);
    assert.deepEqual(p.errors, []);
  } finally { p.dom.window.close(); }
});

test("B18：各頁計算逾時時一次說明，不用一件一件等到逾時；仍要計算後顯示結果", async () => {
  const st = { hold: false, calls: [] }, p = await slowPage(st);
  try {
    await p.start();
    await until(() => p.d.querySelector("[data-testid=headline]"), "總覽", 60000);
    st.hold = st.read = true; st.calls.length = 0;
    p.btn("2 單項分析").click();
    const card = await until(() => p.d.querySelector("[data-testid=error-boundary]"), "單項分析逾時");
    assert.ok(st.calls.length <= 2, "第一件逾時後其餘不再各等一次");
    st.hold = false;
    card.querySelector("[data-testid=calc-anyway]").click();
    await until(() => p.d.querySelector("[data-testid=padcpk]"), "單項分析算完", 60000);
    assert.deepEqual(p.errors, []);
  } finally { p.dom.window.close(); }
});

test("B18：讀大檔逾時會問要不要繼續，選「仍要計算」後讀完", async () => {
  let slow = true;
  const p = await openPage(syntheticCsv(12, 1750), (w) => {
    const T0 = w.setTimeout.bind(w);
    w.setTimeout = (f, ms, ...a) => T0(f, ms >= 600000 ? 60000 : ms >= 30000 ? ms / 100 : ms, ...a);
    w.Worker = class {
      constructor() { this.h = createCalcHost((m) => { const data = structuredClone(m); setTimeout(() => this.onmessage && this.onmessage({ data }), 0); }); }
      postMessage(m) { const x = structuredClone(m); if (!slow) this.h(x); }
      terminate() { this.onmessage = null; }
    };
    w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
  });
  try {
    const ask = await until(() => p.d.querySelector("[data-testid=file-ask]"), "讀檔逾時的詢問");
    assert.match(ask.textContent, /背景讀檔超過 30 秒/);
    slow = false;
    ask.querySelector("[data-testid=calc-anyway]").click();
    await until(() => p.d.querySelector(".readout"), "讀完", 60000);
    assert.equal(p.d.querySelector("[data-testid=file-ask]"), null);
  } finally { p.dom.window.close(); }
});

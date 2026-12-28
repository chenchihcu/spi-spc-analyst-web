// 稽核批次10 A路：F02 路由遺失、F03 登入失效無出路、A10 圖表觸控/tooltip 單位、N26 快取鍵碰撞
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("F02 hash 路由：頁面/項目/範圍可往返，非法值 fail-closed 回 null/預設", async () => {
  const route = await import("../src/next/route.mts");
  const st = { layer: "l2", metric: "height", group: "U2 BGA", comp: '["F1","comp","U2"]', from: 2, to: 5 };
  assert.deepEqual(route.parseRoute(route.formatRoute(st)), st, "format→parse 往返不遺失");
  assert.deepEqual(route.parseRoute("#/l1"), { layer: "l1", metric: "volume", group: "ALL", comp: null, from: 1, to: 0 });
  assert.equal(route.parseRoute("#/nope"), null, "未知頁面不得亂跳");
  assert.equal(route.parseRoute(""), null);
  assert.equal(route.parseRoute("#/l2?m=evil&from=-3&to=abc"), null, "非法項目/板序整組拒絕，不部分套用");
  assert.equal(route.parseRoute("#/l2?from=5&to=2"), null, "板序顛倒拒絕");
  // App 接線：換頁 pushState、返回 popstate 還原、重新整理後開始分析回到原頁
  const app = src("src/next/App.tsx");
  assert.match(app, /parseRoute\(/, "App 要讀 hash 路由");
  assert.match(app, /pushState\(/, "換頁要寫入歷史，返回才有上一頁");
  assert.match(app, /addEventListener\("popstate"/, "返回/前進要還原頁面");
  assert.match(app, /pendingLayer/, "重新整理後（資料重載）開始分析要回到原頁，不一律回總覽");
});

test("F03 登入失效：401 發出事件供畫面顯示重新登入，login next 只准站內路徑", async () => {
  const api = await import("../src/infra/record-api.mjs");
  assert.equal(typeof api.loginUrlFor, "function", "要有共用重新登入網址組裝");
  assert.equal(api.loginUrlFor("/", "", "#/l2?m=height"), "/__login?next=" + encodeURIComponent("/#/l2?m=height"), "登入後回到原頁（含 hash 路由）");
  assert.equal(api.loginUrlFor("//evil.example", "", ""), "/__login?next=%2F", "站外 next 拒絕");
  assert.equal(api.loginUrlFor("/__logout", "", ""), "/__login?next=%2F", "不得導向登出等內部路徑");
  // 401 時通知畫面（不是只丟「尚未登入」文字讓使用者卡住）
  const win = new EventTarget();
  globalThis.window = win;
  try {
    let heard = 0;
    win.addEventListener(api.AUTH_EXPIRED_EVENT, () => heard++);
    const reply = { ok: false, status: 401, json: async () => ({ error: "請先登入" }) };
    await assert.rejects(api.apiJson(async () => reply, "/api/records"), /^Error: 尚未登入$/);
    assert.equal(heard, 1, "401 必須發出登入失效事件");
    const reply403 = { ok: false, status: 403, json: async () => ({ error: "需要管理者權限" }) };
    await assert.rejects(api.apiJson(async () => reply403, "/api/records"), /需要管理者權限/);
    assert.equal(heard, 1, "403 權限不足不得誤報登入失效");
  } finally {
    delete globalThis.window;
  }
  const app = src("src/next/App.tsx");
  assert.match(app, /AUTH_EXPIRED_EVENT/, "App 要聽登入失效事件");
  assert.match(app, /重新登入/, "畫面要有重新登入出路");
  assert.match(app, /loginUrlFor\(/, "重新登入連結要帶回原頁");
});

test("A10 圖表觸控目標放大（透明命中區）且 tooltip 帶單位/軸名", () => {
  const charts = src("src/next/charts.tsx");
  // 點圖：透明命中圓 r=22（直徑 44px），不是只靠 r=3.5 的可見點
  assert.match(charts, /HIT_R = 22/, "命中半徑 22px（44px 觸控目標）");
  assert.ok((charts.match(/className="hit-area"/g) || []).length >= 4, "Bars/LineLimit/Scatter/Boxes 都要有透明命中區");
  assert.match(charts, /width=\{slot\}[^>]*className="hit-area"|className="hit-area"[^>]*width=\{slot\}/, "長條/盒鬚命中區寬＝整個槽寬，不只可見長條寬");
  // Lines tooltip 以前只有系列名＋數值，沒有 y 軸名（單位在 yTitle）
  assert.match(charts, /data-tip=\{`\$\{props\.labels\[i\]\}\\n\$\{s\.name\} \$\{fmt\(v, props\.digits \?\? 2\)\}\$\{props\.yTitle/, "Lines tooltip 要帶 yTitle 單位");
  // Boxes 預設 tooltip 要帶 yTitle
  assert.match(charts, /props\.yTitle \? props\.yTitle \+ "\\n" : ""/, "Boxes tooltip 要帶 yTitle 單位");
  // 管制圖點同樣放大命中區
  const ctl = src("src/next/control-chart.tsx");
  assert.match(ctl, /className="hit-area"/, "管制圖點要有透明命中區");
  // 製程因素散佈 y 軸名帶單位
  const diag = src("src/next/diag-cards.tsx");
  assert.match(diag, /yLabel=\{props\.unit \? `量測平均（\$\{props\.unit\}）` : "量測平均"\}/, "因素圖 y 軸/tooltip 要帶單位");
  // 命中區樣式：透明、不擋焦點外框
  assert.match(src("src/next/index.html"), /hit-area[^{]*\{fill:transparent/, "命中區 CSS 透明");
});

test("N26 快取鍵碰撞：anKey/clsSig/calcKeyOf 區分 Infinity/NaN/undefined/-0 與物件型別", async () => {
  const { anKey, clsSig } = await import("../src/core/analyze.mjs");
  const base = { specs: { volume: { lsl: 70, usl: 130, tgt: 100 } }, specSrc: "sample", specsG: null, stencil: 120, htol: { lo: 75, hi: 125 }, step: { on: false, zones: [] }, heightUnit: "um", metric: "volume", group: "ALL", comp: null, cusumCenter: undefined, sqDir: "Y", xrSize: 4, xrMode: "board" };
  // JSON.stringify 把 Infinity/NaN 變 null：stencil Infinity（padThk=Infinity）與 null（回退 120）行為不同，不得同鍵
  assert.notEqual(clsSig({ ...base, stencil: Infinity }), clsSig({ ...base, stencil: null }), "stencil Infinity vs null");
  assert.notEqual(clsSig({ ...base, stencil: NaN }), clsSig({ ...base, stencil: null }), "stencil NaN vs null");
  assert.notEqual(clsSig({ ...base, stencil: undefined }), clsSig({ ...base, stencil: null }), "stencil undefined vs null");
  assert.notEqual(anKey({ ...base, xrSize: Infinity }), anKey({ ...base, xrSize: null }), "xrSize Infinity（子組大小 Infinity）vs null（回退 4）");
  assert.notEqual(anKey({ ...base, cusumCenter: NaN }), anKey({ ...base, cusumCenter: null }));
  assert.notEqual(clsSig({ ...base, specs: { volume: { lsl: -0, usl: 130 } } }), clsSig({ ...base, specs: { volume: { lsl: 0, usl: 130 } } }), "-0 vs 0");
  // 同內容不同鍵序同鍵（不得只因物件鍵序不同就重算/或反之誤判）
  assert.equal(clsSig({ ...base, specs: { volume: { usl: 130, lsl: 70, tgt: 100 } } }), clsSig(base), "鍵序不影響簽章");
  assert.equal(anKey(base), anKey({ ...base }), "同設定同鍵");
  // calcKeyOf：Map/Set/函式以前都變 {} 或同源碼碰撞
  const cc = await import("../src/next/calc-client.mjs");
  const ids = new WeakMap(); let n = 0;
  const idOf = (o) => { if (!ids.has(o)) ids.set(o, ++n); return ids.get(o); };
  const k = (a) => cc.calcKeyOf(a, idOf);
  assert.notEqual(k([{ a: new Map([["x", 1]]) }]), k([{ a: {} }]), "Map 不得與 {} 碰撞");
  assert.notEqual(k([{ a: new Map([["x", 1]]) }]), k([{ a: new Map([["x", 2]]) }]), "Map 內容不同鍵不同");
  assert.notEqual(k([{ a: new Set([1]) }]), k([{ a: new Set([2]) }]), "Set 內容不同鍵不同");
  const f1 = () => 1, f2 = () => 1;
  assert.notEqual(k([{ a: f1 }]), k([{ a: f2 }]), "同源碼不同函式不得碰撞");
  assert.equal(k([{ a: 1, b: 2 }]), k([{ b: 2, a: 1 }]), "calcKeyOf 鍵序不影響");
});

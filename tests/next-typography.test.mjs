// 文字規則（docs/typography.md）：新版面與登入頁的字型、字級、字重、文字色都只引用同一套 token。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../src/next/index.html", import.meta.url), "utf8");
const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
const tsxDir = new URL("../src/next/", import.meta.url);
const tsx = fs.readdirSync(tsxDir).filter((f) => /\.(tsx|ts|mts)$/.test(f)).map((f) => [f, fs.readFileSync(new URL(f, tsxDir), "utf8")]);

const rootVars = (css) => {
  const out = {};
  for (const block of css.matchAll(/:root\{([^}]*)\}/g)) {
    for (const m of block[1].matchAll(/--([a-z0-9-]+):([^;}]+)/gi)) out[m[1]] = m[2].trim();
  }
  return out;
};
const V = rootVars(style);

const SCALE = { "fs-brand": "32px", "fs-kpi": "24px", "fs-title": "18px", "fs-heading": "16px", "fs-body": "14px", "fs-ui": "13px", "fs-caption": "12px", "fs-input": "16px" };

/** 把樣式拆成「選擇器 → 宣告」；@media 區塊只保留內層規則。 */
function rules(css) {
  const out = [];
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(flat))) out.push({ sel: m[1].trim().replace(/^@media[^{]*\{\s*/, ""), body: m[2] });
  return out;
}
const R = rules(style);
const printRules = new Set(R.filter((r) => /\.report-doc\s*\*|\.report-doc\{[^}]*#000/.test(r.sel + "{" + r.body)).map((r) => r.sel));

test("字級 token：8 級、值與舊版／登入頁同名同值、沒有小於 12px", () => {
  for (const [k, v] of Object.entries(SCALE)) assert.equal(V[k], v, `--${k} 應為 ${v}`);
  for (const v of Object.values(SCALE)) assert.ok(parseInt(v, 10) >= 12);
  assert.equal(V["fw-normal"], "400");
  assert.equal(V["fw-bold"], "700");
  for (const k of ["lh-body", "lh-tight", "lh-doc"]) assert.ok(V[k], `缺少 --${k}`);
  for (const k of ["f-body", "f-display", "f-mono"]) assert.ok(V[k], `缺少 --${k}`);
  assert.match(V["f-body"], /PingFang TC/);
  assert.match(V["f-body"], /Microsoft JhengHei/);
  assert.match(V["f-body"], /Noto Sans TC/);
  assert.match(V["f-body"], /sans-serif$/);
});

test("頁面樣式的字級只用 token；圖表舊值由最後的圖表文字規則覆寫成 12px", () => {
  const chartRule = R.filter((r) => /font-size:var\(--fs-caption\)/.test(r.body) && /\.svgc \.rlab/.test(r.sel)).pop();
  assert.ok(chartRule, "缺少圖表文字收尾規則");
  const chartSels = new Set(chartRule.sel.split(",").map((s) => s.trim()));
  // 收尾規則必須是全檔最後一條設定字級的圖表規則（同權重後者勝）
  const idx = R.indexOf(chartRule);
  const bad = [];
  R.forEach((r, i) => {
    for (const m of r.body.matchAll(/font-size:\s*([^;}]+)/g)) {
      const v = m[1].trim();
      if (/^var\(--fs-[a-z-]+\)$/.test(v) || v === "inherit") continue;
      const sels = r.sel.split(",").map((s) => s.trim());
      if (i < idx && sels.every((s) => chartSels.has(s))) continue;
      bad.push(`${r.sel}{font-size:${v}}`);
    }
  });
  assert.deepEqual(bad, [], "裸字級：\n" + bad.join("\n"));
  assert.ok(!/font-size:[^;}]*(rem|em)\b/.test(style), "不得用 rem／em");
});

test("字重只有 400／700（或 token），沒有 500／600／800／900", () => {
  const bad = [...style.matchAll(/font-weight:\s*([^;}]+)/g)].map((m) => m[1].trim()).filter((v) => !/^(400|700|var\(--fw-(normal|bold)\))$/.test(v));
  assert.deepEqual(bad, []);
  assert.match(style, /h1,h2,h3,h4,h5,h6,b,strong,th,legend\{font-weight:var\(--fw-bold\)\}/, "標題、b、strong 固定 700，不用瀏覽器的 bolder");
});

test("字型只引用 --f-body／--f-display／--f-mono；表單控制項繼承字型", () => {
  const bad = [...style.matchAll(/font-family:\s*([^;}]+)/g)].map((m) => m[1].trim()).filter((v) => !/^(var\(--f-(body|display|mono)\)|inherit)$/.test(v));
  assert.deepEqual(bad, []);
  assert.match(style, /body\{[^}]*font:var\(--fw-normal\) var\(--fs-body\)\/var\(--lh-body\) var\(--f-body\)/);
  assert.match(style, /button,input,select,textarea\{font:inherit;font-family:inherit;/);
  assert.match(style, /h1,\.brand,\.modal-head h2\{font-family:var\(--f-display\)/, "襯線只用在品牌、頁標題、視窗標題");
  for (const m of style.matchAll(/line-height:\s*([^;}]+)/g)) assert.match(m[1].trim(), /^var\(--lh-(body|tight|doc)\)$/, "行高只用 token：" + m[1]);
});

test("文字色只用 token（列印白紙除外）；停用色和次要色分開", () => {
  const bad = R.filter((r) => !printRules.has(r.sel)).flatMap((r) => [...r.body.matchAll(/(?:^|;)\s*color:\s*([^;}]+)/g)].filter((m) => !/^(var\(--[a-z0-9-]+\)|inherit)$/.test(m[1].trim())).map((m) => `${r.sel}{color:${m[1]}}`));
  assert.deepEqual(bad, []);
  assert.ok(V.dis && V.dis !== V.mute, "需要獨立的停用色 --dis");
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const r = ratio(V.dis, V.bg);
  assert.ok(r >= 3 && r < ratio(V.mute, V.bg), `停用色對比 ${r.toFixed(2)} 應介於 3 與次要色之間`);
  assert.doesNotMatch(style, /:disabled\{[^}]*opacity/, "停用狀態用 --dis，不用半透明");
});

test("觸控裝置與窄螢幕的輸入框、選單 16px", () => {
  assert.match(style, /@media\(pointer:coarse\),\(max-width:767px\)\{body :is\(input:not\(\[type=checkbox\]\):not\(\[type=radio\]\):not\(\[type=range\]\),select,textarea\)\{font-size:var\(--fs-input\)\}\}/);
});

test("新版面元件不寫行內字型、字級、字重", () => {
  for (const [f, src] of tsx) {
    assert.doesNotMatch(src, /font(Size|Weight|Family)\s*[:=]/, `${f} 有行內字型設定`);
    assert.doesNotMatch(src, /font-(size|weight|family)\s*[=:]/, `${f} 有行內字型設定`);
  }
});

test("登入頁與分析台同一套字型、字級與文字色", async () => {
  const { loginPage } = await import("../lib/auth-handler.mjs");
  const login = await loginPage("/").text();
  const css = login.match(/<style>([\s\S]*?)<\/style>/)[1];
  const L = rootVars(css);
  for (const k of ["f-body", "f-display", "f-mono"]) assert.equal(L[k], V[k], `登入頁 --${k} 與分析台不同`);
  for (const k of ["fs-brand", "fs-title", "fs-heading", "fs-body", "fs-ui", "fs-caption", "fs-input"]) assert.equal(L[k], V[k], `登入頁 --${k} 與分析台不同`);
  assert.equal(L.ink.toLowerCase(), V.ink);
  assert.equal(L.muted.toLowerCase(), V.mute);
  assert.equal(L.accent.toLowerCase(), V.acc);
  assert.equal(L.ng.toLowerCase(), V.bad);
  assert.equal(L.warn.toLowerCase(), V.warn);
  assert.doesNotMatch(css, /@font-face/, "登入頁不再載入網路字型");
  assert.doesNotMatch(css, /font-weight:\s*(500|600|800|900)/);
});

test("3D 與截面圖的 canvas 文字用介面字型 token", () => {
  const src = fs.readFileSync(new URL("../src/render/view3d.mjs", import.meta.url), "utf8");
  for (const m of src.matchAll(/ctx\.font=([^;]+);/g)) {
    assert.doesNotMatch(m[1], /sans-serif"|IBM Plex|monospace"/, "canvas 字型寫死：" + m[1]);
    assert.match(m[1], /font(Body|Mono)\(\)/);
  }
});

test("逐頁掃描：載入頁、5 個彈出視窗、5 個分析步驟與其頁籤，畫面上每段文字的字級、字重、字型都在規則內", async () => {
  const { JSDOM } = await import("jsdom");
  const { renderNextHtml } = await import("../tools/build-next.mjs");
  const page = await renderNextHtml({ minify: false });
  const dom = new JSDOM(page, {
    runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true,
    // 雲端紀錄等 API 在測試裡回「未登入」，視窗仍會打開
    beforeParse(win) { win.fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => "" }); },
  });
  const w = dom.window, d = w.document;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, what, ms = 10000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(30); } };
  const tok = {};
  for (const m of page.matchAll(/--(fs-[a-z-]+|fw-[a-z]+|f-[a-z]+):([^;}]+)/g)) tok[m[1]] = m[2].trim();
  const res = (v) => { let s = v; for (let i = 0; i < 5 && /var\(--/.test(s); i++) s = s.replace(/var\(--([a-z0-9-]+)\)/g, (_, k) => tok[k] ?? "?" + k); return s; };
  // jsdom 不展開含 var() 的 font 簡寫、也不做繼承：往上找到有設定的祖先，找不到就是 body 的 14px／400／--f-body
  const ROOT = { fontSize: tok["fs-body"], fontWeight: tok["fw-normal"], fontFamily: tok["f-body"] };
  let memo = new Map();
  const own = (x) => { let c = memo.get(x); if (!c) { const cs = w.getComputedStyle(x); c = { fontSize: cs.fontSize, fontWeight: cs.fontWeight, fontFamily: cs.fontFamily }; memo.set(x, c); } return c; };
  const get = (e, prop) => { for (let x = e; x && x.nodeType === 1; x = x.parentElement) { const v = own(x)[prop]; if (v && v !== "inherit") return res(v); } return ROOT[prop]; };
  const sizes = new Set(Object.entries(tok).filter(([k]) => k.startsWith("fs-")).map(([, v]) => v));
  const fams = new Set([tok["f-body"], tok["f-display"], tok["f-mono"]]);
  const bad = [];
  let count = 0;
  const seen = new Set();
  const sweep = (where) => {
    memo = new Map();
    for (const el of d.querySelectorAll("body *")) {
      if (/^(SCRIPT|STYLE|OPTION)$/.test(el.tagName) || el.closest(".sr")) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      count++;
      // 同一條選擇器路徑（標籤＋class，往上 5 層）樣式相同，只算一次
      let sig = "";
      for (let x = el, i = 0; x && i < 6; x = x.parentElement, i++) sig += x.tagName + "." + (x.getAttribute("class") || "") + (x.getAttribute("aria-pressed") || "") + ">";
      if (seen.has(sig)) continue;
      seen.add(sig);
      const fs = get(el, "fontSize"), fw = get(el, "fontWeight"), ff = get(el, "fontFamily");
      if (!sizes.has(fs) || !/^(400|700|normal|bold)$/.test(fw) || !fams.has(ff)) bad.push(`${where}：<${el.tagName.toLowerCase()}> ${fs} ${fw} ${ff.slice(0, 16)}「${el.textContent.trim().slice(0, 16)}」`);
    }
  };
  try {
    const btn = (t) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t));
    await until(() => btn("載入範例資料"), "載入頁");
    sweep("載入頁");
    for (const m of ["設定", "記錄庫", "料號規格設定", "上傳至雲端", "登錄座標檔"]) {
      btn(m).click();
      const mo = await until(() => d.querySelector(".modal"), "視窗 " + m);
      sweep("視窗 " + m);
      [...mo.querySelectorAll(".modal-head button")].find((x) => /關閉/.test(x.textContent))?.click();
      await until(() => !d.querySelector(".modal"), "關閉視窗 " + m);
    }
    btn("載入範例資料").click();
    await until(() => btn("填入範例值"), "製程資料");
    btn("填入範例值").click();
    await until(() => btn("③") && !btn("③").disabled, "開始分析");
    btn("③").click();
    for (const s of ["1 總覽", "2 單項分析", "3 板與焊墊細節", "4 關聯分析", "比較與報告"]) {
      await until(() => btn(s) && !btn(s).disabled, s);
      btn(s).click();
      await sleep(300);
      sweep(s);
      for (const t of [...d.querySelectorAll(".tab")]) { t.click(); await sleep(150); sweep(s + "／" + t.textContent.trim()); }
    }
    assert.ok(count > 1000, "掃描到的文字太少：" + count);
    assert.deepEqual([...new Set(bad)].slice(0, 20), [], "不符文字規則的文字");
  } finally {
    w.close();
  }
});

// 彈出視窗的顯示比例（使用者 2026-12-22 要求：逐頁、逐個彈出視窗核對）。
// 標題列與關閉鈕固定、內容區自己捲動；高度避開手機工具列；手機改全螢幕；長表單的動作列貼底；欄位不被拉滿整個視窗。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const dir = new URL("../src/next/", import.meta.url);
const css = fs.readFileSync(new URL("index.html", dir), "utf8");
const tsx = fs.readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => [f, fs.readFileSync(new URL(f, dir), "utf8")]);
const rule = (sel) => {
  const m = css.match(new RegExp(`(?:^|[}\\n])${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`));
  assert.ok(m, `找不到 ${sel} 規則`);
  return m[1];
};

test("視窗本身不捲動，內容區捲動；標題列（含關閉）固定在上", () => {
  const modal = rule(".modal");
  assert.match(modal, /max-height:90dvh/, "高度用 dvh，手機瀏覽器工具列不會蓋住視窗底部");
  assert.match(modal, /overflow:hidden/);
  assert.match(modal, /flex-direction:column/);
  assert.match(rule(".modal-head"), /flex:none/);
  const body = rule(".modal-body");
  for (const p of ["flex:1 1 auto", "min-height:0", "overflow:auto", "overscroll-behavior:contain"]) assert.ok(body.includes(p), `.modal-body 需有 ${p}`);
});

test("每個彈出視窗都由 modal-head 與 modal-body 組成", () => {
  const files = tsx.filter(([, s]) => s.includes('className="modal-bg"'));
  assert.ok(files.length >= 4, "記錄庫、上傳、料號規格、鋼板、設定");
  for (const [f, s] of files) {
    const n = s.split('className="modal-bg"').length - 1;
    assert.equal(s.split('className="modal-head"').length - 1, n, `${f} 每個視窗都有標題列`);
    assert.equal((s.match(/className="modal-body"/g) || []).length, n, `${f} 每個視窗都有內容區`);
  }
});

test("開著視窗時背景頁面不捲動", () => {
  assert.match(css, /html:has\(\.modal-bg\)\{overflow:hidden\}/);
});

test("手機寬度（≤600px）視窗改為全螢幕，避開瀏海與底部安全區", () => {
  const m = css.match(/@media\(max-width:600px\)\{([\s\S]*?\})\}/);
  assert.ok(m, "需有 600px 的視窗規則");
  assert.match(m[1], /\.modal-bg\{padding:0/);
  assert.match(m[1], /\.modal,\.modal\.wide\{[^}]*max-width:none[^}]*height:100%[^}]*border-radius:0/);
  assert.match(m[1], /env\(safe-area-inset-bottom\)/);
});

test("長表單的主要動作列貼在視窗底部", () => {
  assert.match(rule(".modal-foot"), /position:sticky/);
  const need = [
    ["settings.tsx", "儲存設定"],
    ["records-manage.tsx", "上傳並驗證"],
    ["records-manage.tsx", "儲存並設為預設"],
    ["records.tsx", "刪除選取"],
  ];
  for (const [f, label] of need) {
    const s = tsx.find(([n]) => n === f)[1];
    const i = s.indexOf(label);
    assert.ok(i > 0, `${f} 找不到 ${label}`);
    const open = s.lastIndexOf("<div className=", i);
    assert.match(s.slice(open, i), /^<div className="charts modal-foot">/, `${label} 的動作列用 modal-foot`);
  }
});

test("視窗內欄位：欄數比欄位多時不拉滿；金鑰欄最小寬度較大；清單不另設內層捲軸", () => {
  assert.match(css, /\.modal \.form\{grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,180px\),1fr\)\)\}/);
  assert.match(css, /\.modal \.form\.keys\{grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,300px\),1fr\)\)\}/);
  const s = tsx.find(([n]) => n === "settings.tsx")[1];
  // 標題與金鑰欄之間允許一段說明（#280 的明文儲存提示），欄位本身仍要緊接在後
  assert.match(s, /各服務商 API 金鑰<\/h4>\s*(?:<p className="mute small">[^<]*<\/p>\s*)?<div className="form keys">/);
  assert.match(css, /\.modal \.recs\{max-height:none;overflow:visible\}/);
});

test("記錄庫的重新命名／新一批／修正表單出現時捲到看得見並聚焦", () => {
  const s = tsx.find(([n]) => n === "records.tsx")[1];
  assert.match(s, /<form className="ask rec-ask"[^>]*ref=\{box\}/);
  assert.match(s, /scrollIntoView\(\{ block: "nearest" \}\)/);
  assert.match(s, /focus\(\{ preventScroll: true \}\)/);
});

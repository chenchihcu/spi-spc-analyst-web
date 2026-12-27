// 稽核批次3 D4/D5/F09/F01：缺值不得看成規格內、連續著色圖例要有數值端點、
// 判定 null 不得亮綠燈、modal 要有焦點管理（開啟聚焦、Tab 陷阱、Esc 關閉、還原焦點）。
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { JSDOM } from "jsdom";
import { simView } from "../src/render/sim3d-view.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** 6 個焊墊、最後一個缺高度（無量測值） */
function fixture(color) {
  const rows = [];
  for (let i = 0; i < 6; i++) rows.push({ board: "B1", group: "C", comp: "C" + i, pad: "C" + i + ".1", x: i * 3, y: 0, volume: 100, height: i === 5 ? null : 80, area: 100, offx: 0, offy: 0 });
  const st = { rows, stencil: 80, step: false, aperture: null, group: "ALL", comp: null, heightUnit: "um", specs: {} };
  return simView(st, { boards: ["B1"], worst: { board: "B1" } }, null, color);
}

test("D4 缺值焊墊用專屬色（≠規格內 paste），圖例含「無量測值（n）」", () => {
  const v = fixture("judge");
  assert.equal(v.err, undefined);
  const i = v.vals.findIndex((x) => !x);
  assert.ok(i >= 0, "fixture 應有缺值焊墊");
  assert.notEqual(v.colors[i], v.palette.paste, "缺值不得與規格內同色");
  assert.equal(v.colors[i], v.palette.none, "缺值用 C.none");
  assert.ok(v.legend.some(([c, t]) => c === v.palette.none && t === "無量測值（1）"), "圖例：" + JSON.stringify(v.legend));
});

test("D5 連續著色與密度圖例含數值端點", () => {
  const vol = fixture("volume").legend.map(([, t]) => t).join("｜");
  assert.match(vol, /60%|0\.6/, "體積圖例要寫飽和端點（±0.6×規格半寬）：" + vol);
  assert.match(vol, /飽和/, vol);
  const dens = fixture("density").legend.map(([, t]) => t).join("｜");
  assert.match(dens, /密度 0/, dens);
  assert.match(dens, /密度 1/, dens);
  assert.match(dens, /3–12 mm/, "密度圖例要寫半徑範圍：" + dens);
});

/** 把 src/next 的 TSX 轉譯成可直接 import 的 mjs（相對 import 改絕對路徑） */
async function loadTsx(rel) {
  const src = readFileSync(join(root, rel), "utf8");
  const { outputText } = ts.transpileModule(src, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  const dir = join(root, ".build", "audit-batch3-d");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, rel.replace(/[/.]/g, "_") + ".mjs");
  const fixed = outputText.replace(/from\s+"(\.[^"]+)"/g, (_, p) => `from "${pathToFileURL(join(root, dirname(rel), p)).href}"`);
  writeFileSync(file, fixed);
  return import(pathToFileURL(file).href + "?t=" + Date.now());
}

test("F09 verdict=null／na：中性 tone（非 ok）＋「無法判定」", async () => {
  const { OverviewPage } = await loadTsx("src/next/overview-page.tsx");
  const React = (await import("react")).default;
  const { renderToString } = await import("react-dom/server");
  const view = (verdict) => ({
    result: { verdict, headline: "x", problemCount: 0, defectPpm: null, evidenceCount: 0, problems: [] },
    overview: { conclusion: [], worstGroup: null, boards: 1, pads: 6, metrics: [], groups: [], heat: [], pareto: [] },
  });
  const noop = () => {};
  for (const verdict of [null, { level: "na", label: "—" }]) {
    const html = renderToString(React.createElement(OverviewPage, { view: view(verdict), onGroup: noop, onMetric: noop, onRelate: noop, onEvidence: noop, onMode: noop }));
    assert.match(html, /無法判定/, "verdict=" + JSON.stringify(verdict) + " 應顯示無法判定：" + html.slice(0, 400));
    assert.doesNotMatch(html, /class="tile ok"/, "不得亮綠燈（tile ok）");
  }
  const ok = renderToString(React.createElement(OverviewPage, { view: view({ level: "ok", label: "正常" }), onGroup: noop, onMetric: noop, onRelate: noop, onEvidence: noop, onMode: noop }));
  assert.match(ok, /class="tile ok"/, "正常判定仍是 ok");
  assert.match(ok, /正常/);
});

test("F01 七處 aria-modal 全走共用 useModalFocus／ModalFocus", () => {
  const files = ["column-map.tsx", "error-boundary.tsx", "records-manage.tsx", "records.tsx", "settings.tsx", "stencil.tsx"];
  let sites = 0;
  for (const f of files) {
    const src = readFileSync(join(root, "src/next", f), "utf8");
    assert.match(src, /from "\.\/modal-focus\.ts"/, f + " 須用共用 modal 焦點管理");
    sites += (src.match(/useModalFocus\(props\.onClose|<ModalFocus/g) || []).length;
  }
  assert.equal(sites, 7, "7 處 modal 都要套共用焦點管理");
  assert.ok(existsSync(join(root, "src/next/modal-focus.ts")), "共用 hook src/next/modal-focus.ts 存在");
});

test("F01 ModalFocus：開啟聚焦首元素、Tab 陷阱、Esc 關閉、關閉還原焦點", async () => {
  const { ModalFocus } = await loadTsx("src/next/modal-focus.ts");
  const dom = new JSDOM("<!doctype html><body><button id=open>開</button><div id=app></div></body>", { url: "https://preview.test/", pretendToBeVisual: true });
  const w = dom.window;
  for (const k of ["window", "document", "HTMLElement", "Node", "KeyboardEvent", "MouseEvent", "Event"]) globalThis[k] = w[k] ?? globalThis[k];
  globalThis.window = w; globalThis.document = w.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const React = (await import("react")).default;
  const { createRoot } = await import("react-dom/client");
  const openBtn = w.document.getElementById("open");
  openBtn.focus();
  assert.equal(w.document.activeElement, openBtn);
  let closed = 0;
  const rootEl = createRoot(w.document.getElementById("app"));
  const tree = (show) => show
    ? React.createElement(ModalFocus, { labelledBy: "h-m", onClose: () => { closed++; } },
        React.createElement("div", { className: "modal" },
          React.createElement("h2", { id: "h-m" }, "標題"),
          React.createElement("button", { id: "a" }, "甲"),
          React.createElement("button", { id: "b" }, "乙")))
    : null;
  try {
    await React.act(async () => rootEl.render(tree(true)));
    assert.ok(w.document.querySelector("[aria-modal=true]"), "modal 已渲染");
    assert.equal(w.document.activeElement.id, "a", "開啟聚焦首個可聚焦元素");
    w.document.getElementById("b").focus();
    w.document.activeElement.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    assert.equal(w.document.activeElement.id, "a", "Tab 陷阱繞回");
    w.document.activeElement.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
    assert.equal(w.document.activeElement.id, "b", "Shift+Tab 陷阱繞回");
    w.document.activeElement.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    assert.equal(closed, 1, "Esc 觸發 onClose");
    await React.act(async () => rootEl.render(tree(false)));
    assert.equal(w.document.activeElement, openBtn, "關閉還原焦點到開啟者");
  } finally {
    await React.act(async () => rootEl.unmount());
    w.close();
  }
});

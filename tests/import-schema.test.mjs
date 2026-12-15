// P1-1：匯入欄位定義單一正本（lib/import-schema.mjs）。同一批樣本檔，前端（頁面）與後端（controlled-import）判定一致。
import __load from "./_load.js";
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { parseCsv, validatePlacement, validateMeasurement } from "../lib/controlled-import.mjs";

const require = createRequire(import.meta.url);
const { loadCore, withIdb } = require("./_load.js");
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const core = loadCore();
const plain = (v) => JSON.parse(JSON.stringify(v));

let dom, H;
before(async () => {
  const html = fs.readFileSync(__load.HTML, "utf8").replace(/<script\b[^>]*\bsrc=[^>]*><\/script>/g, "");
  dom = new JSDOM(html, {
    runScripts: "dangerously",
    url: "https://spi.test/",
    beforeParse(w) {
      withIdb(w);
      w.SPI_MODULES = {};
      w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
      w.HTMLCanvasElement.prototype.getContext = () => null;
      w.ResizeObserver = class { observe() {} disconnect() {} };
      w.scrollTo = () => {};
    },
  });
  H = dom.window.SPI_MODULES;
});
after(() => dom?.window.close());

const PLACE_CSV = "RefDes,X,Y,Layer\nU1,1,2,TOP\nU2,30,40,TOP\n";
const serverPlace = validatePlacement(parseCsv(PLACE_CSV), { side: "TOP", unit: "mm" });

/* 前端：與匯入頁同一條路徑（寬表先轉列 → autoMap → buildRows） */
function front(csv) {
  try {
    let tab = core.csvTable(csv);
    if (core.isWide(tab.head)) tab = H.unpivotWide(tab, { side: "TOP", stencil: 120, place: { items: serverPlace.items } }).tab;
    const map = core.autoMap(tab.head);
    const { rows } = core.buildRows(tab, map, core.guessOpts(tab.head, map));
    return {
      ok: true,
      boards: new Set(rows.map((r) => r.board)).size,
      pads: new Set(rows.map((r) => r.pad)).size,
      points: rows.length,
      refs: new Set(rows.map((r) => r.comp)).size,
    };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
function server(csv) {
  const r = validateMeasurement(parseCsv(csv), "TOP", serverPlace);
  return r.error ? { ok: false, error: r.error } : { ok: true, boards: r.boards, pads: r.pads, points: r.points, refs: r.measuredRefs };
}

test("前端 FIELDS、NUMF 與 lib/import-schema.mjs 完全相同", async () => {
  const schema = await import("../lib/import-schema.mjs");
  assert.deepEqual(plain(core.FIELDS), schema.FIELDS);
  assert.deepEqual(plain(core.NUMF), schema.NUMF);
});

const MEASURE_SAMPLES = {
  "一般欄名": "Board,RefDes,Pad,Volume\nB1,U1,1,100\nB1,U1,2,99\nB2,U1,1,98\n",
  "拼板＋子板": "PanelId,FigureId,RefDes,PinNo,Volume\nP1,F1,U1,1,90\nP1,F2,U1,1,91\n",
  "板號＋子板": "Board,Figure,Component ID,PAD ID,Height\nB1,1,U1,1,90\nB1,2,U1,1,91\n",
  "中文欄名": "板號,元件位號,焊墊,體積\nB1,U1,1,100\nB2,U2,1,101\n",
  "元件欄叫「元件」": "板號,元件,焊墊,體積\nB1,U1,1,100\n",
  "板序與 PCBNo 欄名": "板序,RefDes,Pad,Volume\nB1,U1,1,100\n",
  "PCBNo 欄名": "PCB_No,RefDes,Pad,Volume\nB1,U1,1,100\n",
  "欄名帶斜線與百分號": "Board,Ref/Des,Pad,%Volume\nB1,U1,1,100\n",
  "腳位與焊墊欄並存": "Board,RefDes,Pad,Pin,Volume\nB1,U1,A,1,100\nB1,U1,A,2,101\n",
  "兩個位號候選欄（依欄位順序）": "Board,Location,RefDes,Pad,Volume\nB1,L9,U1,1,100\n",
  "量測值全空的列不計": "Board,RefDes,Pad,Volume\nB1,U1,1,100\nB2,U1,2,\n",
  "只有偏移量": "Board,RefDes,Pad,Offset X,Offset Y\nB1,U1,1,3,4\n",
  "Altium 層名": "Board,RefDes,Pad,Volume,Layer\nB1,U1,1,100,TopLayer\n",
  "寬表（立榮）": "Component ID,PAD ID,Height(%)1,Volume(%)1,Area(%)1,Height(%)2,Volume(%)2,Area(%)2\nU1_1,1,101,99,98,102,97,96\n",
  "寬表用 RefDes／PinNo": "RefDes,PinNo,Height(%)1,Volume(%)1,Height(%)2,Volume(%)2\nU1,1,101,99,102,97\n",
  "寬表中文欄名": "元件位號,焊墊,高度1,體積1,高度2,體積2\nU1,1,101,99,102,97\n",
  "寬表同位號兩個子板": "Component ID,PAD ID,Height(%)1,Volume(%)1,Height(%)2,Volume(%)2\nU1_1,1,101,99,102,97\nU1_2,1,100,98,101,96\n",
};
for (const [name, csv] of Object.entries(MEASURE_SAMPLES)) {
  test(`量測樣本前後端一致：${name}`, () => {
    const f = front(csv), s = server(csv);
    assert.equal(s.error, undefined, "伺服器應接受");
    assert.deepEqual(f, s);
  });
}

test("橫排格式認得 FIELDS 的每個位號與焊墊別名", () => {
  const al = Object.fromEntries(core.FIELDS.map(([k, , a]) => [k, a.map(core.normH)]));
  assert.deepEqual(plain(al.comp.filter((a) => !core.WIDE_KEY_COLS.comp.includes(a))), []);
  assert.deepEqual(plain([...al.pad, ...al.pin].filter((a) => !core.WIDE_KEY_COLS.pad.includes(a))), []);
});

test("FIELDS 的每個位號／焊墊／板號／子板／量測值別名，前後端都認得", () => {
  const al = Object.fromEntries(core.FIELDS.map(([k, , a]) => [k, a]));
  const base = { board: "Board", comp: "RefDes", pad: "Pad", volume: "Volume" };
  const cell = { board: "B1", comp: "U1", pad: "1", volume: "100" };
  const failures = [];
  const check = (role, alias, extra) => {
    const head = { ...base, ...(extra || {}) }, row = { ...cell, figure: "F1" };
    head[role] = alias;
    const keys = Object.keys(head);
    const csv = `${keys.map((k) => head[k]).join(",")}\n${keys.map((k) => row[k] ?? "1").join(",")}\n`;
    const f = front(csv), s = server(csv);
    if (!f.ok || !s.ok || JSON.stringify(f) !== JSON.stringify(s)) failures.push(`${role}:${alias} front=${JSON.stringify(f)} server=${JSON.stringify(s)}`);
  };
  for (const role of ["board", "comp"]) for (const a of al[role]) check(role, a);
  for (const a of [...al.pad, ...al.pin]) check("pad", a);
  for (const a of al.panel) check("board", a);
  for (const a of al.figure) check("figure", a, { figure: a });
  for (const k of ["volume", "height", "area", "offx", "offy"]) for (const a of al[k]) check("volume", a);
  assert.deepEqual(failures, []);
});

const PLACE_SAMPLES = {
  "一般欄名": ["RefDes,X,Y,Layer\nU1,1,2,TOP\n", "TOP", "mm"],
  "中文欄名": ["位號,座標X,座標Y,面別\nU1,1,2,頂層\n", "TOP", "mm"],
  "Altium 層名": ["Designator,CenterX(mm),CenterY(mm),Layer\nU1,1,2,TopLayer\nU2,3,4,BottomLayer\n", "BOTH", "mm"],
  "BTM 與 T/B 欄": ["Ref,Mid X,Mid Y,T/B\nU1,1,2,TOP\nU2,3,4,BTM\n", "BOTH", "mm"],
  "mil 單位欄名": ["RefDes,CenterX(mil),CenterY(mil)\nU1,100,200\n", "TOP", "mil"],
  "兩個位號候選欄（依別名優先序）": ["Component,RefDes,X,Y\nC0402,U1,1,2\n", "TOP", "mm"],
  "兩個 X 候選欄": ["RefDes,CenterX,X,Y\nU1,9,1,2\n", "TOP", "mm"],
};
for (const [name, [csv, side, unit]] of Object.entries(PLACE_SAMPLES)) {
  test(`座標樣本前後端一致：${name}`, () => {
    const s = validatePlacement(parseCsv(csv), { side, unit });
    assert.equal(s.error, undefined, "伺服器應接受");
    const f = H.parsePlacement(core.csvTable(csv), unit, side);
    assert.deepEqual(plain(f.items.map(({ ref, side, x, y }) => ({ ref, side, x, y }))), s.items);
  });
}

/* 刻意保留的差異：受控匯入比頁面預覽嚴格（伺服器拒絕、預覽仍可顯示）。新增差異必須列在這裡 */
test("伺服器比預覽嚴格的項目維持拒絕", () => {
  const code = (csv) => validateMeasurement(parseCsv(csv), "TOP", serverPlace).code;
  assert.equal(code("RefDes,Pad,Volume\nU1,1,100\n"), "format", "受控匯入要求板序欄位（預覽會推定板序）");
  assert.equal(code("Board,RefDes,Pad,Volume\n,U1,1,100\n"), "incomplete_measurement", "板號空白（預覽補 B01）");
  assert.equal(code("Board,RefDes,Pad,Volume\nB1,U1,1,100\nB1,U1,1,101\n"), "duplicate_point", "重複量測點（預覽保留最後一筆）");
  assert.equal(code("Board,RefDes,Pad,Volume,Side\nB1,U1,1,100,BOT\n"), "side", "面別與上傳選擇不符（預覽不檢查）");
});

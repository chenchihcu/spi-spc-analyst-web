// 手動欄位對應：指定欄位後讀到的量測列，要和「把欄名改成標準名稱再自動辨識」逐列相同；沒有指定時與以前完全相同。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";
import { profileMap, readProfiles, saveProfile } from "../src/app/column-profiles.mts";

const E = await loadEngine();
const enc = (s) => new TextEncoder().encode(s);
const STD = ["Board", "Component", "PAD ID", "Volume(%)", "Height(um)", "Area(%)"], ODD = ["序", "零件", "點", "錫量", "厚", "覆"];
const csv = (head, mm = false) => { const L = [head.join(",")]; for (let b = 1; b <= 5; b++) for (const c of ["R1", "U2"]) for (let p = 1; p <= 4; p++) { const h = 110 + ((b * 3 + p) % 9); L.push([`B${b}`, c, `${c}-${p}`, (95 + ((b * 7 + p) % 11)).toFixed(1), mm ? (h / 1000).toFixed(4) : h, 98 + (p % 4)].join(",")); } return enc(L.join("\n") + "\n"); };
const pick = (r) => r.rows.map((x) => [x.board, x.comp, x.pad, x.group, x.volume, x.height, x.area]);
const MAP = { board: 0, comp: 1, pad: 2, volume: 3, height: 4, area: 5 };

test("指定欄位後，量測列與標準欄名的檔案逐列相同；高度單位 µm、mm 都對", async () => {
  const want = pick(await E.runFromFile("a.csv", csv(STD), { stencil: 120 }));
  assert.equal(want.length, 40);
  const um = await E.runFromFile("a.csv", csv(ODD), { stencil: 120, columns: { map: MAP, opts: { heightUnit: "um" } } });
  assert.deepEqual(pick(um), want);
  const mm = await E.runFromFile("a.csv", csv(ODD, true), { stencil: 120, columns: { map: MAP, opts: { heightUnit: "mm" } } });
  assert.deepEqual(pick(mm), want);
  assert.match(um.readNotes[0], /對應：手動指定欄位——.*體積 %用「錫量」/);
});

test("體積與面積對調指定：數值真的跟著換欄", async () => {
  const r = await E.runFromFile("a.csv", csv(STD), { stencil: 120, columns: { map: { ...MAP, volume: 5, area: 3 }, opts: { heightUnit: "um" } } }), s = await E.runFromFile("a.csv", csv(STD), { stencil: 120 });
  assert.deepEqual(r.rows.map((x) => [x.volume, x.area]), s.rows.map((x) => [x.area, x.volume]));
});

test("沒有指定時與以前相同；指定成和自動辨識一樣時數值也相同", async () => {
  const a = await E.runFromFile("a.csv", csv(STD), { stencil: 120 }), b = await E.runFromFile("a.csv", csv(STD), { stencil: 120, columns: null }), info = await E.columnsOf("a.csv", csv(STD));
  assert.deepEqual(b.rows, a.rows);
  assert.deepEqual(b.readNotes, a.readNotes);
  const c = await E.runFromFile("a.csv", csv(STD), { stencil: 120, columns: { map: info.map, opts: info.opts } });
  assert.deepEqual(c.rows, a.rows);
  assert.match(c.readNotes[0], /與系統自動辨識相同/);
});

test("讀不到量測欄時要求指定欄位；高度沒選單位時要求選單位；橫排格式不理會指定", async () => {
  await assert.rejects(E.runFromFile("t.csv", enc("甲,乙\nx,y\nz,w\n"), { stencil: 120 }), (e) => e.code === "columns");
  await assert.rejects(E.runFromFile("a.csv", csv(ODD), { stencil: 120, columns: { map: MAP, opts: {} } }), (e) => e.code === "height_unit");
  const wide = enc("Component ID,PAD ID,Height(%)1,Volume(%)1,Area(%)1,Height(%)2,Volume(%)2,Area(%)2\nR1,1,101,99,98,100,97,99\nR1,2,99,98,97,102,96,98\n");
  assert.equal((await E.columnsOf("w.csv", wide)).wide, true);
  const w1 = await E.runFromFile("w.csv", wide, { stencil: 120, side: "TOP" }), w2 = await E.runFromFile("w.csv", wide, { stencil: 120, side: "TOP", columns: { map: { volume: 0 }, opts: {} } });
  assert.deepEqual(w2.rows, w1.rows);
});

test("已存的對應：舊版存的格式可以直接用；欄位不齊或內容損壞時不會誤用", () => {
  const m = new Map([["spi-profiles", JSON.stringify([{ name: "3 號機", cols: { volume: "錫量", comp: "零件" }, opts: { offUnit: "pct", heightUnit: "um", volBasis: "aperture" } }, { bad: 1 }])]]);
  const store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  const [p, ...rest] = readProfiles(store);
  assert.equal(rest.length, 0);
  assert.deepEqual(profileMap(p, ODD), { volume: 3, comp: 1 });
  assert.equal(profileMap(p, STD), null);
  assert.equal(saveProfile(store, { name: "3 號機", cols: { area: "覆" }, opts: {} }).length, 1, "同名取代");
  m.set("spi-profiles", "{壞掉");
  assert.deepEqual(readProfiles(store), []);
});

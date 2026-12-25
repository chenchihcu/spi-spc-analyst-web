// 加工廠橫排格式（立榮）：轉成一列一筆、面別推定、受控座標只提供元件中心與封裝、錯位列取回焊墊編號、高度 % 換算。
import test from "node:test";
import assert from "node:assert/strict";
import * as core from "../src/core/core.mjs";
import { decodeBytes, detectSide, parsePlacement, unpivotWide } from "../src/domain/measure-file.mjs";
import { parseCsv, validatePlacement } from "../lib/controlled-import.mjs";
import { loadEngine } from "./_engine-bundle.mjs";

const E = await loadEngine();
// 3 片板 × 5 列：C1、R2 各 2 個焊墊；G9 一列是「焊墊編號錯放在第 1 片板高度欄」的已知錯位
const head = ["Component ID"];
for (let b = 1; b <= 3; b++) head.push(`Height(%)${b}`, `Volume(%)${b}`, `Area(%)${b}`, ...(b === 1 ? ["PAD ID"] : []), `Result${b}`);
const row = (comp, pad, base) => [comp, ...[1, 2, 3].flatMap((b) => [base + b, base + 2 * b, 100 - b, ...(b === 1 ? [pad] : []), "PASS"])];
const WIDE = [head, row("C1_1", 1, 100), row("C1_1", 2, 102), row("R2_1", 1, 95), row("R2_1", 2, 97),
  ["G9_1", "1", "", "", "", "", 104, 106, 99, "PASS", 105, 107, 98, "FAIL"]].map((r) => r.join(",")).join("\n");
const PLACE = "PartType,RefDes,PartDecal,Pins,Layer,Orient.,X,Y\nC0402,C1,C0402,2,L1-TOP,0,1000,2000\nR0603,R2,R0603,2,L1-TOP,90,3000,500\nC0402,C5,C0402,2,L6-BOTTOM,0,100,100\n";
const place = (csv = PLACE) => parsePlacement(core.csvTable(csv), "mil", "BOTH");
const wide = (csv, o) => unpivotWide(core.csvTable(csv), { stencil: 120, place: place(), ...o });
const load = (name, opt) => E.runFromFile(name, new TextEncoder().encode(WIDE), { stencil: 120, place: place(), ...opt });

test("明確選面後轉成一列一筆，受控座標提供元件中心與封裝群組，錯位列取回焊墊編號", async () => {
  const { info } = wide(WIDE, { side: "TOP" });
  assert.deepEqual([info.boards, info.pads, info.comps, info.side, info.shifted], [3, 5, 3, "TOP", 1]);
  assert.deepEqual([info.place.matched, info.place.missing], [2, ["G9"]]);
  const run = await load("DEMO-01_TOP_spi.csv"), rows = run.rows;
  assert.equal(rows.length, 14, "G9 第 1 片板未量測，共 5×3−1 筆");
  assert.deepEqual([...new Set(rows.map((r) => r.board))], ["B01", "B02", "B03"]);
  const c1 = rows.find((r) => r.pad === "C1-1" && r.board === "B02");
  assert.equal(c1.group, "C0402", "群組＝座標檔封裝");
  assert.ok(c1.x == null && c1.y == null, "元件中心不可寫入焊墊 X／Y");
  const center = validatePlacement(parseCsv(PLACE), { side: "BOTH", unit: "mil" }).items.find((x) => x.ref === "C1");
  assert.ok(Math.abs(center.x - 25.4) < 1e-6 && Math.abs(center.y - 50.8) < 1e-6, "受控元件中心仍須正確換算 mil → mm");
  assert.equal(c1.height, 122.4, "高度 102% × 鋼板 120 µm");
  assert.equal(c1.volume, 104);
  assert.ok(rows.filter((r) => r.comp === "R2").every((r) => r.x == null && r.y == null), "旋轉角度不能用來推算焊墊座標");
  const g9 = rows.filter((r) => r.comp === "G9");
  assert.deepEqual(g9.map((r) => r.board), ["B02", "B03"]);
  assert.equal(g9[0].pad, "G9-1");
  assert.equal(g9[0].group, "G", "座標檔沒有的位號依字首分群");
  assert.ok(!rows.some((r) => r.mNG != null || r.result != null), "機台判定欄（Result）讀入後忽略：好壞只依使用者定義的料號規格");
});

test("座標檔面別不符時列出屬於另一面的位號；改選面別就沒有", () => {
  assert.deepEqual(wide(WIDE, { side: "BOT" }).info.place.other, ["C1", "R2"]);
  assert.deepEqual(wide(WIDE, { side: "TOP" }).info.place.other, []);
});

test("面別未選且檔名無 TOP／BOT 時，依座標檔推定面別；檔名有標時依檔名", () => {
  const { info } = wide(WIDE, {});
  assert.deepEqual([info.side, info.sideSrc, info.sideHits], ["TOP", "place", { n: 2, total: 3 }]);
  assert.equal(detectSide("spi-data.csv"), "");
  assert.equal(detectSide("DEMO_BOT.csv"), "BOT");
  assert.equal(detectSide("DEMO-01_TOP_spi.csv"), "TOP");
});

test("整列都沒有量測值的位號不參與面別推定", () => {
  const more = PLACE + "C0402,Q1,C0402,2,L6-BOTTOM,0,200,100\nC0402,Q2,C0402,2,L6-BOTTOM,0,300,100\nC0402,Q3,C0402,2,L6-BOTTOM,0,400,100\n";
  const blank = (ref) => [ref, "", "", "", "1", "", "", "", "", "", "", "", "", ""].join(",");
  const { info } = wide([WIDE, blank("Q1_1"), blank("Q2_1"), blank("Q3_1")].join("\n"), { place: place(more) });
  assert.equal(info.side, "TOP", "3 個未量測的 BOT 位號不能蓋過 2 個有量測的 TOP 位號");
});

test("一般格式的檔案不會被當成立榮橫排；硬轉時清楚說明", () => {
  const long = "Board,Pad,Volume\nB1,P1,100\nB1,P2,98\n";
  assert.equal(core.isWide(core.csvTable(long).head), false);
  assert.equal(core.isWide(core.csvTable(WIDE).head), true);
  assert.throws(() => wide(long, {}), /不是立榮格式/);
});

test("座標檔為 Big5 編碼（台灣廠商常見）也能讀", () => {
  // 標題「位號,X,Y,封裝」以 Big5 編碼
  const bytes = Buffer.concat([Buffer.from("a6ecb8b9", "hex"), Buffer.from(",X,Y,"), Buffer.from("abcab8cb", "hex"), Buffer.from("\nC1,10.5,20,C0402\nR2,30,5,R0603\n")]);
  const res = parsePlacement(core.csvTable(decodeBytes(new Uint8Array(bytes))), "mm", "TOP");
  assert.deepEqual(res.items.map((x) => [x.ref, x.x, x.y]), [["C1", 10.5, 20], ["R2", 30, 5]]);
});

test("高度 % 匯入後改鋼板厚度：µm 高度依比例換算、高度 % 不變", async () => {
  const run = await load("DEMO-02_TOP_spi.csv");
  const h = (r) => r.rows.find((x) => x.pad === "C1-1" && x.board === "B02").height;
  assert.equal(h(run), 122.4, "匯入時以 120 µm 換算");
  assert.equal(run.hPctThk, 120, "回合記下換算用的厚度");
  const r88 = E.withStencil(run, 88);
  assert.ok(Math.abs(h(r88) - 89.76) < 1e-9, `102% × 88 µm = 89.76，實得 ${h(r88)}`);
  assert.equal(r88.hPctThk, 88);
  assert.ok(Math.abs(h(E.withStencil(r88, 120)) - 122.4) < 1e-9, "改回 120 µm 換回原值");
});

test("通用格式的回合沒有換算厚度紀錄，改厚度不動量測高度", async () => {
  const csv = ["Board,Pad,Component,Volume,Height(um),Area", ...[1, 2, 3, 4, 5].flatMap((b) => ["C1-1", "C1-2", "R2-1"].map((p, i) => `B${b},${p},${p.split("-")[0]},${100 + i},${120 + b},${98 + i}`))].join("\n");
  const run = await E.runFromFile("DEMO-04_TOP_spi.csv", new TextEncoder().encode(csv), { stencil: 120 });
  assert.equal(run.rows.length, 15);
  assert.equal(run.hPctThk, undefined);
  assert.deepEqual(E.withStencil(run, 88).rows.map((r) => r.height), run.rows.map((r) => r.height));
});

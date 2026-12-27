// 健康檢查（2026-12-27）待修第 5、7、8、9、12 項：散佈圖紅點比例、滑動視窗的說明、舊頁面名稱、四象限圖點名與圖例、匯出清單名稱。
// 資料都是合成檔，走實際匯入路徑；畫面類檢查開真正的首頁。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { btn, openWith, until } from "./_open-csv.mjs";
import { loadEngine } from "./_engine-bundle.mjs";
import * as core from "../src/core/core.mjs";

const E = await loadEngine();
const ALL = { group: "ALL", comp: null, from: 1, to: 0 };
const load = (csv) => E.runFromFile("m_TOP.csv", new TextEncoder().encode(csv), { stencil: 120, side: "TOP" });
const HEAD = "板號,元件位號,焊墊,元件群組,高度 µm,面積,體積";

/* 20 片板、2 個群組各 5 個元件、每個元件 pads 個焊墊；兩群組平均差很多但各自穩定；元件 1 的焊墊全部超規 */
function csv(pads) {
  const L = [HEAD];
  for (let b = 1; b <= 20; b++) for (let g = 0; g < 2; g++) for (let c = 1; c <= 5; c++) for (let p = 1; p <= pads; p++) {
    const v = c === 1 && g === 0 ? 190 : (g ? 120 : 80) + ((b * 7 + c * 3 + p) % 5);
    L.push([`B${String(b).padStart(2, "0")}`, `${g ? "R" : "C"}${c}`, `${g ? "R" : "C"}${c}-${p}`, g ? "GR" : "GC", 120, 100 + (p % 3), v].join(","));
  }
  return L.join("\n");
}

test("散佈圖：正常與不良同比例抽樣，圖上不良率等於實際不良率", async () => {
  const run = await load(csv(40));   // 8000 筆，不良 800（10%）
  const sc = E.computeIssueExt(run, ALL, { metric: "volume", matrixBy: "comp", boxBy: "group", factor: "pressure" }).scatter;
  assert.equal(sc.n, 8000);
  const share = sc.bad.length / (sc.ok.length + sc.bad.length);
  assert.ok(Math.abs(share - 0.1) < 0.005, `圖上不良率 ${share}`);
  assert.equal(sc.badIds.length, sc.bad.length); assert.equal(sc.okIds.length, sc.ok.length);
  assert.ok(sc.badIds.every(([, p]) => p.startsWith("C1-")), "不良點對到不良的焊墊");
  assert.match(sc.disclosure, /共 8,000 筆，不良 800 筆（10\.0%）；圖上抽樣畫出 1,\d{3} 筆，不良 \d+ 筆（10\.0%）/);
  const rel = E.computeDeepExt(run, ALL, { metric: "volume", bins: 10, alignBoard: null, rel: "specScatter" }).rel;
  assert.ok(Math.abs(rel.bad.length / (rel.ok.length + rel.bad.length) - 0.1) < 0.005);
  assert.match(rel.msg, /不良 800 筆（10\.0%）/);
});

test("單項分析：滑動視窗寫明逐群組；四象限圖選群組時點名是位號，圖例寫出顏色條件", async () => {
  const dom = await openWith(csv(2)), w = dom.window, d = w.document;
  try {
    btn(d, "2 單項分析").click();
    const roll = await until(() => d.querySelector("[data-testid=roll-group]"), "滑動視窗說明");
    assert.match(roll.textContent, /^逐群組計算，每個視窗取最差的群組：GC$/);
    assert.match(d.querySelector("[data-testid=roll]").textContent, /視窗內最差群組，用該群組的整體標準差計算/);
    const sel = await until(() => [...d.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === "GR")), "群組選單");
    Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(sel, "GR");
    sel.dispatchEvent(new w.Event("change", { bubbles: true }));
    const chart = await until(() => { const e = d.querySelector("[data-testid=cacp-chart]"); return e && e.dataset.points === "5" && e; }, "四象限圖依元件");
    const names = [...chart.querySelectorAll("text")].map((t) => t.textContent);
    for (const n of ["R1", "R2", "R5"]) assert.ok(names.includes(n), "點名 " + n);
    assert.doesNotMatch(chart.outerHTML, /\[(?:"|&quot;)/, "不得出現內部鍵");
    assert.ok(chart.querySelector("path.ref"), "畫出 Ppk 1.33 曲線");
    assert.match(d.querySelector("[data-testid=cacp]").textContent, /綠＝Ppk 1\.33 以上.*可以落在 Ca ±25% 線外/);
  } finally { w.close(); }
});

test("問題卡與改善建議不得指向已經沒有的頁面", () => {
  const dir = new URL("../src/", import.meta.url), bad = [];
  for (const f of readdirSync(dir, { recursive: true })) {
    if (!/\.(mjs|mts|tsx?)$/.test(f)) continue;
    readFileSync(new URL(f, dir), "utf8").split("\n").forEach((l, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(l)) return;
      if (/「設計」頁|進階分析頁|「管制圖 → /.test(l)) bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, []);
  // 現在寫的位置真的存在
  const ui = ["App.tsx", "load-page.tsx", "deep.tsx", "control-chart.tsx"].map((f) => readFileSync(new URL("next/" + f, dir), "utf8")).join("\n") + readFileSync(new URL("app/item.mts", dir), "utf8");
  for (const t of ["載入資料", "鋼板設定", "4 關聯分析", "空間群聚（LISA）", "2 單項分析", "板序自相關與偏自相關", "P′（每板不良率）", "3 板與焊墊細節"]) assert.ok(ui.includes(t), t);
});

test("匯出清單名稱與內容相符：名稱不說管制圖，內容是超規或偏離群組中位數 3σ 的焊墊", async () => {
  const src = readFileSync(new URL("../src/next/exports.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(src, /管制圖異常焊墊|3σ 管制界限/); assert.match(src, /超規與離群焊墊清單/);
  const rows = core.buildStatsData({ rows: (await load(csv(2))).rows, specs: { volume: { lsl: 70, usl: 130, tgt: 100 } }, group: "ALL", comp: null });
  const vol = rows.filter((r) => r.metric === "volume");
  assert.equal(vol.length, 40, "20 片板 × C1 的 2 個焊墊");
  assert.ok(vol.every((r) => r.refdes === "C1" && /超出規格/.test(r.rule) && !/OOC/.test(r.rule)));
});

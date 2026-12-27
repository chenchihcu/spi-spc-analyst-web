// 健康檢查（2026-12-27）的 3 個次要問題：常態機率圖超出框外、沒有開孔尺寸時的空欄、位置差異的說法。
import test from "node:test";
import assert from "node:assert/strict";
import { btn, openWith, until } from "./_open-csv.mjs";
import { factorResult } from "../src/app/relations.mts";
import { calcBoardProfileXY } from "../lib/spi-stats-ext.mjs";
import * as core from "../src/core/core.mjs";

const HEAD = "板號,元件位號,焊墊,元件群組,高度 µm,面積,體積";
/* 40 片板 × 2 個群組 × 240 個焊墊＝19200 筆：最外側的理論分位數約 ±4.05，超過原本的框（±3.96）；沒有開孔尺寸，GB 的轉移效率偏低 */
const csv = () => {
  const L = [HEAD];
  for (let b = 1; b <= 40; b++) for (const g of ["GA", "GB"]) for (let p = 1; p <= 240; p++)
    L.push([`B${String(b).padStart(2, "0")}`, `${g}1`, `${g}1-${p}`, g, 120, 100, (g === "GB" ? 80 : 100) + ((b * 7 + p * 13) % 11) - 5].join(","));
  return L.join("\n");
};
const txt = (e) => e.textContent.replace(/\s+/g, " ").trim();

test("常態機率圖的點全在框內；沒有開孔尺寸時不列空欄、原因只說一次", async () => {
  const dom = await openWith(csv());
  try {
    const d = dom.window.document;
    btn(d, "2 單項分析").click();
    const svg = await until(() => d.querySelector("[data-testid=qq-chart]"), "常態機率圖");
    const grid = [...svg.querySelectorAll("line.grid")].filter((l) => l.getAttribute("y1") === l.getAttribute("y2"));
    const l = Math.min(...grid.map((g) => Number(g.getAttribute("x1")))), r = Math.max(...grid.map((g) => Number(g.getAttribute("x2"))));
    const xs = [...svg.querySelectorAll("circle")].map((c) => Number(c.getAttribute("cx")));
    assert.ok(xs.length > 400 && r > l, `${xs.length} 點，框 ${l}–${r}`);
    assert.ok(Math.min(...xs) >= l && Math.max(...xs) <= r, `點 ${Math.min(...xs)}–${Math.max(...xs)}，框 ${l}–${r}`);
    for (const e of svg.querySelectorAll("line.ref")) assert.ok(Number(e.getAttribute("x1")) >= l && Number(e.getAttribute("x2")) <= r, "參考線在框內");
    const v = [...svg.querySelectorAll("line.grid")].filter((g) => g.getAttribute("x1") === g.getAttribute("x2")), top = Math.min(...v.map((g) => Number(g.getAttribute("y1")))), bot = Math.max(...v.map((g) => Number(g.getAttribute("y2"))));
    for (const e of svg.querySelectorAll("line.ref")) for (const k of ["y1", "y2"]) { const y = Number(e.getAttribute(k)); assert.ok(y >= top && y <= bot, `參考線 ${k}=${y}，框 ${top}–${bot}`); }
    btn(d, "4 關聯分析").click();
    const t = await until(() => d.querySelector("[data-testid=ar-groups]"), "面積比表");
    assert.deepEqual([...t.querySelectorAll("thead th")].map(txt), ["元件群組", "焊墊數", "鋼板 µm", "平均轉移效率", "平均 CV", "提醒"]);
    const rows = [...t.querySelectorAll("tbody tr")];
    assert.ok(rows.every((x) => x.children.length === 6 && !txt(x).includes("—") && !txt(x).includes("缺焊墊")));
    assert.match(txt(rows.find((x) => txt(x).startsWith("GB"))), /注意 轉移效率低於目標 90%$/);
    assert.match(txt(rows.find((x) => txt(x).startsWith("GA"))), /無$/);
    assert.match(txt(d.querySelector("[data-testid=ar-na]")), /缺焊墊／開孔尺寸/);
  } finally { dom.window.close(); }
});

test("位置差異：能解釋的變異等於相關係數平方；不到 1% 寫影響很小，1% 以上才寫差異顯著", () => {
  const f = (p, r2, reason = null) => factorResult({ key: "posX", name: "", detail: "", p, r2, reason });
  assert.deepEqual(f(1e-9, 0.0049), { text: "影響很小（只解釋變異的 0.5%）", tone: "small" });
  assert.equal(f(1e-9, 0.0004).text, "影響很小（解釋變異不到 0.1%）");
  assert.deepEqual(f(1e-9, 0.01), { text: "差異顯著（p < 0.05，解釋變異的 1.0%）", tone: "sig" });
  assert.equal(f(0.2, 0.3).text, "未達顯著"); assert.equal(f(NaN, undefined, "座標不足").text, "無法比較");
  assert.equal(f(0.01, undefined).text, "差異顯著（p < 0.05）", "沒有 r² 的因素維持原本說法");
  const rows = core.sampleData(), p = calcBoardProfileXY(rows, "volume", { bins: 10 });
  const use = rows.filter((r) => r.volume != null && r.x != null && r.y != null);
  const r = core.pearson(use.map((q) => q.x), use.map((q) => q.volume));
  assert.ok(Math.abs(p.xAxis.r2 - r * r) < 1e-9, `${p.xAxis.r2} vs ${r * r}`);


});

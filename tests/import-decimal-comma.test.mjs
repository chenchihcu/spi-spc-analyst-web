// 健檢 H2：數值的逗號是小數點還是千分位。
// 以前 Tab 分隔檔的「0,125」（mm 三位小數，歐系機台常見）被當千分位，變成 125000，放大 1000 倍且沒有警告。
// 現在：只可能是小數的寫法（0,125、1,5、1,2345）當小數；只可能是千分位的（1,234,567、1,234.5）當千分位；
// 整欄只有「1,125」這種一組三位數時不猜，丟 code="decimal_sep" 讓使用者選，選了照選的換算。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import * as core from "../src/core/core.mjs";

function tsv(vals, head = "Board\tComponent\tPad\tHeight(mm)\tVolume(%)") {
  const lines = [head];
  vals.forEach((v, i) => lines.push(`B${(i % 3) + 1}\tR${(i % 5) + 1}\t1\t${v}\t100`));
  return lines.join("\n") + "\n";
}
const uniq = (rows, k) => [...new Set(rows.map((r) => r[k]))].sort((a, b) => a - b);

test("Tab 分隔、mm 三位逗號小數 0,125 → 125 µm（不是 125000）", () => {
  const b = core.parseCSV(tsv(["0,125", "0,130", "0,118", "0,121", "0,127", "0,124"]));
  assert.deepEqual(uniq(b.rows, "height"), [118, 121, 124, 125, 127, 130]);
  assert.deepEqual(b.info.unparsed, []);
});

test("直排 CSV 引號內 0,125 也當小數", () => {
  const csv = ["Board,Component,Pad,Height(mm),Volume(%)", ...["0,125", "0,130", "0,118"].map((v, i) => `B${i + 1},R1,1,"${v}",100`)].join("\n");
  assert.deepEqual(uniq(core.parseCSV(csv).rows, "height"), [118, 125, 130]);
});

test("一組三位數又沒有其他線索：丟 decimal_sep，不猜；選小數點或千分位後照選的換算", () => {
  const file = tsv(["1,125", "1,130", "1,118"], "Board\tComponent\tPad\tArea\tVolume(%)");
  assert.throws(() => core.parseCSV(file), (e) => {
    assert.equal(e.code, "decimal_sep");
    assert.match(e.message, /Area.*1,125/);
    assert.equal(e.cols[0].col, "area");
    return true;
  });
  assert.deepEqual(uniq(core.parseCSV(file, 5, { decimalSep: "comma" }).rows, "area"), [1.118, 1.125, 1.13]);
  assert.deepEqual(uniq(core.parseCSV(file, 5, { decimalSep: "dot" }).rows, "area"), [1118, 1125, 1130]);
});

test("看得出是千分位（1,234.5、1,234,567）或兩位小數（0,13）時不問", () => {
  const thou = tsv(["1,234.5", "1,240.0", "980.5"], "Board\tComponent\tPad\tArea\tVolume(%)");
  assert.deepEqual(uniq(core.parseCSV(thou).rows, "area"), [980.5, 1234.5, 1240]);
  const big = tsv(["1,125", "1,234,567"], "Board\tComponent\tPad\tArea\tVolume(%)");
  assert.deepEqual(uniq(core.parseCSV(big).rows, "area"), [1125, 1234567]);
  assert.deepEqual(uniq(core.parseCSV(tsv(["0,13", "0,12", "0,125"])).rows, "height"), [120, 125, 130]);
});

test("新版面載入本機檔：逗號含糊時問使用者，選「逗號是千分位」後載入", async () => {
  const html = await renderNextHtml({ minify: false });
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(w) { Object.assign(w, { TextDecoder, Response, DecompressionStream }); } });
  const w = dom.window, d = w.document;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, what, ms = 10000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); } };
  try {
    const rows = [];
    for (let b = 1; b <= 3; b++) for (let p = 1; p <= 4; p++) rows.push(`1,${100 + b * 10 + p}`);
    const buf = new TextEncoder().encode(tsv(rows, "Board\tComponent\tPad\tArea\tVolume(%)"));
    const inp = await until(() => d.querySelector("input[type=file]"), "檔案欄");
    Object.defineProperty(inp, "files", { configurable: true, value: [{ name: "area.tsv", arrayBuffer: async () => buf.buffer.slice(0) }] });
    inp.dispatchEvent(new w.Event("change", { bubbles: true }));
    const ask = await until(() => d.querySelector("[data-testid=file-ask]"), "問逗號");
    assert.match(ask.textContent, /可能是小數.*也可能是千分位/);
    assert.equal(d.querySelector(".readout"), null, "沒選之前不建立回合");
    [...ask.querySelectorAll("button")].find((x) => x.textContent.includes("逗號是千分位")).click();
    const readout = await until(() => d.querySelector(".readout"), "選完載入");
    assert.match(readout.textContent, /讀到 3 片板/);
    assert.equal(d.querySelector("[data-testid=file-ask]"), null, "選完收起");
  } finally {
    w.close();
  }
});

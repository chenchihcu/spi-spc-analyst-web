// 新版面「欄位對應」：認不得欄名時自動打開；指定後重新讀取同一個回合；存起來的對應下次可以直接帶入。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";

const until = async (fn, what, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await new Promise((r) => setTimeout(r, 20)); } };
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
const setSel = (w, el, v) => { Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(el, v); el.dispatchEvent(new w.Event("change", { bubbles: true })); };
const setInp = (w, el, v) => { Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new w.Event("input", { bubbles: true })); };
const choose = (w, d, name, text) => { const u8 = new TextEncoder().encode(text), i = d.querySelector("input[aria-label='選擇 SPI 量測檔']"); Object.defineProperty(i, "files", { configurable: true, value: [{ name, arrayBuffer: async () => u8.buffer.slice(0) }] }); i.dispatchEvent(new w.Event("change", { bubbles: true })); };
const body = (unit) => { const L = []; for (let b = 1; b <= 5; b++) for (const c of ["R1", "U2"]) for (let p = 1; p <= 4; p++) L.push([`B${b}`, c, `${c}-${p}`, unit((95 + ((b * 7 + p) % 11)).toFixed(1))].join(",")); return L.join("\n") + "\n"; };

test("欄位對應：認不得欄名 → 指定 → 讀進來；再次打開可改；存起來的可以帶入", async () => {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(w) { Object.assign(w, { TextDecoder }); } });
  const w = dom.window, d = w.document, sel = (k) => d.querySelector(`[data-field=${k}]`);
  try {
    await until(() => d.querySelector("input[aria-label='選擇 SPI 量測檔']"), "檔案欄");
    // 數值帶單位，系統猜不到哪一欄是量測值
    choose(w, d, "odd.csv", "序,零件,點,錫量\n" + body((v) => v + "%"));
    await until(() => d.querySelector("[data-testid=column-table]"), "自動打開欄位對應");
    assert.equal(d.querySelector("[data-testid=runs]"), null, "還沒讀進來");
    assert.ok(d.querySelector("[data-testid=column-apply]").disabled);
    assert.match(d.querySelector("[data-testid=column-problem]").textContent, /至少要選一項/);
    for (const [k, i] of [["board", 0], ["comp", 1], ["pad", 2], ["volume", 2]]) { setSel(w, sel(k), String(i)); await until(() => sel(k).value === String(i), k); }
    assert.match(d.querySelector("[data-testid=column-problem]").textContent, /同時選給/);
    setSel(w, sel("volume"), "3");
    await until(() => !d.querySelector("[data-testid=column-apply]").disabled, "可以套用");
    assert.match(sel("volume").closest("tr").textContent, /%/, "列出前幾個值");
    setInp(w, d.querySelector("[aria-label=欄位對應名稱]"), "3 號機");
    btn(d, "儲存這組對應").click();
    await until(() => /已存成「3 號機」/.test(d.querySelector("[data-testid=column-map]").textContent), "已儲存");
    d.querySelector("[data-testid=column-apply]").click();
    const out = await until(() => d.querySelector(".readout"), "讀取結果");
    assert.match(out.textContent, /讀到 5 片板、40 筆/);
    assert.match(out.textContent, /對應：手動指定欄位/);
    assert.equal(d.querySelector("[data-testid=column-map]"), null, "套用後關閉");

    d.querySelector("[data-testid=open-columns]").click();
    await until(() => sel("volume") && sel("volume").value === "3", "打開時是目前的對應");
    assert.ok(btn(d.querySelector("[data-testid=column-saved]"), "3 號機"));
    setSel(w, sel("comp"), "");
    await until(() => sel("comp").value === "", "不使用元件欄");
    d.querySelector("[data-testid=column-apply]").click();
    await until(() => /1 個元件群組、0 個元件/.test(d.querySelector(".readout")?.textContent), "重新讀取");
    assert.match(d.querySelector("[data-testid=runs]").textContent, /已載入 1 個回合/, "取代原回合");
  } finally { dom.window.close(); }
});

// 新版面「2 單項分析 → 非常態製程能力」：預設不計算；選方法後顯示對照值，換回「不使用」就回到原樣，其他能力數字不變。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";

const until = async (fn, what, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await new Promise((r) => setTimeout(r, 20)); } };
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
const pick = (w, sel, v) => { Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(sel, v); sel.dispatchEvent(new w.Event("change", { bubbles: true })); };

test("非常態製程能力：混合群組時請先選群組；選了方法才計算", async () => {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(w) { Object.assign(w, { TextDecoder }); } });
  const w = dom.window, d = w.document;
  try {
    (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
    await until(() => d.querySelector(".readout"), "讀取結果");
    for (const [k, v] of [["產品料號", "P1"], ["版次", "A"], ["面別", "TOP"], ["自訂工單號碼", "W1"]]) {
      const i = [...d.querySelectorAll(".form .field")].find((l) => l.querySelector("span").textContent.startsWith(k)).querySelector("input");
      i.focus();
      Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(i, v);
      i.dispatchEvent(new w.Event("input", { bubbles: true }));
      i.blur();
    }
    (await until(() => { const b = btn(d, "③ 開始分析"); return b && !b.disabled && b; }, "開始分析")).click();
    await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    btn(d, "2 單項分析").click();
    const card = () => d.querySelector("[data-testid=nonnormal]");
    await until(card, "非常態卡");
    assert.equal(d.querySelector("[data-testid=nonnormal-mode]").value, "");
    assert.match(card().textContent, /單一元件群組/);
    pick(w, d.querySelector("[data-testid=nonnormal-mode]"), "auto");
    await until(() => d.querySelector("[data-testid=nonnormal-na]"), "混合時說明不適用");

    // 換成單一群組
    const sel = [...d.querySelectorAll("select")].find((s) => [...s.options].some((o) => /BGA/.test(o.value)));
    pick(w, sel, [...sel.options].find((o) => /BGA/.test(o.value)).value);
    const ppk = await until(() => d.querySelector("[data-testid=nonnormal-ppk]"), "非常態 Ppk");
    assert.match(ppk.textContent, /\d\.\d\d/);
    assert.ok(d.querySelector("[data-testid=nonnormal-reading]").textContent.length > 10);
    assert.ok(!/NaN|undefined|Infinity/.test(card().textContent), card().textContent);
    const others = () => ["qq-summary", "padcpk-summary", "sided"].map((t) => d.querySelector(`[data-testid=${t}]`).textContent).join("|");
    const before = others();
    for (const m of ["johnson", "boxcox", "iso"]) {
      pick(w, d.querySelector("[data-testid=nonnormal-mode]"), m);
      await until(() => d.querySelector("[data-testid=nonnormal-how]") && d.querySelector("[data-testid=nonnormal-mode]").value === m, m);
      assert.ok(!/NaN|undefined|Infinity/.test(card().textContent), card().textContent);
    }
    pick(w, d.querySelector("[data-testid=nonnormal-mode]"), "");
    await until(() => d.querySelector("[data-testid=nonnormal-off]"), "不使用");
    assert.equal(others(), before);
  } finally { dom.window.close(); }
});

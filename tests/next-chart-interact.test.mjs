// 圖表互動（docs/chart-standard.md 第 9 節）：即時提示、點選開到細節等。同一頁走完，避免重複開頁（每開一頁約 2.5–5 秒）。
import { settled } from "./_wait.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (root, txt) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));

// jsdom 沒有 PointerEvent：用 MouseEvent 帶事件名稱，pointerType 另外掛上
function pointer(win, el, type, kind = "mouse", x = 100, y = 100, related = null) {
  const e = new win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, relatedTarget: related });
  Object.defineProperty(e, "pointerType", { value: kind });
  el.dispatchEvent(e);
}

// React 的 onPointerEnter／Leave 由「離開的元素 pointerout＋進入的元素 pointerover」配對算出
function hop(win, from, to, kind = "mouse") {
  pointer(win, from, "pointerout", kind, 100, 100, to);
  pointer(win, to, "pointerover", kind, 100, 100, from);
}

let dom, d, win;
test.before(async () => {
  dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true });
  win = dom.window;
  d = win.document;
  (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
  (await until(() => btn(d, "填入範例值"), "範例")).click();
  await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
  btn(d, "③ 開始分析").click();
  await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
  btn(d, "2 單項分析").click();
  await until(() => d.querySelector("[data-testid=ctl-main] circle"), "管制圖");
});
test.after(() => dom && dom.window.close());

test("項目 1：圖上不再用原生 <title>，點與長條都帶即時提示文字", async () => {
  const svgs = [...d.querySelectorAll("svg")];
  assert.ok(svgs.length > 5, "第 2 層有多張圖");
  assert.equal(d.querySelectorAll("svg title").length, 0, "原生 <title> 已改成 data-tip");
  const pts = [...d.querySelectorAll("[data-testid=ctl-main] circle")];
  assert.ok(pts.length > 0 && pts.every((c) => c.getAttribute("data-tip")), "管制圖每點都有提示");
});

test("項目 1：滑鼠移上去立刻顯示板號、數值、界限；判異點列出規則；移開就收起", async () => {
  const pts = [...d.querySelectorAll("[data-testid=ctl-main] circle")];
  const p = pts.find((c) => c.classList.contains("flag")) || pts[0];
  pointer(win, p, "pointerover");
  const tip = await until(() => d.querySelector("[data-testid=chart-tip]"), "提示出現");
  const lines = [...tip.children].map((n) => n.textContent);
  assert.equal(lines[0], p.getAttribute("data-lab"), "第一行是板號");
  assert.ok(lines.some((l) => /UCL/.test(l)), "有管制界限：" + lines.join(" | "));
  if (p.classList.contains("flag")) assert.ok(lines.some((l) => /^判異/.test(l)), "判異點標明判異");
  assert.equal(tip.getAttribute("role"), "tooltip");
  // 移到圖的空白處：收起
  hop(win, p, p.ownerSVGElement);
  await until(() => !d.querySelector("[data-testid=chart-tip]"), "移開收起");
});

test("項目 1：觸控點一下顯示並停住，點別處或按 Esc 收起", async () => {
  const bar = d.querySelector("[data-testid=acf-bars] rect[data-tip]");
  assert.ok(bar, "自相關長條有提示");
  pointer(win, bar, "pointerdown", "touch");
  const tip = await until(() => d.querySelector("[data-testid=chart-tip]"), "觸控顯示");
  assert.match(tip.textContent, /自相關/);
  // 觸控之後的滑鼠移動事件不會把它收起
  pointer(win, d.body, "pointerover", "touch");
  assert.ok(d.querySelector("[data-testid=chart-tip]"), "觸控提示停住");
  pointer(win, d.body, "pointerdown", "touch");
  await until(() => !d.querySelector("[data-testid=chart-tip]"), "點別處收起");
  pointer(win, bar, "pointerdown", "touch");
  await until(() => d.querySelector("[data-testid=chart-tip]"), "再顯示");
  d.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await until(() => !d.querySelector("[data-testid=chart-tip]"), "Esc 收起");
});

test("項目 2：指到管制圖的一片板，滑動視窗 Cpk 與 T² 標出同一片板", async () => {
  const roll = d.querySelector("[data-testid=roll-chart]"), t2 = d.querySelector("[data-testid=t2-chart]");
  assert.ok(roll && t2, "第 2 層有滑動視窗 Cpk 與 T²");
  const rollLabs = new Set([...roll.querySelectorAll("circle[data-lab]")].map((c) => c.getAttribute("data-lab")));
  const p = [...d.querySelectorAll("[data-testid=ctl-main] circle")].find((c) => rollLabs.has(c.getAttribute("data-lab")));
  assert.ok(p, "管制圖與滑動視窗 Cpk 有共同板號");
  const lab = p.getAttribute("data-lab");
  hop(win, p.ownerSVGElement, p);
  await until(() => d.querySelector("[data-testid=roll-chart] .hov"), "滑動視窗 Cpk 畫參考線");
  assert.equal(d.querySelector("[data-testid=roll-chart] circle.on").getAttribute("data-lab"), lab);
  assert.equal(d.querySelector("[data-testid=t2-chart] circle.on").getAttribute("data-lab"), lab, "T² 標出同一片板");
  assert.ok(d.querySelector("[data-testid=ctl-main] .hov"), "管制圖本身也畫參考線");
  hop(win, p, p.ownerSVGElement);
  await until(() => !d.querySelector("[data-testid=roll-chart] .hov"), "移開後參考線消失");
});

test("項目 2：在管制圖上拖曳一段就放大到那段板序，三張圖同步；「顯示全部」還原", async () => {
  const ctl = d.querySelector("[data-testid=ctl-main]");
  const n0 = Number(ctl.getAttribute("data-points")), t0 = Number(d.querySelector("[data-testid=t2-chart]").getAttribute("data-points"));
  assert.match(d.querySelector("[data-testid=ctl-zoom]").textContent, /拖曳/);
  // 測試環境量不到實際寬度：clientX 直接當座標（寬 680、左邊界約 98）
  pointer(win, ctl, "pointerdown", "mouse", 250);
  pointer(win, ctl, "pointermove", "mouse", 420);
  await until(() => d.querySelector("[data-testid=ctl-brush]"), "拖曳中顯示選取框");
  pointer(win, ctl, "pointerup", "mouse", 420);
  await until(() => /放大/.test(d.querySelector("[data-testid=ctl-zoom]").textContent), "放大列");
  const n1 = Number(d.querySelector("[data-testid=ctl-main]").getAttribute("data-points"));
  assert.ok(n1 >= 2 && n1 < n0, `管制圖點數 ${n0} → ${n1}`);
  const t1 = Number(d.querySelector("[data-testid=t2-chart]").getAttribute("data-points"));
  assert.ok(t1 < t0, `T² 點數 ${t0} → ${t1}`);
  if (d.querySelector("[data-testid=ctl-second]")) assert.equal(Number(d.querySelector("[data-testid=ctl-second]").getAttribute("data-points")), n1, "第二張管制圖同步");
  // 短按不放大
  pointer(win, ctl, "pointerdown", "mouse", 300);
  pointer(win, ctl, "pointerup", "mouse", 303);
  assert.equal(Number(d.querySelector("[data-testid=ctl-main]").getAttribute("data-points")), n1, "短按不改範圍");
  btn(d.querySelector("[data-testid=ctl-zoom]"), "顯示全部").click();
  await until(() => Number(d.querySelector("[data-testid=ctl-main]").getAttribute("data-points")) === n0, "還原");
  assert.equal(Number(d.querySelector("[data-testid=t2-chart]").getAttribute("data-points")), t0);
});

test("項目 3：板面位置圖可放大、平移、捏合；拖曳後不誤點；全板還原", async () => {
  btn(d, "3 板與焊墊細節").click();
  const map = await until(() => d.querySelector("[data-testid=bmap]"), "板面位置圖");
  const vb = () => map.getAttribute("viewBox").split(" ").map(Number);
  const [, , w0] = vb();
  const bar = map.previousElementSibling;
  btn(bar, "＋").click();
  await until(() => map.getAttribute("data-zoom") === "1.60", "＋ 放大 1.6 倍");
  assert.ok(vb()[2] < w0, "可視範圍變小");
  assert.match(d.querySelector("[data-testid=bmap-zoom]").textContent, /放大 1\.6 倍/);
  // ⌘／Ctrl＋滾輪在指標處放大；沒按修飾鍵時不攔截（頁面照常捲動）
  map.dispatchEvent(new win.WheelEvent("wheel", { deltaY: -50, bubbles: true, cancelable: true }));
  assert.equal(map.getAttribute("data-zoom"), "1.60", "一般滾輪不縮放");
  const wh = new win.WheelEvent("wheel", { deltaY: -50, ctrlKey: true, bubbles: true, cancelable: true });
  map.dispatchEvent(wh);
  await until(() => Number(map.getAttribute("data-zoom")) > 1.6, "Ctrl＋滾輪放大");
  assert.ok(wh.defaultPrevented, "攔下瀏覽器整頁縮放");
  // 拖曳平移：可視範圍跟著移，拖完放開的 click 不算點選
  const spot = map.querySelector(".spot");
  const x0 = vb()[0];
  pointer(win, spot, "pointerdown", "mouse", 300, 200);
  pointer(win, spot, "pointermove", "mouse", 360, 200);
  pointer(win, spot, "pointerup", "mouse", 360, 200);
  await until(() => vb()[0] < x0, "往右拖，畫面往左移");
  spot.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
  assert.ok(!spot.classList.contains("on"), "拖曳後的 click 不選焊墊");
  // 短按才是點選
  pointer(win, spot, "pointerdown", "mouse", 300, 200);
  pointer(win, spot, "pointerup", "mouse", 301, 200);
  spot.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
  await until(() => map.querySelector(`.spot.on[data-key="${spot.getAttribute("data-key")}"]`), "短按選到焊墊");
  // 雙指捏合
  const z1 = Number(map.getAttribute("data-zoom"));
  const touch = (type, id, x) => { const e = new win.MouseEvent(type, { bubbles: true, clientX: x, clientY: 200 }); Object.defineProperty(e, "pointerType", { value: "touch" }); Object.defineProperty(e, "pointerId", { value: id }); map.dispatchEvent(e); };
  touch("pointerdown", 11, 300); touch("pointerdown", 12, 340);
  touch("pointermove", 12, 420);
  touch("pointerup", 11, 300); touch("pointerup", 12, 420);
  await until(() => Number(map.getAttribute("data-zoom")) > z1, "雙指拉開放大");
  btn(bar, "全板").click();
  await until(() => map.getAttribute("data-zoom") === "1.00" && vb()[0] === 0, "全板還原");
});

test("項目 4：點 1 總覽柏拉圖的一個失效模式，開到板面位置圖只標出這種模式的位置", async () => {
  btn(d, "1 總覽").click();
  const row = await until(() => d.querySelector(".pareto .prow"), "柏拉圖列可點");
  const code = row.getAttribute("data-code"), label = row.querySelector(".plabel").textContent;
  row.click();
  const sel = await until(() => d.querySelector("[data-testid=bmap-mode]"), "位置圖的失效模式選單");
  assert.equal(sel.value, code, "帶入點選的模式");
  const map = d.querySelector("[data-testid=bmap]");
  const spots = [...map.querySelectorAll(".spot")], lit = spots.filter((s) => !s.classList.contains("dim"));
  assert.ok(lit.length > 0 && lit.length < spots.length, `標出 ${lit.length} / ${spots.length} 個位置`);
  assert.ok(lit.every((s) => s.getAttribute("data-tip").includes(label)), "標出的位置提示都寫著這個模式");
  assert.match(d.querySelector("[data-testid=bmap-mode-note]").textContent, new RegExp(`${label}.*${lit.length} 個位置`));
  // 選單上的處數＝標出的位置數
  assert.match(sel.selectedOptions[0].textContent, new RegExp(`（${lit.length} 個位置）`));
  btn(d.querySelector("[data-testid=bmap-mode-note]"), "顯示全部位置").click();
  await until(() => !d.querySelector("[data-testid=bmap] .spot.dim"), "取消篩選");
  assert.equal(d.querySelector("[data-testid=bmap-mode]").value, "");
});

test("項目 5：點焊墊 Cpk 排行的長條開到該焊墊；點開孔建議的長條在表格標出該群組", async () => {
  btn(d, "2 單項分析").click();
  const bar = await until(() => d.querySelector("[data-testid=padcpk-chart] rect.hit"), "焊墊 Cpk 長條可點");
  const pad = bar.getAttribute("data-lab");
  assert.equal(bar.getAttribute("role"), "button", "鍵盤可操作");
  bar.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
  await until(() => d.querySelector(`[data-testid=bmap] .spot.on[data-key="${pad}"]`), "第 3 層位置圖選到該焊墊");
  // 開孔建議
  btn(d, "比較與報告").click();
  (await until(() => [...d.querySelectorAll("[role=tab]")].find((t) => t.textContent.includes("開孔建議")), "開孔建議分頁")).click();
  const bars = await until(() => { const b = d.querySelectorAll("[data-testid=dfm-chart] rect.hit"); return b.length > 1 && b; }, "開孔建議長條可點");
  const b2 = bars[1], g = b2.getAttribute("data-lab");
  b2.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
  const row = await until(() => d.querySelector("[data-testid=dfm-tbl] tr.pick"), "表格標出群組");
  assert.equal(row.getAttribute("data-g"), g);
  assert.ok(d.querySelector("[data-testid=dfm-chart] rect.on"), "長條也標出");
  // 鍵盤 Enter 再按一次取消
  d.querySelector("[data-testid=dfm-chart] rect.on").dispatchEvent(new win.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await until(() => !d.querySelector("[data-testid=dfm-tbl] tr.pick"), "再按一次取消");
});

test("項目 6：多變異圖點圖例隱藏／顯示一條線，指到圖例時其他線淡化", async () => {
  btn(d, "4 關聯分析").click();
  const mv = await until(() => d.querySelector("[data-testid=multivari]"), "多變異圖");
  const legend = d.querySelector("[data-testid=multivari-legend]");
  const keys = [...legend.querySelectorAll("button.lgbtn")];
  assert.ok(keys.length >= 2, "至少兩條線");
  const lines = () => mv.querySelectorAll("polyline.mvl").length;
  const n0 = lines();
  keys[0].click();
  await until(() => lines() === n0 - 1, "隱藏一條");
  assert.equal(keys[0].getAttribute("aria-pressed"), "false");
  assert.ok(!mv.querySelector(`g[data-key="${keys[0].textContent.trim()}"]`), "那條線不畫");
  // 指到另一個圖例：其他線淡化
  hop(win, legend, keys[1]);
  await until(() => mv.querySelector("g.dim"), "其他線淡化");
  assert.ok(!mv.querySelector(`g.dim[data-key="${keys[1].textContent.trim()}"]`), "指到的那條不淡化");
  hop(win, keys[1], legend);
  await until(() => !mv.querySelector("g.dim"), "移開還原");
  btn(legend, "全部顯示").click();
  await until(() => lines() === n0, "全部顯示");
});

test("項目 7：散佈圖的點寫出板號與焊墊，點一下開到 3 板與焊墊細節的該焊墊", async () => {
  btn(d, "4 關聯分析").click();
  const ha = await until(() => d.querySelector("[data-testid=scatter-ha-chart] circle.hit"), "高度×面積散佈點可點");
  const tip = ha.getAttribute("data-tip");
  const m = tip.split("\n")[0].match(/^(.+) · (.+)$/);
  assert.ok(m, "第一行是「板號 · 焊墊」：" + tip);
  ha.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
  await until(() => d.querySelector(`[data-testid=bmap] .spot.on[data-key="${m[2]}"]`), "開到該焊墊");
  assert.equal(d.querySelector("select[aria-label=選擇板]").value, m[1], "選到那片板");
  // 面積比 × 轉移效率：點是跨板的焊墊，開到全部板
  btn(d, "4 關聯分析").click();
  const ar = await until(() => d.querySelector("[data-testid=ar-chart] circle.hit"), "面積比散佈點可點");
  const pad = ar.getAttribute("data-tip").split("\n")[0].replace(/（.*$/, "");
  ar.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
  await until(() => d.querySelector(`[data-testid=bmap] .spot.on[data-key="${pad}"]`), "開到該焊墊");
  assert.equal(d.querySelector("select[aria-label=選擇板]").value, "", "全部板");
});

test("項目 8：點直方圖的長條列出這個區間的焊墊，筆數與長條一致；點焊墊開到那片板", async () => {
  btn(d, "2 單項分析").click();
  const rects = await until(() => { const r = [...d.querySelectorAll("[data-testid=hist] rect.hit")]; return r.length && r; }, "直方圖長條可點");
  const r = rects.reduce((a, b) => (Number(b.getAttribute("data-tip").split("\n")[1].replace(/\D/g, "")) > Number(a.getAttribute("data-tip").split("\n")[1].replace(/\D/g, "")) ? b : a));
  const count = Number(r.getAttribute("data-tip").split("\n")[1].replace(/\D/g, ""));
  r.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
  const box = await until(() => d.querySelector("[data-testid=hist-bin]"), "區間清單");
  assert.match(box.textContent, new RegExp(`(?:^|[^\\d,])${count.toLocaleString("zh-Hant")} 筆`), "筆數＝長條高度");
  const rows = [...box.querySelectorAll("tbody tr")];
  assert.equal(rows.length, Math.min(50, count));
  const vs = rows.map((tr) => Number(tr.lastElementChild.textContent.replace(/,/g, "")));
  assert.deepEqual(vs, [...vs].sort((a, b) => a - b), "依數值排序");
  assert.ok(r.classList.contains("on"), "選中的長條加框");
  const board = rows[0].firstElementChild.textContent, pad = rows[0].children[1].textContent;
  btn(rows[0], pad).click();
  await until(() => d.querySelector(`[data-testid=bmap] .spot.on[data-key="${pad}"]`), "開到該焊墊");
  assert.equal(d.querySelector("select[aria-label=選擇板]").value, board);
});

test("#277 小項：直方圖區間清單切到別的量測項目再切回來，不會自己重開", async () => {
  btn(d, "2 單項分析").click();
  const tabs = await until(() => { const t = [...d.querySelectorAll("[role=tablist][aria-label=量測項目] button[role=tab]")]; return t.length > 1 && t; }, "量測項目頁籤");
  const label = (t) => t.textContent.trim();
  const tabOf = (name) => [...d.querySelectorAll("[role=tablist][aria-label=量測項目] button[role=tab]")].find((t) => label(t) === name);
  const firstName = label(tabs.find((t) => t.getAttribute("aria-selected") === "true") || tabs[0]);
  const otherName = label(tabs.find((t) => label(t) !== firstName));
  const rect = await until(() => d.querySelector("[data-testid=hist] rect.hit"), "直方圖長條可點");
  rect.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
  await until(() => d.querySelector("[data-testid=hist-bin]"), "區間清單");
  tabOf(otherName).click();
  await until(() => tabOf(otherName).getAttribute("aria-selected") === "true", "切到另一個項目");
  await until(() => !d.querySelector("[data-testid=hist-bin]"), "換項目時清單收起");
  tabOf(firstName).click();
  await until(() => tabOf(firstName).getAttribute("aria-selected") === "true", "切回原項目");
  await settled(d.defaultView);
  assert.equal(Boolean(d.querySelector("[data-testid=hist-bin]")), false, "切回原項目時清單維持收起");
});

test("項目 9：平行座標在軸上拖曳刷選，只留通過範圍的線；短按清除", async () => {
  btn(d, "4 關聯分析").click();
  const kind = await until(() => [...d.querySelectorAll("[data-testid=rel] select")][0], "關係圖圖型選單");
  kind.value = "parallel";
  kind.dispatchEvent(new win.Event("change", { bubbles: true }));
  const svg = await until(() => d.querySelector("svg[data-testid=rel-chart][data-pass]"), "平行座標");
  const total = Number(svg.getAttribute("data-series"));
  assert.ok(total > 2, "有多條線");
  const hit = svg.querySelector(".phit[data-axis='0']");
  // 測試環境 clientY 直接當座標：圖高 240，上緣 14、下緣 200
  pointer(win, hit, "pointerdown", "mouse", 0, 40);
  pointer(win, svg, "pointermove", "mouse", 0, 110);
  pointer(win, svg, "pointerup", "mouse", 0, 110);
  await until(() => Number(svg.getAttribute("data-pass")) < total, "刷選後線變少");
  const pass = Number(svg.getAttribute("data-pass"));
  assert.equal(svg.querySelectorAll("path.out").length, total - pass, "沒通過的線淡化");
  assert.match(d.querySelector("[data-testid=rel-chart-brush]").textContent, new RegExp(`符合 ${pass} / ${total} 條`));
  // 短按同一軸：清除
  pointer(win, hit, "pointerdown", "mouse", 0, 60);
  pointer(win, svg, "pointerup", "mouse", 0, 61);
  await until(() => Number(svg.getAttribute("data-pass")) === total, "短按清除");
  assert.equal(svg.querySelectorAll("path.out").length, 0);
});

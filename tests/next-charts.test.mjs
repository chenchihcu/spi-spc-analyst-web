// 新版面圖表：同一份範例資料（試產 1），畫面上的數字要等於直接用共用統計函式算出的值（對照頁 _ref-page.mjs）。
// 原本由舊版畫面產生的文字（判讀、建議、關係圖說明）取自凍結的 fixtures/classic-reference.json。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import { CLASSIC, refPage } from "./_ref-page.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (root, txt) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
const fmt = (v, d) => (Number.isFinite(v) ? v.toLocaleString("zh-Hant", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—");
const txt = (el) => (el ? el.textContent : "");

async function nextAtLevel1() {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true });
  const d = dom.window.document;
  (await until(() => btn(d, "載入範例資料"), "載入頁")).click();
  (await until(() => btn(d, "填入範例值"), "範例")).click();
  await until(() => !btn(d, "③ 開始分析").disabled, "必填填完");
  btn(d, "③ 開始分析").click();
  await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
  return dom;
}

test("第 1 批 管制圖：自相關／偏自相關與 Hotelling T² 與共用統計函式相同", async () => {
  const ref = refPage();
  const dom = await nextAtLevel1();
  const d = dom.window.document;
  try {
    const hook = ref.window.SPI_MODULES;
    await until(() => hook.S.runs && hook.S.runs.length === 2 && hook.S.A, "範例狀態");
    btn(d, "2 單項分析").click();
    const acf = await until(() => d.querySelector("[data-testid=acf]"), "自相關卡");
    // 參考值：板序 X̄ 點 → calcAcfPacf
    const acfRef = hook.calcAcfPacf(hook.analyze({ ...hook.S, metric: "volume", group: "ALL" }).xs.pts.map((p) => p.v));
    assert.equal(acfRef.insufficient, false);
    const sum = txt(acf.querySelector("[data-testid=acf-summary]"));
    assert.ok(sum.startsWith(`${acfRef.n} 片板，Ljung-Box Q＝${fmt(acfRef.lbQ, 2)}`), sum);
    const bars = acf.querySelector("[data-testid=acf-bars]");
    assert.equal(Number(bars.dataset.bars), acfRef.acf.length);
    assert.equal(Number(bars.dataset.red), acfRef.acf.filter((v) => Math.abs(v) > acfRef.ci95).length, "超出信賴帶的落後期數");
    assert.equal(Number(acf.querySelector("[data-testid=pacf-bars]").dataset.red), acfRef.pacf.filter((v) => Math.abs(v) > acfRef.ci95).length);

    // Hotelling T²：三種維度都與參考值相同
    for (const dims of ["area,height", "volume,height", "volume,area,height"]) {
      const sel = d.querySelector("select[aria-label='T² 維度']");
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, "value").set;
      setter.call(sel, dims);
      sel.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
      const ds = dims.split(",");
      const r = hook.hotellingT2(hook.getT2BoardsData(hook.S.rows, ds), { dims: ds });
      await until(() => d.querySelector("select[aria-label='T² 維度']").value === dims, "換維度");
      if (r.rejected) {
        await until(() => txt(d.querySelector("[data-testid=t2-reason]")).includes(r.reason.slice(0, 10)), "未啟用原因 " + dims);
        continue;
      }
      const s = await until(() => { const e = d.querySelector("[data-testid=t2-summary]"); return e && e.textContent.includes(`維度 ${r.p} 個`) && e; }, "T² 摘要 " + dims);
      assert.match(s.textContent, new RegExp(`${r.m} 片板，UCL＝${fmt(r.uclPhase1, 3).replace(/[.,]/g, "\\$&")}`));
      const ch = d.querySelector("[data-testid=t2-chart]");
      assert.equal(Number(ch.dataset.points), r.pts.length);
      assert.equal(Number(ch.dataset.red), r.pts.filter((p) => p.ooc).length, "超過 UCL 的板數 " + dims);
    }
  } finally {
    dom.window.close();
    ref.window.close();
  }
});

test("第 2 批 製程能力：常態機率圖、盒鬚圖、焊墊 Cpk、分側 PPM、四象限、滑動 Cpk 與參考值相同", async () => {
  const ref = refPage();
  const dom = await nextAtLevel1();
  const w = dom.window, d = w.document;
  const pick = async (label, value) => {
    const sel = d.querySelector(`select[aria-label='${label}']`);
    Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(sel, String(value));
    sel.dispatchEvent(new w.Event("change", { bubbles: true }));
    await until(() => d.querySelector(`select[aria-label='${label}']`).value === String(value), label);
  };
  try {
    const hook = ref.window.SPI_MODULES;
    await until(() => hook.S.runs && hook.S.runs.length === 2 && hook.S.A, "範例狀態");
    const st = { ...hook.S, metric: "volume", group: "ALL", comp: null };
    const A = hook.analyze(st);
    btn(d, "2 單項分析").click();
    await until(() => d.querySelector("[data-testid=qq]"), "常態機率圖");

    // 常態機率圖：點數（最多約 500）與 AD 檢定
    const n = A.rows.length, step = Math.max(1, Math.floor(n / 500));
    assert.equal(Number(d.querySelector("[data-testid=qq-chart]").dataset.points), Math.ceil(n / step));
    const mixN = A.mixed && A.eta2 >= 0.06;
    assert.equal(txt(d.querySelector("[data-testid=qq-summary]")).startsWith(mixN ? "元件群組混合" : "AD"), true);

    // 盒鬚圖：依板（越界板標紅）、依群組、依焊墊
    const box = d.querySelector("[data-testid=box-chart]");
    assert.equal(Number(box.dataset.boxes), A.byBoard.length);
    assert.equal(Number(box.dataset.red), A.byBoard.filter((b) => A.xOut.has(b.board)).length, "越界板數");
    await pick("盒鬚圖分組", "group");
    await until(() => Number(d.querySelector("[data-testid=box-chart]").dataset.boxes) === A.groups.length, "依群組");

    // 用整體標準差算的三張圖叫 Ppk／Pp，不叫 Cpk／Cp（驗收第 10 項）
    const card = (id) => txt(d.querySelector(`[data-testid=${id}]`));
    assert.match(card("padcpk"), /焊墊 Ppk 排行/);
    assert.match(card("roll"), /滑動視窗 Ppk 趨勢/);
    assert.match(card("cacp"), /精密度 Pp/);
    for (const id of ["padcpk", "roll", "cacp"]) {
      assert.doesNotMatch(card(id), /Cpk|Cp /, id);
      assert.match(card(id), /整體標準差/, id + " 註明算法");
    }

    // 焊墊 Ppk 排行
    const V = hook.advAnalyze(st, A);
    assert.equal(txt(d.querySelector("[data-testid=padcpk-summary]")), `${V.padCpk.length} 個焊墊位置中 ${V.padCpk.filter((p) => p.cpk < 1.33).length} 個低於 1.33（列出最差 ${Math.min(15, V.padCpk.length)} 個）`);

    // 分側 PPM／DPMO
    const rows = hook.S.rows;
    const sided = hook.formatSidedPpmBlock(hook.computeSidedPpmBlock(rows, hook.specOfGroup(st, hook.scopeSpecGroup(st), "volume"), "volume", { boards: [...new Set(rows.map((r) => r.board))] }), hook.fmtPpm);
    const tiles = [...d.querySelectorAll("[data-testid=sided] .tile")].map((t) => t.textContent);
    assert.deepEqual(tiles, [`低於下限 PPM${sided.belowLslPpm}`, `高於上限 PPM${sided.aboveUslPpm}`, `超規焊墊合計 PPM${sided.eventDpmo}`, `有超規焊墊的板（每百萬片）${sided.boardDpmo}`]);
    // 「每百萬片」另外換成白話比例（640,000 → 64%）
    const share = Number(String(sided.boardDpmo).replace(/,/g, "")) / 1e4;
    if (Number.isFinite(share)) assert.ok(txt(d.querySelector("[data-testid=sided-board]")).startsWith(`${fmt(share, share % 1 === 0 ? 0 : 1)}% 的板`), "板比例");

    // Ca–Cp 四象限（全部範圍依群組）
    const cq = hook.calcCaCpQuadrant(A.rows, A.m, A.sp, (r) => r.group);
    if (cq.insufficient) assert.match(txt(d.querySelector("[data-testid=cacp]")), new RegExp(cq.reason.slice(0, 8)));
    else {
      const c = cq.counts;
      assert.ok(txt(d.querySelector("[data-testid=cacp-summary]")).startsWith(`${cq.pts.length} 個群組：健康 ${c.healthy}、偏心可調回 ${c.offCenter}、變異過大 ${c.highVar}、雙重失控 ${c.both}`));
    }

    // 滑動視窗 Cpk：5 板與 10 板
    for (const win of [5, 10]) {
      if (win !== 5) await pick("滑動視窗板數", win);
      const ro = hook.calcRollingCpkByGroup(A.rows, A.boards, "volume", () => A.sp, win);
      const ch = await until(() => { const e = d.querySelector("[data-testid=roll-summary]"); return e && e.textContent.startsWith(`視窗 ${ro.windowSize} 板`) && e; }, "滑動 " + win);
      assert.ok(ch);
      assert.equal(Number(d.querySelector("[data-testid=roll-chart]").dataset.points), ro.pts.length);
      assert.equal(Number(d.querySelector("[data-testid=roll-chart]").dataset.red), ro.pts.filter((p) => p.cpk != null && p.cpk < 1).length);
    }
  } finally {
    dom.window.close();
    ref.window.close();
  }
});

test("第 3 批 問題偵測：越界板對照、散佈圖、失效模式比對、多視角診斷與參考值相同", async () => {
  const ref = refPage();
  const dom = await nextAtLevel1();
  const w = dom.window, d = w.document;
  const pick = async (label, value) => {
    const sel = d.querySelector(`select[aria-label='${label}']`);
    Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(sel, String(value));
    sel.dispatchEvent(new w.Event("change", { bubbles: true }));
    await until(() => d.querySelector(`select[aria-label='${label}']`).value === String(value), label);
  };
  const chips = (id) => [...d.querySelectorAll(`[data-testid=${id}] button`)].map((b) => b.textContent);
  try {
    const hook = ref.window.SPI_MODULES;
    await until(() => hook.S.runs && hook.S.runs.length === 2 && hook.S.A && hook.S.F && hook.S.F.meta, "範例狀態");
    const st = { ...hook.S, metric: "volume", group: "ALL", comp: null };
    const A = hook.analyze(st);

    // 2 單項分析：X̄ 與 P′ 越界板
    btn(d, "2 單項分析").click();
    await until(() => d.querySelector("[data-testid=overlap]"), "越界板對照");
    const xo = [...A.xOut];
    assert.deepEqual(chips("ov-both"), xo.filter((b) => A.pOut.has(b)));
    assert.deepEqual(chips("ov-x"), xo.filter((b) => !A.pOut.has(b)));
    assert.deepEqual(chips("ov-p"), [...A.pOut].filter((b) => !A.xOut.has(b)));

    // 4 關聯分析：散佈圖與失效模式
    btn(d, "4 關聯分析").click();
    const sc = await until(() => d.querySelector("[data-testid=scatter-ha-chart]"), "散佈圖");
    const hv = hook.S.rows.filter((r) => r.height != null && r.area != null), cl = hook.clsOf(st), sm = hook.scatterSample(hv, (r) => cl(r).length > 0, 1500);
    assert.equal(Number(sc.dataset.points), sm.ok.length + sm.bad.length, "散佈圖點數");
    const modes = hook.S.F.meta.modes;
    const act = modes.filter((m) => ["可能", "證據矛盾", "待確認"].includes(m.verdict));
    assert.deepEqual([...d.querySelectorAll("[data-testid=fm] details.fm")].map((e) => e.dataset.verdict), Array.from(act, (m) => m.verdict), "失效模式判定（參考值的陣列來自另一個 realm，先轉成本地陣列）");
    const none = modes.filter((m) => m.verdict === "未見跡象").map((m) => m.name.split("（")[0]);
    if (none.length) assert.ok(txt(d.querySelector("[data-testid=fm-rest]")).startsWith("未見跡象：" + none.join("、")));

    // 3 板與焊墊細節：多視角診斷（三種矩陣分組、刮刀方向分層）
    btn(d, "3 板與焊墊細節").click();
    await until(() => d.querySelector("[data-testid=diag-matrix]"), "多視角診斷");
    for (const by of ["comp", "group", "figure"]) {
      if (by !== "comp") await pick("矩陣分組", by);
      const M = hook.buildDiagnosticModel(st, { metric: "volume", matrixBy: by, boxBy: "group", factor: "pressure" });
      const sub = await until(() => { const e = d.querySelector("[data-testid=diag-matrix-sub]"); return e && e.textContent.startsWith(`${M.boards.length} 板 × ${M.entities.length} 個`) && e; }, "矩陣 " + by);
      assert.ok(sub);
      assert.equal(d.querySelectorAll("[data-testid=diag-matrix] tbody tr").length, Math.min(100, M.boards.length));
    }
    await pick("分層", "stroke");
    const Ms = hook.buildDiagnosticModel(st, { metric: "volume", matrixBy: "figure", boxBy: "stroke", factor: "pressure" });
    await until(() => Number(d.querySelector("[data-testid=diag-box-chart]").dataset.boxes) === Math.min(25, Ms.box.length), "刮刀方向分層");
    assert.match(txt(d.querySelector("[data-testid=diag-box]")), new RegExp(`排除 ${Ms.missingBox} 筆`));
    assert.match(txt(d.querySelector("[data-testid=diag-factor-sub]")), new RegExp(`排除缺值 ${Ms.missingFactor} 筆`));
  } finally {
    dom.window.close();
    ref.window.close();
  }
});

test("第 4 批 製程跡象：面積比、靶心、剖面、刮刀、擦拭、對位、LISA、關係圖、形貌、停線與統計異常點與參考值相同", async () => {
  const ref = refPage();
  const dom = await nextAtLevel1();
  const w = dom.window, d = w.document;
  const q = (id) => d.querySelector(`[data-testid=${id}]`);
  const pick = async (label, value) => {
    const sel = d.querySelector(`select[aria-label='${label}']`);
    Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(sel, String(value));
    sel.dispatchEvent(new w.Event("change", { bubbles: true }));
    await until(() => d.querySelector(`select[aria-label='${label}']`).value === String(value), label);
  };
  try {
    const hook = ref.window.SPI_MODULES;
    await until(() => hook.S.runs && hook.S.runs.length === 2 && hook.S.A && hook.S.F && hook.S.F.meta, "範例狀態");
    const st = { ...hook.S, metric: "volume", group: "ALL", comp: null };
    const A = hook.analyze(st);
    hook.S.A = A;

    btn(d, "4 關聯分析").click();
    await until(() => q("ar"), "製程跡象");

    // 面積比：群組表的判讀與凍結的判讀相同；圖上只畫有真實開孔尺寸的焊墊
    const V = hook.advAnalyze(st, A);
    assert.equal(Number(q("ar-chart").dataset.points), V.arPads.filter((p) => !p.assumed).length, "面積比點數");
    const cRows = CLASSIC.arGroups;
    const nRows = [...d.querySelectorAll("[data-testid=ar-groups] tbody tr")];
    assert.equal(nRows.length, cRows.length);
    nRows.forEach((tr, i) => {
      const n = tr.lastElementChild, [group, level, note] = cRows[i];
      assert.equal(tr.querySelector("th").textContent, group, "群組名");
      assert.equal(n.querySelector(".pill").textContent, level, "判讀");
      assert.equal(n.querySelector(".small").textContent, note, "說明");
    });

    // 開孔方向：範例沒有開孔尺寸，兩邊都說不適用
    const o = hook.calcApertureOrientation(A.rows, A.m, st.sqDir === "X" ? "X" : "Y", { stencilUm: st.stencil || 120 });
    assert.equal(o.insufficient, true);
    assert.equal(txt(q("orient-na")).replace(/^不適用\s*/, ""), "無同一群組內兩種開孔方向都有的焊墊（或缺少開孔長寬尺寸），無法在扣除群組差異後分析方向效應"); // B10：UI 走群組內口徑，reason 與 lib 直呼不同

    // 靶心：n、質心或前後行程質心差
    const b = hook.calcOffsetEllipse(A.rows, st.specs);
    assert.match(txt(q("bull")), new RegExp(`n = ${b.n}`));
    const bs = txt(q("bull-summary"));
    if (b.strokeSplit && b.strokeSplit.valid) assert.ok(bs.startsWith(`前、後行程的質心相差 ${fmt(b.strokeSplit.backlashUm, 1)} µm`), bs);
    else assert.ok(bs.startsWith(`質心 (${fmt(b.overall.mx, 1)}, ${fmt(b.overall.my, 1)}) µm`), bs);

    // 板面剖面：10 區帶、斜率與 p 值
    const pr = hook.calcBoardProfileXY(A.rows, A.m, { bins: 10 });
    assert.equal(Number(q("prof-x").dataset.points), pr.xAxis.bins.length);
    assert.equal(Number(q("prof-y").dataset.points), pr.yAxis.bins.length);
    assert.match(txt(q("prof-summary")), new RegExp(`X 斜率 ${pr.xAxis.slopePer100mm >= 0 ? "\\+" : ""}${fmt(pr.xAxis.slopePer100mm, 2).replace("-", "\\-")}`));
    await pick("區帶數", 15);
    const pr15 = hook.calcBoardProfileXY(A.rows, A.m, { bins: 15 });
    await until(() => Number(q("prof-x").dataset.points) === pr15.xAxis.bins.length, "15 區帶");

    // 刮刀前後與擦拭週期：與凍結的 t 值、擦拭說明相同
    const tOf = (s) => (s.match(/t = (-?[\d.,]+)/) || [])[1];
    assert.equal(tOf(txt(q("stroke-summary"))), tOf(CLASSIC.strokeTxt));
    assert.equal(txt(q("wipe-summary")), CLASSIC.wipeSub.replace(/^每 \d+ 片擦拭 · /, ""));
    assert.equal(Number(q("wipe-chart").dataset.bars), V.wipe.rows.length);

    // 對位分解：每板一列，判讀標籤數相同；點選板後畫該板的偏移向量
    const cAl = CLASSIC.alignWarn;
    const nAl = [...d.querySelectorAll("[data-testid=align-tbl] tbody tr")];
    assert.equal(nAl.length, cAl.length);
    nAl.forEach((tr, i) => assert.equal([...tr.querySelectorAll(".pill.warn")].length, cAl[i], "對位判讀 " + i));
    const pickB = V.align[3].board;
    btn(d, pickB).click();
    await until(() => txt(q("align-summary")).startsWith(pickB + " "), "選板");
    const rs = hook.S.rows.filter((r) => r.board === pickB && r.offx != null && r.offy != null && hook.realXY(r));
    assert.equal(Number(q("align-vec").dataset.points), rs.length);

    // LISA
    const sa = A.spatialAutocorr;
    assert.equal(sa.valid, true);
    assert.equal(Number(q("lisa-chart").dataset.points), sa.lisa.length);
    assert.match(txt(q("lisa-summary")), new RegExp(`Moran's I = ${sa.moranI} · Z = ${sa.zScore}.*熱點 ${sa.counts.HH} 處 · 冷點 ${sa.counts.LL} 處 · 空間離群 ${sa.counts.LH + sa.counts.HL} 處`));

    // 關係圖：三種圖型的說明與凍結的判讀相同
    for (const k of ["specScatter", "parallel", "radar"]) {
      if (k !== "specScatter") await pick("圖型", k);
      const want = CLASSIC.relChart[k];
      await until(() => txt(q("rel-summary")) === want, "關係圖 " + k + "：" + want);
    }
    assert.equal(Number(q("rel-chart").dataset.series), 5);

    // 形貌與停線：範例沒有這些欄位，兩邊都說不適用
    assert.ok(txt(q("morph-na")).includes("此資料未包含 3D 形貌特徵欄位"));
    const pd = A.pauseDecay || hook.analyzePauseDecay(hook.S.rows, 15);
    assert.ok(txt(q("pause-na")).endsWith(pd.reason || "無足夠時間戳記資料"));

    // 3 板與焊墊細節：統計異常點清單與不良矩陣
    btn(d, "3 板與焊墊細節").click();
    await until(() => q("stats"), "統計異常點");
    const data = hook.buildStatsData(hook.S), pfm = hook.passFailMatrix(hook.S);
    assert.match(txt(q("stats")), new RegExp(`共 ${data.length} 個`));
    assert.equal(d.querySelectorAll("[data-testid=stats-tbl] tbody tr").length, Math.min(100, data.length));
    assert.ok(d.querySelectorAll("[data-testid=pfm-tbl] tbody tr").length > 0);
    assert.match(txt(q("diag-matrix-sub")), new RegExp(`全板不良率 ${(pfm.overallRate * 100).toFixed(2)}%（${pfm.totalD} / ${pfm.totalN}）`));
  } finally {
    dom.window.close();
    ref.window.close();
  }
});

test("第 5a 批 改善與實驗：開孔建議、閉環補償、SPI×AOI、DOE、GR&R 與參考值相同", async () => {
  const ref = refPage();
  const dom = await nextAtLevel1();
  const w = dom.window, d = w.document;
  const q = (id) => d.querySelector(`[data-testid=${id}]`);
  const inCard = (id, label) => [...q(id).querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(label));
  const tab = (label) => [...d.querySelectorAll("[role=tab]")].find((b) => b.textContent.trim() === label);
  try {
    const hook = ref.window.SPI_MODULES;
    await until(() => hook.S.runs && hook.S.runs.length === 2 && hook.S.A && hook.S.F && hook.S.F.meta, "範例狀態");
    btn(d, "比較與報告").click();
    (await until(() => tab("開孔建議"), "開孔建議分頁")).click();
    await until(() => q("dfm-tbl"), "開孔建議表");

    // 開孔建議：群組順序、風險等級與分數、建議動作與凍結的判讀相同
    const cRows = CLASSIC.dfm.rows;
    const nRows = [...d.querySelectorAll("[data-testid=dfm-tbl] tbody tr")];
    assert.equal(nRows.length, cRows.length);
    nRows.forEach((tr, i) => {
      const c = cRows[i];
      assert.equal(tr.querySelector("th").textContent, c.group, "群組 " + i);
      assert.equal(tr.querySelector(".pill").textContent.replace(/\s+/g, " "), c.risk, "風險 " + i);
      assert.deepEqual([...tr.querySelectorAll("ul.acts b")].map((b) => b.textContent), c.acts, "建議 " + i);
    });
    assert.equal(Number(q("dfm-chart").dataset.bars), cRows.length);
    assert.ok(txt(q("dfm-sub")).endsWith(CLASSIC.dfm.sub), "說明列");
    const PF = hook.S.F.filter((x) => x.cat === "焊墊位置");
    if (PF.length) assert.equal(q("dfm-pads").querySelectorAll("li").length, PF.length);
    else assert.match(txt(q("dfm-pads")), /沒有長期偏離/);
    // 閉環補償
    const pc = (hook.S.A && hook.S.A.printerCorr) || hook.calcPrinterCorrection(hook.S.rows);
    if (pc && pc.valid) {
      assert.match(txt(q("pc-kpi")), new RegExp(`ΔX 補償量${pc.correction.offsetX_um > 0 ? "\\+" : ""}${pc.correction.offsetX_um} µm`));
      assert.match(txt(q("pc")), new RegExp(`評估板別：${pc.evaluatedBoards.join("、")}`));
    } else assert.ok(q("pc-na"));

    // 實驗驗證：AOI 範例
    tab("實驗驗證").click();
    await until(() => q("aoi"), "AOI 卡");
    assert.match(txt(q("lab-scope")), /全板分析，不隨元件範圍變動/, "實驗驗證要註明全板計算");
    assert.ok(q("aoi-none"));
    inCard("aoi", "載入範例").click();
    await until(() => q("aoi-state"), "AOI 結果");
    const aoi = hook.parseAOI(hook.sampleAOI(hook.S)), ac = hook.aoiCorr(hook.S, aoi, "volume", 10);
    assert.equal(txt(q("aoi-state")), `已載入 ${aoi.length.toLocaleString("zh-Hant")} 筆（AOI ${ac.boardsAOI} 片板）· 對上 SPI：${ac.boardsMatched} 片板、${ac.padsMatched} 個焊墊`);
    assert.equal(Number(q("aoi-chart").dataset.bars), ac.bins.length);
    assert.match(txt(q("aoi-win")), new RegExp(ac.win ? `${ac.win[0]}–${ac.win[1]}` : "—"));
    assert.match(txt(q("aoi-fact")), new RegExp(`平均 ${fmt(ac.ngMean, 1)} .*良品 ${fmt(ac.okMean, 1)}`));

    // GR&R 範例：公差取回合的體積規格
    inCard("grr", "載入範例").click();
    await until(() => q("grr-tv"), "GR&R 結果");
    const G = hook.parseGRR(hook.sampleGRR(hook.S)), sp = hook.S.specs.volume, tol = sp.usl - sp.lsl;
    const R = hook.grrAnalyze(G.rows, "volume", tol);
    assert.match(txt(q("grr-tv")), new RegExp(`${fmt(R.pctTV, 1)}%`));
    assert.match(txt(q("grr-tol")), new RegExp(`${fmt(R.pctTol, 1)}%`));
    assert.match(txt(q("grr-ndc")), new RegExp(`可區分類別 ndc${R.ndc}`));
    assert.equal(txt(q("grr-state")).split(" · ")[0], `${R.a} 個焊墊 × ${R.b} 位操作員 × ${R.n} 次`);

    // DOE：範例回合沒有印刷參數；加入 DOE 範例回合後與同一組函式相同
    assert.ok(q("doe-none"));
    inCard("doe", "加入 DOE 範例回合").click();
    await until(() => q("doe-eff"), "DOE 結果");
    const D = hook.doeAnalyze({ ...hook.S, rows: hook.sampleData({ variant: "DOE" }) }, "vol");
    const effRows = [...d.querySelectorAll("[data-testid=doe-eff] tbody tr")];
    assert.equal(effRows.length, D.eff.length);
    effRows.forEach((tr, i) => {
      const p = D.eff[i].p;
      assert.equal(tr.children[4].textContent, p < 0.001 ? "< 0.001" : fmt(p, 3), "p " + i);
      assert.equal(tr.children[3].textContent, (D.eff[i].effect > 0 ? "+" : "") + fmt(D.eff[i].effect, 2));
    });
    assert.equal(d.querySelectorAll("[data-testid=doe-combos] tbody tr").length, D.combos.length);
    assert.match(txt(q("doe-best")), new RegExp(`體積 ${fmt(D.combos[0].vol, 1)}%、CV ${fmt(D.combos[0].cv, 1)}%`));
    if (D.interaction && !D.interaction.insufficient) {
      const interCharts = [...d.querySelectorAll('svg[data-testid^="doe-inter-chart-"]')];
      assert.equal(interCharts.length, D.interaction.pairs.length);
      assert.equal(new Set(interCharts.map((el) => el.dataset.testid)).size, interCharts.length, "DOE 交互圖 testid 不得重複");
    }
  } finally {
    dom.window.close();
    ref.window.close();
  }
});

// 攔下瀏覽器下載：記錄檔名與內容（Blob 換成 Node 的，才讀得到內容）
function captureDownloads(w) {
  const got = [];
  w.Blob = Blob;
  if (!w.TextEncoder) w.TextEncoder = TextEncoder; // jsdom 沒有；試算表檔要用
  w.URL.createObjectURL = (b) => { got.push({ blob: b }); return "blob:test"; };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () { const g = got[got.length - 1]; if (g && !g.name) g.name = this.download; };
  return got;
}
const TIME = /\d{4}[-/]\d{1,2}[-/]\d{1,2}[ T]\d{1,2}:\d{2}(:\d{2})?/g;
async function body(g) {
  const u8 = new Uint8Array(await g.blob.arrayBuffer());
  return /\.xlsx$/.test(g.name) ? Buffer.from(u8).toString("latin1") : new TextDecoder().decode(u8).replace(TIME, "（時間）");
}

test("第 5b 批 匯出：11 種檔案的檔名與內容和共用匯出函式相同", async () => {
  const ref = refPage();
  const dom = await nextAtLevel1();
  const w = dom.window, d = w.document;
  const tab = (label) => [...d.querySelectorAll("[role=tab]")].find((b) => b.textContent.trim() === label);
  try {
    const hook = ref.window.SPI_MODULES;
    await until(() => hook.S.runs && hook.S.runs.length === 2 && hook.S.A && hook.S.F && hook.S.F.meta, "範例狀態");
    const cGot = captureDownloads(ref.window), nGot = captureDownloads(w);

    btn(d, "比較與報告").click();
    (await until(() => tab("匯出與分享"), "匯出與分享分頁")).click();
    await until(() => d.querySelector("[data-testid=exp-rep-md]"), "匯出清單");
    assert.ok(d.querySelector("[data-testid=share]"), "分享連結區");

    // 參考檔：同一個範圍直接呼叫共用的匯出函式，再走同一個下載函式（檔名、類型與內容都要相同）
    const [ra, rb] = hook.S.runs, stOf = (r) => ({ ...hook.S, ...JSON.parse(JSON.stringify(r.cfg)), rows: r.rows, metrics: r.metrics });
    const FA = hook.detectIssues(stOf(ra)), FB = hook.detectIssues(stOf(rb)), R = hook.compareRuns(stOf(ra), stOf(rb), "volume");
    const refFile = {
      "rep-md": () => hook.reportMdFile(null, ra.name), "iss-xlsx": hook.issuesXlsxFile, "iss-csv": hook.issuesCsvFile, "iss-md": hook.issuesMdFile,
      "stats-csv": hook.statsCsvFile, "board-csv": () => hook.boardStatsCsvFile(null), "def-csv": hook.defectPadsCsvFile,
      "dfm-csv": () => hook.dfmCsvFile(hook.dfmTable(hook.S)), "dfm-md": () => hook.dfmMdFile(ra.name, hook.dfmTable(hook.S)),
      "cmp-md": () => hook.compareMdFile({ ra, rb, R, FA, FB }, "volume"), "correction-json": hook.correctionJsonFile,
    };
    const refRun = Object.fromEntries(Object.entries(refFile).map(([k, fn]) => [k, async () => { const x = await fn(); hook.browserDownload(x.filename, x.data); }]));
    const kinds = Object.keys(refRun);
    for (const k of kinds) assert.ok(d.querySelector(`[data-testid=exp-${k}]`), k + " 有按鈕");
    for (const k of kinds) {
      const n0 = cGot.length, m0 = nGot.length;
      await refRun[k]();
      const c = await until(() => cGot.length > n0 && cGot[cGot.length - 1].name && cGot[cGot.length - 1], "參考檔 " + k);
      (await until(() => { const b = d.querySelector(`[data-testid=exp-${k}]`); return b && !b.disabled && b; }, k + " 按鈕可按")).click();
      const n = await until(() => nGot.length > m0 && nGot[nGot.length - 1].name && nGot[nGot.length - 1], "新版面 " + k).catch((e) => { throw new Error(e.message + "（" + d.querySelector("[data-testid=exp-msg]").textContent + "）"); });
      assert.equal(n.name, c.name, k + " 檔名");
      assert.equal(n.blob.type, c.blob.type, k + " 檔案類型");
      if (process.env.DUMP_EXPORTS && (await body(n)) !== (await body(c))) { fs.writeFileSync("/tmp/n-" + c.name, await body(n)); fs.writeFileSync("/tmp/c-" + c.name, await body(c)); continue; }
      assert.equal(await body(n), await body(c), k + " 內容");
      await until(() => /^已開始下載 /.test(d.querySelector("[data-testid=exp-msg]").textContent), k + " 完成訊息");
    }
    // 內容不是空的：報告有判定
    assert.match(await body(nGot.find((g) => /report/.test(g.name))), /整體判定：/);

    // 元件群組範圍：隨範圍的檔案要和同一群組的參考檔相同，且和全部元件時不同
    const G = "U2 BGA";
    const allIss = await body(nGot.find((g) => g.name === "spi-issues.csv"));
    hook.S.group = G; hook.S.comp = null; hook.refresh();
    const sel = d.querySelector(".scope select");
    Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, "value").set.call(sel, G);
    sel.dispatchEvent(new w.Event("change", { bubbles: true }));
    await until(() => /U2 BGA/.test(d.querySelector(".scope .now").textContent), "新版面範圍");
    for (const k of ["iss-csv", "stats-csv", "board-csv", "def-csv", "rep-md"]) {
      const n0 = cGot.length, m0 = nGot.length;
      await refRun[k]();
      const c = await until(() => cGot.length > n0 && cGot[cGot.length - 1].name && cGot[cGot.length - 1], "參考檔範圍 " + k);
      (await until(() => { const b = d.querySelector(`[data-testid=exp-${k}]`); return b && !b.disabled && b; }, k + " 按鈕可按")).click();
      const n = await until(() => nGot.length > m0 && nGot[nGot.length - 1].name && nGot[nGot.length - 1], "新版面範圍 " + k);
      assert.equal(await body(n), await body(c), k + " 範圍內容");
      if (k === "iss-csv") assert.notEqual(await body(n), allIss, "範圍改變後問題清單跟著變");
      await until(() => /^已開始下載 /.test(d.querySelector("[data-testid=exp-msg]").textContent), k + " 完成訊息");
    }
  } finally {
    dom.window.close();
    ref.window.close();
  }
});

test("第 5c 批 3D 錫膏模擬：先看全部板的地形，單片時預設最差板；不良清單、讀值與本板 vs 全體和參考值相同；沒有 WebGL 時照實說明", async () => {
  const ref = refPage();
  const dom = await nextAtLevel1();
  const w = dom.window, d = w.document;
  const q = (id) => d.querySelector(`[data-testid=${id}]`);
  const seg = (g, t) => [...d.querySelectorAll(`[data-testid=sim3d] [role=group][aria-label="${g}"] button`)].find((b) => b.textContent.startsWith(t));
  const num = (s) => Number(s.replace("+", ""));
  try {
    const hook = ref.window.SPI_MODULES;
    await until(() => hook.S.runs && hook.S.runs.length === 2 && hook.S.A && hook.S.F && hook.S.F.meta, "範例狀態");
    btn(d, "3D 錫膏模擬").click();
    // jsdom 沒有 WebGL：要說明原因，讀值與清單照常顯示
    await until(() => d.querySelector("#view3d") && /無法啟用 WebGL/.test(d.querySelector("#view3d").textContent), "沒有 WebGL 的說明", 15000).catch((e) => { throw new Error(e.message + "：" + d.body.textContent.slice(0, 300)); });
    const rows = hook.S.rows, boards = [...new Set(rows.map((r) => r.board))], mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
    // 預設：全部板的平均，和同封裝比
    assert.equal(seg("檢視", "全板地形").getAttribute("aria-pressed"), "true");
    assert.ok(seg("資料", `全部 ${boards.length} 片平均`).getAttribute("aria-pressed") === "true");
    assert.match(d.querySelector("#view3d").textContent, /依量測值模擬，非掃描影像/);
    const compMean = (c, k, f = () => true) => mean(rows.filter((r) => (r.comp || r.pad) === c && f(r) && r[k] != null).map((r) => r[k]));
    const top = [...q("sim3d-top").querySelectorAll("tbody tr")];
    assert.ok(top.length > 3);
    let prev = Infinity;
    for (const tr of top) {
      const c = tr.children[0].textContent, g = tr.children[4].textContent, peers = [...new Set(rows.filter((r) => r.group === g).map((r) => r.comp || r.pad))];
      const v = compMean(c, "volume"), p = mean(peers.map((x) => compMean(x, "volume")));
      assert.ok(peers.length >= 5, "同封裝不到 5 顆不比較");
      assert.equal(tr.children[2].textContent, fmt(v, 1), c + " 平均"); assert.equal(tr.children[3].textContent, fmt(p, 1), c + " 同封裝平均");
      assert.ok(Math.abs(num(tr.children[1].textContent) - (v - p)) < 0.051, c + " 差");
      assert.ok(Math.abs(v - p) <= prev + 1e-9, "差最多的排前面"); prev = Math.abs(v - p);
    }
    // 零件特寫：三個項目、各焊墊最低到最高、逐板走勢；切到「3 板與焊墊細節」位置圖選到同一個焊墊
    const c0 = top[0].children[0].textContent;
    top[0].querySelector("button").click();
    const st = await until(() => q("sim3d-stats"), "零件特寫");
    [["volume", 0], ["height", 1], ["area", 2]].forEach(([k, i]) => assert.equal(st.querySelectorAll("tbody tr")[i].children[1].textContent, fmt(compMean(c0, k), 1), c0 + " " + k));
    const lines = [...q("sim3d-ranges").querySelectorAll("[data-pad]")], pads = [...new Set(rows.filter((r) => (r.comp || r.pad) === c0).map((r) => r.pad))];
    assert.deepEqual(lines.map((g) => g.dataset.pad).sort(), pads.sort());
    for (const g of lines) { const v = rows.filter((r) => r.pad === g.dataset.pad).map((r) => r.volume); assert.equal(g.getAttribute("aria-label"), `${g.dataset.pad} 平均 ${fmt(mean(v), 1)}，最低 ${fmt(Math.min(...v), 1)}，最高 ${fmt(Math.max(...v), 1)}`); }
    assert.equal(Number(q("sim3d-trend").dataset.points), boards.length);
    const pickedPad = lines[0].dataset.pad;
    lines[0].dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
    btn(d, "3 板與焊墊細節").click();
    const same = await until(() => q("pad") && q("pad").textContent.includes(pickedPad) && q("pad"), "位置圖選到同一個焊墊");
    assert.ok(same.querySelector("[data-metric=volume]").textContent.includes(fmt(mean(rows.filter((r) => r.pad === pickedPad).map((r) => r.volume)), 1)), "2D 與 3D 的數值相同");
    // 反過來：點位置圖的另一個焊墊後切回 3D，3D 換成那顆零件與焊墊
    const other = [...d.querySelectorAll("[data-testid=bmap] .spot")].find((e) => { const k = e.getAttribute("data-key"); return k && !pads.includes(k); });
    if (other) {
      const k = other.getAttribute("data-key");
      other.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
      await until(() => q("pad") && q("pad").textContent.includes(k), "2D 選到另一個焊墊");
      q("detail-open-3d").click();
      await until(() => [...d.querySelectorAll("[data-testid=sim3d-ranges] [data-pad][aria-pressed=true]")].some((g) => g.dataset.pad === k), "3D 選到位置圖的焊墊");
    } else {
      q("detail-open-3d").click();
      await until(() => d.querySelector("#view3d"), "回到 3D 頁");
    }

    // 焊墊錫膏＋單片：預設最差板
    seg("檢視", "焊墊錫膏").click();
    (await until(() => seg("資料", "單片"), "單片")).click();
    const sel = await until(() => { const s = d.querySelector("select[aria-label='3D 模擬的板']"); return s && s.options.length && s.value && s; }, "板選單");
    const board = sel.value;
    assert.equal(board, hook.S.A.worst.board, "預設最差板（與參考值相同）");
    await until(() => q("sim3d-def-n") && q("sim3d-def-n").textContent.startsWith(board), "單片不良清單");
    const list = [...q("sim3d-def").querySelectorAll("tbody tr")].map((tr) => tr.children[0].textContent.trim());
    const codes = hook.clsOf(hook.S), bad = [...rows].filter((r) => r.board === board && codes(r).length);
    assert.ok(bad.length > 0, "最差板要有不良");
    assert.deepEqual([...list].sort(), [...bad].map((r) => r.pad).sort(), "本板不良焊墊與參考值相同");
    assert.equal(q("sim3d-def-n").textContent, `${board} · ${bad.length} 處`);
    assert.match(d.querySelector("#view3d").textContent, /高度放大 20 倍/);
    for (const t of ["規格內", "高度或偏移超出規格", "少錫、多錫、面積不足或過大（連錫風險）"]) assert.ok(q("sim3d-legend").textContent.includes(t), "圖例：" + t);
    // 點清單第一個（最嚴重）的焊墊：讀值與量測列相同；頂面形狀沒有資料要寫明
    const first = bad.find((r) => r.pad === list[0]), hard = (r) => codes(r).some((c) => ["INS", "EXC", "BRG"].includes(c)), off = (r) => Math.abs(r.volume - 100);
    for (const r of bad) assert.ok(hard(first) > hard(r) || (hard(first) === hard(r) && off(first) >= off(r)), "嚴重的排前面");
    q("sim3d-def").querySelector("tbody button").click();
    const read = await until(() => q("sim3d-read") && q("sim3d-read").textContent.includes(first.pad) && q("sim3d-read"), "量測值");
    assert.ok(read.textContent.includes(fmt(first.volume, 1) + "%") && read.textContent.includes(fmt(first.height, 1) + " µm"), "讀值等於量測值：" + read.textContent);
    assert.match(q("sim3d-profile").textContent, /頂面形狀沒有資料，畫成平頂/);
    // 本板 vs 全體：各群組全體與本板平均
    const m = hook.S.A.m, G = [...new Set(hook.S.rows.map((r) => r.group))];
    const avg = (f) => { const v = hook.S.rows.filter((r) => f(r) && r[m] != null).map((r) => r[m]); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const trs = [...q("sim3d-cmp").querySelectorAll("tbody tr")];
    assert.deepEqual(trs.map((tr) => tr.querySelector("th").textContent), G);
    trs.forEach((tr, i) => {
      assert.equal(tr.children[1].textContent, fmt(avg((r) => r.group === G[i]), 1), G[i] + " 全體");
      assert.equal(tr.children[2].textContent, fmt(avg((r) => r.group === G[i] && r.board === board), 1), G[i] + " 本板");
    });
  } finally {
    dom.window.close();
    ref.window.close();
  }
});

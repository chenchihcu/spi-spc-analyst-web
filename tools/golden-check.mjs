// 固定驗證資料核對：用正式的匯入與計算路徑（src/next/engine.mjs）讀使用者指定的量測紀錄與座標檔，
// 逐項比對獨立計算（Python，不使用本專案程式）的核對值。不相符或讀不到資料都以非零碼結束，不當作通過。
//
// 本 repo 是公開的：原始檔與核對值只放在私人 repo（tests/golden-data.lock.json 只記雜湊），這裡不得出現資料內容。
// 在 GitHub Actions 裡只印「哪一項不符、幾處」；數值、位號與群組名稱只在本機輸出。
//
// 用法：npm run golden:check［-- --dir <私人 repo 的資料夾>］［-- --public］
// 資料夾順序：--dir → 環境變數 SPI_GOLDEN_DIR → 與本 repo 同層的私人 repo。
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/** 浮點容許誤差：只容許不同加總順序與特殊函數近似的誤差，不容許任何看得見的數值差異 */
export const TOL = 1e-8;

/** 比對器：item 是可公開的項目名稱；where、數值屬於資料內容，只在非公開模式輸出 */
export function comparer() {
  const items = new Map();
  const at = (item) => items.get(item) || items.set(item, { checked: 0, fails: [] }).get(item);
  const eq = (item, where, got, want, tol = TOL) => {
    const it = at(item);
    it.checked++;
    if (typeof want === "number" && !Number.isInteger(want)) {
      if (typeof got === "number" && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want))) return;
    } else if (typeof want === "number" && typeof got === "number" && Number.isFinite(got)) {
      if (Math.abs(got - want) <= tol * Math.max(1, Math.abs(want))) return;
    } else if (want === null ? got == null || Number.isNaN(got) : got === want) return;
    it.fails.push({ where, got, want });
  };
  const list = (item, where, got, want) => {
    eq(item, `${where} 筆數`, got.length, want.length);
    want.forEach((w, i) => eq(item, `${where}[${i + 1}]`, got[i], w));
  };
  return { items, eq, list };
}

/** 結果文字。pub＝公開紀錄用，只列項目與不符處數。
 *  known＝鎖檔列出的已知不符（程式錯、等待修正的項目名稱）：仍不符時照實列出但不擋；
 *  已經相符或根本沒核對到時反而失敗，逼修正的 PR 把它從鎖檔移除，之後就是一般必須相符的項目。 */
export function report(items, pub, known = []) {
  const out = [], isKnown = new Set(known), n = [...items.values()].reduce((s, v) => s + v.checked, 0);
  if (!n) return { ok: false, text: "未驗證：沒有比對到任何數值" };
  const stale = known.filter((k) => !items.get(k)?.fails.length);
  if (stale.length) return { ok: false, text: `已知不符的項目現在已相符或未核對到，請從 tests/golden-data.lock.json 的 knownMismatch 移除：${stale.join("、")}` };
  const bad = [...items].filter(([k, v]) => v.fails.length && !isKnown.has(k));
  const note = known.length ? `\n已知不符（程式算錯、等待修正，不是通過）：${known.join("、")}` : "";
  if (!bad.length) return { ok: true, text: `相符：${items.size - known.length} 個項目、${n - known.reduce((s, k) => s + items.get(k).checked, 0)} 個數值與獨立計算的核對值一致${note}` };
  out.push(`不相符：${bad.length}／${items.size} 個項目`);
  for (const [k, v] of bad) {
    out.push(`- ${k}：${v.fails.length}／${v.checked} 處不符`);
    if (pub) continue;
    for (const f of v.fails.slice(0, 10)) {
      const d = typeof f.got === "number" && typeof f.want === "number" ? `，差 ${f.got - f.want}` : "";
      out.push(`    ${f.where}：程式 ${f.got}，核對值 ${f.want}${d}`);
    }
    if (v.fails.length > 10) out.push(`    另 ${v.fails.length - 10} 處`);
  }
  out.push(pub ? "數值差異請在本機執行 npm run golden:check 查看（本 repo 公開，紀錄不印資料內容）。" : "核對值只有使用者同意後才能更改；先查明是哪一邊錯。");
  return { ok: false, text: out.join("\n") + note };
}

const sha = (b) => createHash("sha256").update(b).digest("hex");

/** 讀資料夾並逐檔核對雜湊；缺檔或雜湊不符時拋出（訊息不含檔名與內容）。
 *  鎖檔記 manifest 與核對值的雜湊；兩個原始檔的檔名與雜湊寫在 manifest（私人 repo），因此四個檔案都被鎖住 */
export function loadGolden(dir, lock) {
  const read = (key, f, src) => {
    const p = join(dir, f.name);
    if (!existsSync(p)) throw new Error(`未驗證：找不到固定驗證資料「${key}」`);
    const b = readFileSync(p);
    if (sha(b) !== f.sha256) throw new Error(`未驗證：固定驗證資料「${key}」的雜湊與${src}不同`);
    return b;
  };
  const mk = (k) => read(k, lock.files[k], " tests/golden-data.lock.json ");
  const out = { manifest: mk("manifest"), baseline: mk("baseline") };
  if (lock.files.sim3d) out.sim3d = mk("sim3d");
  const raw = JSON.parse(out.manifest.toString("utf8")).files;
  for (const k of ["measure", "place"]) out[k] = read(k, raw[k], " manifest ");
  return out;
}

async function compute(files) {
  const { loadEngine } = await import(pathToFileURL(join(root, "tests", "_engine-bundle.mjs")).href);
  const core = await import(pathToFileURL(join(root, "src", "core", "core.mjs")).href);
  const E = await loadEngine();
  const man = JSON.parse(files.manifest.toString("utf8")), base = JSON.parse(files.baseline.toString("utf8"));
  const C = man.conditions, mName = man.files.measure.name, pName = man.files.place.name;
  const c = comparer(), { eq, list } = c;
  const u8 = (b) => new Uint8Array(b);

  // 1) 座標檔：兩面筆數、mm 換算
  const place = await E.placeFromRecord({ name: pName, unit: C.placeUnit, side: "BOTH" }, u8(files.place));
  eq("座標檔筆數", "全部", place.items.length, base.place.total);
  eq("座標檔筆數", "TOP", place.top, base.place.top);
  eq("座標檔筆數", "BOT", place.bot, base.place.bot);

  // 2) 量測檔：正式匯入路徑（雲端紀錄開啟並套用座標檔與料號規格）
  const sym = { lsl: -75, usl: 75, tgt: 0 };
  const chk = core.partSpecCheck({ schema: "spi-part-spec/1", part: "GOLDEN", stencilRef: C.stencilUm, specs: { volume: C.specs.volume, hpct: C.specs.hpct, area: C.specs.area, offx: sym, offy: sym }, groups: {}, note: "" });
  if (chk.error) throw new Error("驗證條件不能轉成料號規格：" + chk.error);
  const spec = { rec: { id: "golden", part: "GOLDEN" }, spec: chk.spec };
  const open = (side, withPlace) => E.runFromRecord({ name: mName, part: "GOLDEN", side, stencil: C.stencilUm }, u8(files.measure), { place: withPlace ? place : null, spec });
  const run = await open(C.side, true), B = base.import;
  const uniq = (k, rows = run.rows) => [...new Set(rows.map((r) => r[k]))];
  const boards = uniq("board");
  eq("匯入筆數", "量測筆數", run.rows.length, B.measurements);
  eq("匯入筆數", "板數", boards.length, B.boards);
  eq("匯入筆數", "焊墊數", uniq("pad").length, B.pads);
  eq("匯入筆數", "元件數", uniq("comp").length, B.components);
  list("匯入筆數", "板序", boards, Array.from({ length: B.boards }, (_, i) => "B" + String(i + 1).padStart(2, "0")));

  // 3) 機台判定：匯入時不進統計，只核對橫排轉直排後的計數
  const raw = await E.tableOf(mName, u8(files.measure));
  const { unpivotWide } = await import(pathToFileURL(join(root, "src", "domain", "measure-file.mjs")).href);
  const long = unpivotWide(raw, { side: C.side, place, stencil: C.stencilUm }).tab, iR = long.head.indexOf("Result"), iB = long.head.indexOf("Board");
  const cnt = {};
  for (const r of long.data) (cnt[r[iR]] ||= boards.map(() => 0))[boards.indexOf(r[iB])]++;
  list("機台判定計數", "種類", Object.keys(cnt).sort(), Object.keys(B.results).sort());
  for (const [k, n] of Object.entries(B.results)) {
    eq("機台判定計數", k, (cnt[k] || []).reduce((a, b) => a + b, 0), n);
    list("機台判定計數", k + " 逐板", cnt[k] || [], B.resultsByBoard[k]);
  }

  // 4) 位號 × 座標：面別選對與選錯
  const bot = await open("BOT", true);
  const pairs = [[run, base.place.asTOP, "選 TOP"], [bot, base.place.asBOT, "選 BOT"]];
  for (const [r, w, s] of pairs) {
    const has = uniq("comp", r.rows.filter((x) => Number.isFinite(x.componentX)));
    eq("位號與座標對應", s + " 對上", r.placeCheck.matched, w.matched);
    eq("位號與座標對應", s + " 對上（列）", has.length, w.matched);
    eq("位號與座標對應", s + " 對不上", r.placeCheck.unmatched, w.missing.length);
    eq("位號與座標對應", s + " 在另一面", r.placeCheck.otherSide, w.otherSide.length);
    list("位號與座標對應", s + " 對不上清單", uniq("comp", r.rows.filter((x) => !Number.isFinite(x.componentX))).sort(), w.missing);
  }
  const measured = new Set(uniq("comp"));
  list("位號與座標對應", "座標檔有、量測沒有", place.items.filter((p) => p.side === "TOP" && !measured.has(p.ref)).map((p) => p.ref).sort(), base.place.topNotMeasured);
  const rowOf = new Map(run.rows.map((r) => [r.comp, r]));
  for (const [ref, [x, y]] of Object.entries(base.place.xy)) {
    const r = rowOf.get(ref) || {};
    eq("元件座標（mm）", ref + " X", r.componentX, x);
    eq("元件座標（mm）", ref + " Y", r.componentY, y);
  }

  // 5) 統計：有座標檔時依封裝分群；沒有座標檔時依位號分群
  const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
  for (const [key, label, rn] of [["byPackage", "依封裝", run], ["byRefdes", "依位號", await open(C.side, false)]]) {
    for (const [m, w] of Object.entries(base.metrics[key])) {
      const t = `${label}・${{ volume: "體積", area: "面積", height: "高度", hpct: "高度 %" }[m]}`;
      const item = (chart) => E.computeItem(rn, FULL, { metric: m, chart, pad: chart === "imr" ? w.imr.pad : null });
      const x = item("xbars"), A = core.analyze({ ...core.S, ...rn.cfg, rows: rn.rows, metrics: rn.metrics, metric: m, chart: "xbars", heightUnit: rn.heightUnit, group: "ALL", comp: null, xrMode: "board", xrSize: 4 });
      eq(`${t}平均與標準差`, "筆數", x.dist.n, w.n);
      eq(`${t}平均與標準差`, "平均", x.dist.mean, w.mean);
      eq(`${t}平均與標準差`, "整體標準差", x.dist.sd, w.sdOverall);
      eq(`${t}平均與標準差`, "組內 σ", A.sigmaW, w.sigmaWithin);
      eq(`${t}平均與標準差`, "長期 σ", A.sigmaLT, w.sigmaLongTerm);
      eq(`${t}平均與標準差`, "偏態", x.dist.skew, w.skew);
      eq(`${t}平均與標準差`, "峰態", x.dist.kurt, w.kurt);
      eq(`${t}平均與標準差`, "η²", x.eta2, w.eta2);
      if (w.normality) {
        // 程式把尾端機率截在 1e-12，極端值讓 A² 有百萬分之幾的差異，不影響判定
        eq(`${t}常態統計量 A²`, "A²*", x.dist.adA, w.normality.a2, 1e-5);
        eq(`${t}常態判定`, "α = 0.05 是否拒絕常態", x.dist.adP < 0.05, w.normality.reject);
      }
      const bb = { n: "n", mean: "mean", sd: "sd", min: "min", q1: "q1", median: "med", q3: "q3", max: "max" };
      for (const [k, k2] of Object.entries(bb)) list(`${t}逐板統計`, k, A.byBoard.map((b) => b[k2]), w.byBoard[k]);
      const P = (p, k) => p.pts.map((q) => q[k]), rep = (v) => boards.map(() => v);
      eq(`${t} X̄-S 管制圖`, "X̄ 中心線", x.main.cl, w.xbar.cl);
      eq(`${t} X̄-S 管制圖`, "σ̂ 板平均", A.xs.sigmaBM, w.xbar.sigma);
      list(`${t} X̄-S 管制圖`, "X̄ 點", P(x.main, "v"), w.byBoard.mean);
      list(`${t} X̄-S 管制圖`, "X̄ 上限", P(x.main, "ucl"), rep(w.xbar.ucl));
      list(`${t} X̄-S 管制圖`, "X̄ 下限", P(x.main, "lcl"), rep(w.xbar.lcl));
      list(`${t} X̄-S 管制圖`, "超出界限的板", [...A.xOut].map((b) => boards.indexOf(b)).sort((a, b) => a - b), w.xbar.outside);
      for (const k of ["v", "cl", "ucl", "lcl"]) list(`${t} X̄-S 管制圖`, "S " + k, P(x.second, k), w.s[k]);
      const ew = item("ewma").main, cu = item("cusum").main, im = item("imr");
      for (const k of ["v", "ucl", "lcl"]) list(`${t} EWMA`, k, P(ew, k), w.ewma[k]);
      list(`${t} CUSUM`, "C+", P(cu, "v"), w.cusum.cPlus);
      list(`${t} CUSUM`, "C−", P(cu, "v2"), w.cusum.cMinus);
      list(`${t} I-MR`, "I 點", P(im.main, "v"), w.imr.v);
      eq(`${t} I-MR`, "中心線", im.main.cl, w.imr.cl);
      eq(`${t} I-MR`, "上限", im.main.pts[0].ucl, w.imr.ucl);
      eq(`${t} I-MR`, "下限", im.main.pts[0].lcl, w.imr.lcl);
      list(`${t} I-MR`, "MR 點", P(im.second, "v"), w.imr.mr);
      eq(`${t} I-MR`, "MR 平均", im.second.cl, w.imr.mrbar);
      eq(`${t} I-MR`, "MR 上限", im.second.pts[0].ucl, w.imr.mrUcl);
      for (const k of ["k", "cl", "rbar", "uclX", "lclX", "uclR", "lclR"]) eq(`${t} X̄-R`, k, A.xr[k], w.xbarR[k]);
      eq(`${t} X̄-R`, "σ̂", A.xr.sigmaHat, w.xbarR.sigma);
      list(`${t}直方圖`, "各組筆數", x.dist.bins.map((b) => b.count), w.hist.count);
      eq(`${t}直方圖`, "組距", x.dist.bins[0].hi - x.dist.bins[0].lo, w.hist.width);
      // 能力指標：逐群組
      const caps = new Map((A.cap.groups || []).map((g) => [g.g, g])), stat = new Map(A.groups.map((g) => [g.g, g]));
      list(`${t}分組結果`, "群組", [...stat.keys()].sort(), Object.keys(w.groups).sort());
      for (const [g, v] of Object.entries(w.groups)) {
        const s = stat.get(g) || {}, q = caps.get(g) || {};
        for (const k of ["n", "mean", "sd"]) eq(`${t}分組結果`, `${g} ${k}`, s[k], v[k]);
        for (const k of ["cp", "cpk", "pp", "ppk", "ppmObs", "ppmExp"]) if (k in v) eq(`${t}能力指標`, `${g} ${k}`, q[k], v[k]);
        if (v.cpk != null) {
          eq(`${t}能力指標`, `${g} Cpk 下信賴限`, q.ci?.[0], v.cpkLo);
          eq(`${t}能力指標`, `${g} Cpk 上信賴限`, q.ci?.[1], v.cpkHi);
        }
      }
      eq(`${t}能力指標`, "最差群組", x.cap.worst, w.worstGroup);
      eq(`${t}能力指標`, "全部實測 PPM", A.cap.ppmObsAll, w.ppmObsAll);
      eq(`${t}能力指標`, "全部預估 PPM", A.cap.ppmExpAll, w.ppmExpAll);
    }
    // 不良、柏拉圖、P′ 圖
    const D = base.defects, p = E.computeItem(rn, FULL, { metric: "volume", chart: "p" }).main, N = B.pads;
    list(`${label}・不良與 P′ 圖`, "逐板不良率 %", p.pts.map((q) => q.v), D.byBoard.map((d) => (d / N) * 100));
    eq(`${label}・不良與 P′ 圖`, "中心線 %", p.cl, D.p.cl * 100);
    eq(`${label}・不良與 P′ 圖`, "上限 %", p.pts[0].ucl, D.p.ucl * 100);
    eq(`${label}・不良與 P′ 圖`, "下限 %", p.pts[0].lcl, D.p.lcl * 100);
    const A = core.analyze({ ...core.S, ...rn.cfg, rows: rn.rows, metrics: rn.metrics, metric: "volume", heightUnit: rn.heightUnit, group: "ALL", comp: null });
    eq(`${label}・不良與 P′ 圖`, "不良列數", A.defRows.length, D.total);
    list(`${label}・不良與 P′ 圖`, "失效模式", Object.keys(A.pareto).sort(), Object.keys(D.pareto).sort());
    for (const [k, n] of Object.entries(D.pareto)) eq(`${label}・不良與 P′ 圖`, k, A.pareto[k], n);
  }

  // 6) 相關係數
  const rel = E.computeRelations(run, FULL, { metric: "volume" }).corr;
  for (const [k, v] of Object.entries(base.corr)) {
    const [a, b] = k.split("~");
    eq("量測項目相關係數", k, rel.m[rel.keys.indexOf(a)]?.[rel.keys.indexOf(b)], v);
  }
  for (const m of ["volume", "area", "height"]) {
    const A = core.analyze({ ...core.S, ...run.cfg, rows: run.rows, metrics: run.metrics, metric: m, heightUnit: run.heightUnit, group: "ALL", comp: null });
    eq("量測值與板面座標相關係數", m + " X", A.rX, base.corrXY[m + "~x"]);
    eq("量測值與板面座標相關係數", m + " Y", A.rY, base.corrXY[m + "~y"]);
  }

  // 7) 3D 錫膏模擬：畫出來的錫膏（底面積 × 高度）逐焊墊、逐板等於量測值；整顆零件的平均與範圍；體積對不上的焊墊
  if (!files.sim3d) throw new Error("未驗證：鎖檔沒有列出 3D 模擬的核對值");
  const W = JSON.parse(files.sim3d.toString("utf8")), { pasteShape } = await import(pathToFileURL(join(root, "src", "app", "sim3d.mts")).href);
  const paste = (it, v) => { const s = pasteShape(it, v); return (s.vol * 1000) / it.apArea; }; // 錫膏體積 ÷ 開孔面積，µm
  const sum = new Map(), bySum = [], M = E.sim3dView(run, FULL, { metric: "volume", board: boards[0], color: "judge" }).model;
  for (const b of boards) {
    const v = E.sim3dView(run, FULL, { metric: "volume", board: b, color: "judge" });
    let tot = 0;
    v.model.items.forEach((it, i) => {
      const val = v.vals[i], s = sum.get(it.key) || sum.set(it.key, { v: 0, h: 0, a: 0, ah: 0 }).get(it.key);
      for (const k of ["v", "h", "a"]) s[k] += val[k] / boards.length;
      if (it.kind === "pad") { const q = paste(it, val); s.ah += q / boards.length; tot += q; }
      else for (const r of val.rows) tot += (r.area * r.height) / 100;
    });
    bySum.push(tot);
  }
  const drawn = M.items.reduce((n, it) => n + (it.kind === "pad" ? 1 : it.n), 0), oddN = M.items.reduce((n, it) => n + (it.kind === "pad" ? (it.odd != null ? 1 : 0) : it.nOdd), 0);
  eq("3D 模擬：畫出的焊墊", "焊墊數", drawn, B.pads);
  eq("3D 模擬：體積對不上的焊墊", "焊墊數", oddN, W.oddPads);
  eq("3D 模擬：體積對不上的焊墊", "元件數", M.count.oddComps, W.oddComps);
  list("3D 模擬：逐板錫膏量", "面積 × 高度 合計", bySum, W.boardSum);
  for (const it of M.items) {
    const s = sum.get(it.key), w = it.kind === "pad" ? W.pads[it.key] : W.comps[it.key];
    if (!w) { eq("3D 模擬：畫出的焊墊", it.key, "不在核對值", "在核對值"); continue; }
    for (const k of ["v", "h", "a"]) eq("3D 模擬：各板平均", `${it.key} ${k}`, s[k], w[k]);
    if (it.kind === "pad") { eq("3D 模擬：錫膏體積＝面積 × 高度", it.key, s.ah, w.ah); eq("3D 模擬：體積對不上的焊墊", it.key, it.odd, w.odd); }
    else eq("3D 模擬：畫出的焊墊", it.key + " 焊墊數", it.n, w.n);
  }
  // 全板地形：全部板、一段板序、單片；每根柱子的平均、各板最低最高、同封裝平均與差值
  const compAt = new Map(M.comps.map((q, i) => [q.comp, i])), KM = { v: "volume", h: "height", a: "area" };
  eq("3D 地形：柱子數", "零件", M.comps.length, Object.keys(W.comps).length);
  for (const [name, w] of Object.entries(W.terrain)) {
    const use = boards.slice(w.from - 1, w.to), T = E.sim3dTerrain(run, FULL, { boards: use, metric: "volume", base: "peer" });
    for (const [ref, q] of Object.entries(w.comps)) {
      const col = T.cols[compAt.get(ref)];
      if (!col) { eq("3D 地形：柱子數", ref, "沒有柱子", "有柱子"); continue; }
      for (const k of ["v", "h", "a"]) {
        const s = col.stats[KM[k]];
        list(`3D 地形：${name}`, `${ref} ${KM[k]} 平均、最低、最高`, [s.mean, s.min, s.max], q[k].slice(0, 3));
        eq(`3D 地形：${name}`, `${ref} ${KM[k]} 同封裝平均`, s.peer, q[k][3]);
      }
      eq(`3D 地形：${name}`, `${ref} 柱高`, col.diff, q.v[3] == null ? null : q.v[0] - q.v[3]);
    }
  }
  // 零件特寫：每個焊墊的最低、最高
  for (const [ref] of Object.entries(W.comps)) for (const k of ["v", "h", "a"]) {
    const P = E.sim3dPart(run, FULL, { boards: null, comp: compAt.get(ref), metric: KM[k] });
    for (const q of P.pads) list("3D 特寫：各焊墊平均、最低、最高", `${q.pad} ${k}`, [q.mean, q.min, q.max], [W.pads[q.pad]?.[k], ...(W.pads[q.pad]?.[k + "R"] || [NaN, NaN])]);
    eq("3D 特寫：焊墊數", ref, P.pads.length, W.comps[ref].n);
  }
  return c.items;
}

async function main(argv) {
  const lock = JSON.parse(readFileSync(join(root, "tests", "golden-data.lock.json"), "utf8"));
  const i = argv.indexOf("--dir"), pub = argv.includes("--public") || process.env.GITHUB_ACTIONS === "true";
  const dir = resolve((i >= 0 && argv[i + 1]) || process.env.SPI_GOLDEN_DIR || join(root, "..", lock.repo.split("/")[1]));
  try {
    const { ok, text } = report(await compute(loadGolden(dir, lock)), pub, lock.knownMismatch);
    console.log("固定驗證資料核對 " + text);
    return ok ? 0 : 1;
  } catch (e) {
    // 公開紀錄不印例外內容：訊息可能帶位號或數值
    const known = /^未驗證/.test(e.message);
    console.error("固定驗證資料核對 " + (known ? e.message : pub ? "未驗證：核對途中發生錯誤，詳情請在本機執行 npm run golden:check" : "未驗證：" + e.stack));
    if (known) console.error(`資料在私人 repo ${lock.repo}；設定方式見 docs/golden-data-check.md。未驗證不等於通過。`);
    return 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(await main(process.argv.slice(2)));

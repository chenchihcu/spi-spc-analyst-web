/* render/advanced-data.mjs：「製程跡象」頁的資料整理（不碰 DOM）。
   現行版畫面（advanced.mjs）與新版面（next/engine.mjs）共用同一份，兩邊的數字與判讀文字因此一定相同。 */
import { METRICS, clsOf, f, inScopeS, matInvAndCond, relChartCollinearityReject, relChartDuplicateReason, scatterDisplayDisclosure, specTgtFallback } from "../core/core.mjs";

/** 單一焊墊的面積比判讀：ng 風險、warn 注意、ok 正常 */
function arPadLevel(p, vTgt) {
  return p.ar < .66 || p.asp < 1.5 ? "ng" : p.ar < .8 || p.te < vTgt * .9 || p.cv > 10 ? "warn" : "ok";
}

/** 元件群組的面積比判讀：st 為 ok／warn／ng／na，txt 為說明 */
function arGroupVerdict(g, vTgt) {
  if (g.allAssumed) {
    const low = g.te < vTgt * .9, st = low || g.cv > 10 ? "warn" : "na";
    return { st, txt: `缺焊墊／開孔尺寸，面積比無法判定${low ? `；轉移效率低於目標 90%` : g.cv > 10 ? "；變異大，檢查開孔一致性與擦拭" : ""}` };
  }
  const st = g.arMin < .66 || g.asp < 1.5 ? "ng" : g.ar < .8 || g.te < vTgt * .9 || g.cv > 10 ? "warn" : "ok";
  const txt = g.arMin < .66 ? `AR 低於 0.66，脫模困難；鋼板 ≤ ${f(g.tmax, 0)} µm 才能達標（階梯減薄）或加大開孔` : g.asp < 1.5 ? "寬厚比 < 1.5，易堵孔" : g.te < vTgt * .9 ? `AR 合格但轉移效率偏低：檢查孔壁粗糙度、錫膏粒徑（Type 4/5）、擦拭；AR 0.66 時最大可用厚度 ${f(g.tmax, 0)} µm` : g.cv > 10 ? "變異大，檢查開孔一致性與擦拭" : "正常";
  return { st, txt };
}

/** 關係圖的資料。回傳 { empty:{sub,msg} } 或 { kind, sub, msg, ... }。st 為現行版共用狀態 S（只讀）。 */
function relChartData(st, kind) {
  const dup = relChartDuplicateReason(kind, { x: kind === "specScatter" ? "volume" : "area", y: "height", dims: ["volume", "area", "height"] });
  if (dup) return { empty: { sub: "不適用", msg: dup } };
  const rows = st.rows.filter((r) => inScopeS(r));
  if (kind === "specScatter") {
    if (st.heightUnit === "unknown") return { empty: { sub: "高度單位未知", msg: "來源未記錄高度單位；高度散點暫不顯示" } };
    const valid = rows.filter((r) => r.volume != null && isFinite(r.volume) && r.height != null && isFinite(r.height));
    if (!valid.length) return { empty: { sub: "無有效資料", msg: "目前篩選範圍無同時包含體積與高度的有效樣本" } };
    const step = Math.max(1, Math.floor(valid.length / 2000));
    const okPts = [], badPts = [], cl = clsOf(st);
    valid.forEach((r, i) => {
      const isBad = cl(r).length > 0;
      if (i % step && !isBad) return;
      (isBad ? badPts : okPts).push({ x: r.volume, y: r.height, r });
    });
    const disc = scatterDisplayDisclosure(valid.length, okPts.length + badPts.length);
    return { kind, sub: "體積 × 高度", msg: disc ? disc.text : "", okPts, badPts };
  }
  const dims = ["volume", "area", "height"];
  const pts = rows.filter((r) => dims.every((k) => r[k] != null && isFinite(r[k])));
  if (pts.length < 10) return { empty: { sub: "樣本不足", msg: "需至少 10 筆同時具備體積、面積與高度之量測資料" } };
  const p = dims.length, m = pts.length;
  const mu = dims.map((d) => pts.reduce((s, r) => s + r[d], 0) / m);
  const cov = Array.from({ length: p }, () => Array.from({ length: p }, () => 0));
  for (const r of pts) {
    for (let j = 0; j < p; j++) {
      for (let k = 0; k < p; k++) cov[j][k] += (r[dims[j]] - mu[j]) * (r[dims[k]] - mu[k]);
    }
  }
  for (let j = 0; j < p; j++) for (let k = 0; k < p; k++) cov[j][k] /= Math.max(1, m - 1);
  const invRes = matInvAndCond(cov);
  const condVal = (invRes.det <= 0 || !isFinite(invRes.cond)) ? 1e13 : invRes.cond;
  const rej = relChartCollinearityReject(dims, condVal);
  if (rej) return { empty: { sub: "特徵共線", msg: rej } };
  const hNote = st.heightUnit === "unknown" ? "（高度單位未知）" : "";
  const dimLabels = dims.map((k) => k === "height" && st.heightUnit === "unknown" ? METRICS[k].short : `${METRICS[k].short} (${METRICS[k].unit})`);
  if (kind === "radar") {
    const refs = dims.map((k, idx) => {
      if (k === "height" && st.heightUnit === "unknown") return mu[idx] || 1;
      const tgt = st.specs && st.specs[k] ? specTgtFallback(st.specs[k], mu[idx]) : mu[idx];
      return tgt && isFinite(tgt) && Math.abs(tgt) > 1e-9 ? tgt : (mu[idx] || 1);
    });
    const bMap = new Map();
    for (const r of pts) {
      let e = bMap.get(r.board);
      if (!e) { e = { label: r.board, sums: [0, 0, 0], n: 0 }; bMap.set(r.board, e); }
      for (let j = 0; j < p; j++) e.sums[j] += r[dims[j]];
      e.n++;
    }
    const boardList = [...bMap.values()];
    const useBoards = boardList.length >= 2;
    const entities = useBoards
      ? boardList.filter((_, i) => i % Math.max(1, Math.ceil(boardList.length / 6)) === 0).slice(0, 6).map((e) => ({ label: e.label, raw: e.sums.map((s) => s / e.n) }))
      : pts.filter((_, i) => i % Math.max(1, Math.ceil(pts.length / 6)) === 0).slice(0, 6).map((r) => ({ label: r.pad, raw: dims.map((k) => r[k]) }));
    return { kind, sub: "體積／面積／高度", msg: `以目標／均值為 100% 標準化 · 顯示 ${entities.length} ${useBoards ? "片板" : "個焊墊"}${hNote}`, dims, dimLabels, series: entities.map((e) => ({ label: e.label, raw: e.raw, data: e.raw.map((v, j) => (v / refs[j]) * 100) })) };
  }
  // 平行座標（各軸依樣本範圍標準化 0–100%）
  const bounds = dims.map((k) => {
    let lo = Infinity, hi = -Infinity;
    for (const r of pts) { const v = r[k]; if (v < lo) lo = v; if (v > hi) hi = v; }
    return { lo, span: hi - lo };
  });
  const cl = clsOf(st), badSample = [], okSample = [];
  for (const r of pts) (cl(r).length ? badSample : okSample).push(r);
  const pickEven = (arr, limit) => {
    if (arr.length <= limit) return arr;
    const s = arr.length / limit, out = [];
    for (let i = 0; i < limit; i++) out.push(arr[Math.floor(i * s)]);
    return out;
  };
  const badPick = pickEven(badSample, 16);
  const okPick = pickEven(okSample, 40 - badPick.length);
  const sample = [...okPick, ...badPick];
  return {
    kind, sub: "體積 × 面積 × 高度", msg: `各軸依樣本範圍標準化（0–100%）· 顯示 ${sample.length} / ${pts.length} 筆${hNote}`, dims, dimLabels,
    series: sample.map((r) => ({ label: `${r.board} ${r.pad}`, bad: cl(r).length > 0, raw: dims.map((k) => r[k]), data: dims.map((k, j) => bounds[j].span > 0 ? ((r[k] - bounds[j].lo) / bounds[j].span) * 100 : 50) })),
  };
}

/** Hotelling T² 的輸入：每片板各維度的平均；缺任一維度的板不列入 */
function getT2BoardsData(rows, dims){
  const bMap = new Map();
  for (const r of rows) {
    let entry = bMap.get(r.board);
    if (!entry) {
      entry = { board: r.board, counts: {}, sums: {} };
      for (const d of dims) { entry.counts[d] = 0; entry.sums[d] = 0; }
      bMap.set(r.board, entry);
    }
    for (const d of dims) {
      if (r[d] != null && isFinite(r[d])) {
        entry.counts[d]++;
        entry.sums[d] += r[d];
      }
    }
  }
  const result = [];
  for (const [board, entry] of bMap.entries()) {
    const obj = { board, lab: board };
    let valid = true;
    for (const d of dims) {
      if (!entry.counts[d]) { valid = false; break; }
      obj[d] = entry.sums[d] / entry.counts[d];
    }
    if (valid) result.push(obj);
  }
  return result;
}

export { arGroupVerdict, arPadLevel, getT2BoardsData, relChartData };

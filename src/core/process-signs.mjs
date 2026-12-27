/* core/process-signs.mjs：停線時效、空間自相關（LISA）與印刷機閉環補償 */
import { alignFit } from "./advanced.mjs";
import { realXY } from "./spatial.mjs";
import { mean } from "./stats-base.mjs";
import { med } from "./issues-stats.mjs";

// 4. 停線時效衰退與首片檢定分析
function analyzePauseDecay(rows, pauseThresholdMin = 15) {
  if (!rows || !rows.length) return { hasPause: false, applicable: false, events: [], safeDwellLimitMin: null, reason: "尚無量測資料" };
  const rowsWithTs = rows.filter(r => r.ts != null && isFinite(r.ts));
  if (rowsWithTs.length < 5) return { hasPause: false, applicable: false, events: [], reason: "無足夠時間戳記資料" };

  const bMap = new Map();
  for (const r of rowsWithTs) {
    const cur = bMap.get(r.board);
    if (!cur || r.ts < cur.ts) bMap.set(r.board, { board: r.board, ts: r.ts });
  }
  const boardTimes = [...bMap.values()].sort((a, b) => a.ts - b.ts);
  if (boardTimes.length < 2) return { hasPause: false, applicable: false, events: [], reason: "有效時間戳記板數不足（需 ≥ 2 片板）" };

  const pauseEvents = [];
  const threshMs = pauseThresholdMin * 60 * 1000;
  for (let i = 1; i < boardTimes.length; i++) {
    const gapMs = boardTimes[i].ts - boardTimes[i - 1].ts;
    if (gapMs >= threshMs) {
      pauseEvents.push({
        prevBoard: boardTimes[i - 1].board,
        postBoard: boardTimes[i].board,
        pauseDurationMin: +(gapMs / (60 * 1000)).toFixed(1),
        postBoardIndex: i
      });
    }
  }

  if (!pauseEvents.length) return { hasPause: false, applicable: true, events: [], safeDwellLimitMin: null };

  const postBoards = new Set(pauseEvents.map(e => e.postBoard));
  const postRows = rows.filter(r => postBoards.has(r.board) && r.volume != null && isFinite(r.volume));
  const steadyRows = rows.filter(r => !postBoards.has(r.board) && r.volume != null && isFinite(r.volume));

  // 任一邊沒有體積值就算不出變化：回 null，不能寫成 0（無變化）
  let dropPct = null;
  if (postRows.length && steadyRows.length) {
    const postMu = mean(postRows.map(r => r.volume));
    const steadyMu = mean(steadyRows.map(r => r.volume));
    if (steadyMu > 0) dropPct = +(((steadyMu - postMu) / steadyMu) * 100).toFixed(1);
  }

  // 不外推安全靜置上限：只觀測到實際停線間隔與首片平均體積變化，
  // 沒有不同停線時間的對照資料，推不出「停多久還安全」；也未與體積規格比對，
  // 不能宣稱首片在規格內。safeDwellLimitMin 固定 null（無法判定）。
  const maxPauseMin = Math.max(...pauseEvents.map(e => e.pauseDurationMin));
  const change = dropPct == null ? "" : dropPct > 0 ? `下降 ${dropPct}%` : dropPct < 0 ? `上升 ${-dropPct}%` : "無變化";
  return {
    hasPause: true,
    applicable: true,
    events: pauseEvents,
    postBoardCount: postBoards.size,
    avgVolumeDropPct: dropPct,
    safeDwellLimitMin: null,
    recommendedAction: dropPct == null
      ? `沒有體積資料，無法計算停線後首片的體積變化（最長停線 ${maxPauseMin} 分）；停線影響未知，首片請先確認再量產`
      : dropPct > 8
      ? `停線後首片平均體積${change}（最長停線 ${maxPauseMin} 分），請執行溶劑擦拭與試印後再量產`
      : `本次停線（最長 ${maxPauseMin} 分）後首片平均體積${change}，未與規格比對，無法判定是否符合規格；停線更久的影響未知，首片請先確認再量產`
  };
}

// 5. 空間自相關與局部 LISA 聚類分析
function calcMoranAndLISA(points, k = 6) {
  let validPts = (points || []).filter(p => p && isFinite(p.x) && isFinite(p.y) && isFinite(p.val));
  const n0 = validPts.length;
  if (n0 < 10) return { valid: false, reason: "有效座標焊墊數需 ≥ 10", sampled: false, sampledN: n0, totalN: n0 };
  if (n0 > 500) {
    const step = Math.ceil(n0 / 500);
    validPts = validPts.filter((_, i) => i % step === 0);
  }
  const n = validPts.length;

  const vals = validPts.map(p => p.val);
  const m = mean(vals);
  const s2 = vals.reduce((sum, v) => sum + (v - m) ** 2, 0) / n;
  if (s2 <= 1e-12) return { valid: false, reason: "數值變異為零", sampled: n < n0, sampledN: n, totalN: n0 };

  const neighbors = [];
  const targetK = Math.min(k, n - 1);
  for (let i = 0; i < n; i++) {
    const topK = [];
    const xi = validPts[i].x, yi = validPts[i].y;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const dx = xi - validPts[j].x, dy = yi - validPts[j].y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (topK.length < targetK) {
        topK.push({ j, d });
        if (topK.length === targetK) topK.sort((a, b) => a.d - b.d);
      } else if (d < topK[targetK - 1].d) {
        topK[targetK - 1] = { j, d };
        topK.sort((a, b) => a.d - b.d);
      }
    }
    const invDists = topK.map(it => ({ j: it.j, w: it.d > 1e-6 ? 1 / it.d : 1e6 }));
    const sumW = invDists.reduce((s, it) => s + it.w, 0);
    neighbors.push(invDists.map(it => ({ j: it.j, w: it.w / sumW })));
  }

  const z = vals.map(v => v - m);
  let numerator = 0;
  for (let i = 0; i < n; i++) {
    for (const nb of neighbors[i]) {
      numerator += nb.w * z[i] * z[nb.j];
    }
  }
  const denom = z.reduce((sum, val) => sum + val * val, 0);
  const moranI = denom > 0 ? (numerator / denom) : 0;
  const expectedI = -1 / (n - 1);
  /* Cliff–Ord 隨機化（randomization）變異數，依實際權重矩陣 W 計算 S0/S1/S2。
     原本用 √(1/(nk)) 近似：k-NN 多為互為鄰居（wij 與 wji 同時存在），反距離權重又集中在最近鄰，
     實際標準誤約大 1.5 倍；i.i.d. 資料在範例焊墊座標上 Z 標準差 1.56、Z>2.58 誤報 6.2%（名目 0.5%）。 */
  const colSum = new Float64Array(n);
  const pairW = new Map();
  for (let i = 0; i < n; i++) {
    for (const nb of neighbors[i]) {
      colSum[nb.j] += nb.w;
      const key = i < nb.j ? i * n + nb.j : nb.j * n + i;
      pairW.set(key, (pairW.get(key) || 0) + nb.w);
    }
  }
  let S0 = 0, S1 = 0, S2 = 0;
  for (let i = 0; i < n; i++) {
    let rowSum = 0;
    for (const nb of neighbors[i]) rowSum += nb.w;
    S0 += rowSum;
    const cs = rowSum + colSum[i]; S2 += cs * cs; // 乘法而非 **：pow 跨平台可差 1ulp（同 stats-base skewKurt）
  }
  for (const w of pairW.values()) S1 += w * w; // ½·Σ_{i≠j}(wij+wji)²：每對無序配對在有序和中出現兩次，抵銷 ½
  const b2 = n * z.reduce((s, v) => { const v2 = v * v; return s + v2 * v2; }, 0) / (denom * denom); // v⁴ 用乘法，理由同上
  const eI2 = (n * ((n * n - 3 * n + 3) * S1 - n * S2 + 3 * S0 * S0) - b2 * ((n * n - n) * S1 - 2 * n * S2 + 6 * S0 * S0))
    / ((n - 1) * (n - 2) * (n - 3) * S0 * S0);
  const varI = eI2 - expectedI * expectedI;
  const seI = varI > 0 ? Math.sqrt(varI) : 0;
  const zScore = (moranI - expectedI) / (seI > 0 ? seI : 1);
  /* n≈100 時 Moran's I 分佈右偏，常態尾機率偏寬鬆（i.i.d. 模擬 Z>2.58 仍有 0.84%）。
     Z>2.58 時加做置換檢定（999 次，固定種子確保同資料同結果）：分母不隨置換改變，只比較分子。
     Z≤2.58 時不論置換結果都不顯著，省略置換（pPerm 記為 null）。 */
  const MORAN_PERM = 999;
  let pPerm = null;
  if (zScore > 2.58) {
    const off = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) off[i + 1] = off[i] + neighbors[i].length;
    const nbJ = new Int32Array(off[n]), nbW = new Float64Array(off[n]);
    for (let i = 0; i < n; i++) neighbors[i].forEach((nb, q) => { nbJ[off[i] + q] = nb.j; nbW[off[i] + q] = nb.w; });
    const zp = Float64Array.from(z), tol = numerator - 1e-12 * Math.abs(numerator), imul = Math.imul;
    let ge = 0, a = 20261023 + n;
    for (let r = 0; r < MORAN_PERM; r++) {
      for (let i = n - 1; i > 0; i--) {
        a = a + 0x6D2B79F5 | 0; let t = imul(a ^ a >>> 15, 1 | a); t = t + imul(t ^ t >>> 7, 61 | t) ^ t; // 同 rng()（mulberry32），內聯避免熱迴圈查全域
        const j = (((t ^ t >>> 14) >>> 0) / 4294967296 * (i + 1)) | 0, s = zp[i]; zp[i] = zp[j]; zp[j] = s;
      }
      let num = 0;
      for (let i = 0; i < n; i++) { let lag = 0; for (let q = off[i]; q < off[i + 1]; q++) lag += nbW[q] * zp[nbJ[q]]; num += zp[i] * lag; }
      if (num >= tol) ge++;
    }
    pPerm = (ge + 1) / (MORAN_PERM + 1);
  }

  /* LISA 顯著性：條件置換檢定（Anselin 1995）——固定焊墊 i 的值，從其餘焊墊隨機抽 k 個值套同一組權重，
     看 I_i 同方向至少一樣極端的比例，乘 2 為雙尾 p；p < LISA_ALPHA 的焊墊標示象限。
     地圖只負責「標出位置」，不做多重比較校正（i.i.d. 資料每個焊墊約 5% 會被標示，屬名目水準）；
     整體是否有空間群聚只以全域 Moran's I（Cliff–Ord＋置換檢定）判定，問題卡也只依它出卡。
     原本 li/√(1/k) 不是 I_i 的標準誤。
     序列蒙地卡羅（Besag–Clifford）：同向極端達 LISA_H 次即停，不顯著的焊墊通常幾十次就結束；固定種子確保同資料同結果。 */
  const LISA_PERM = 999, LISA_H = 10, LISA_ALPHA = 0.05;   // 只需判斷 p < 0.05，999 次置換的解析度足夠
  const lags = new Float64Array(n), pLoc = new Float64Array(n);
  /* 預先抽一組 LISA_PERM × k 的不重複索引（取自 0..n−2），所有焊墊共用；焊墊 i 使用時把 ≥ i 的索引加 1 以跳過自己（同 PySAL esda 的 rids）。
     熱迴圈不再產生亂數與檢查重複，5 萬筆偵測回到原本耗時 */
  const rids = new Int32Array(LISA_PERM * targetK);
  {let a2 = 20261028 + n;
    const rnd = () => { a2 = a2 + 0x6D2B79F5 | 0; let t = Math.imul(a2 ^ a2 >>> 15, 1 | a2); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    for (let r = 0; r < LISA_PERM; r++) for (let q = 0; q < targetK; q++) {
      let j, dup;
      do { j = (rnd() * (n - 1)) | 0; dup = false; for (let u = 0; u < q && !dup; u++) dup = rids[r * targetK + u] === j; } while (dup);
      rids[r * targetK + q] = j;
    }}
  for (let i = 0; i < n; i++) {
    const nb = neighbors[i];
    let lag = 0;
    for (const e of nb) lag += e.w * z[e.j];
    lags[i] = lag;
    const iObs = z[i] * lag, sgn = iObs >= 0 ? 1 : -1, tol = Math.abs(iObs) * 1e-12;
    if (iObs === 0) { pLoc[i] = 1; continue; }
    let ge = 0, r = 0;
    const nw = nb.map(e => e.w), zi = z[i];
    for (r = 1; r <= LISA_PERM; r++) {
      let lp = 0;
      const base = (r - 1) * targetK;
      for (let q = 0; q < nw.length; q++) { const j = rids[base + q]; lp += nw[q] * z[j >= i ? j + 1 : j]; }
      if (sgn * zi * lp >= sgn * iObs - tol && ++ge >= LISA_H) break;
    }
    // 依觀測值正負只數同側尾，乘 2 成為雙尾 p，名目水準才是 LISA_ALPHA
    pLoc[i] = Math.min(1, 2 * (ge >= LISA_H ? ge / r : (ge + 1) / (LISA_PERM + 1)));
  }
  const lisa = [];
  for (let i = 0; i < n; i++) {
    const lag = lags[i];
    const isSig = pLoc[i] < LISA_ALPHA;
    let quad = "NS";
    if (isSig) {
      if (z[i] > 0 && lag > 0) quad = "HH";
      else if (z[i] < 0 && lag < 0) quad = "LL";
      else if (z[i] < 0 && lag > 0) quad = "LH";
      else if (z[i] > 0 && lag < 0) quad = "HL";
    }
    lisa.push({
      pad: validPts[i].pad,
      x: validPts[i].x,
      y: validPts[i].y,
      val: validPts[i].val,
      z: +z[i].toFixed(2),
      lag: +lag.toFixed(2),
      p: +pLoc[i].toPrecision(3),
      quad,
      isSig
    });
  }

  const counts = {
    HH: lisa.filter(x => x.quad === "HH").length,
    LL: lisa.filter(x => x.quad === "LL").length,
    LH: lisa.filter(x => x.quad === "LH").length,
    HL: lisa.filter(x => x.quad === "HL").length,
    NS: lisa.filter(x => x.quad === "NS").length
  };

  return {
    valid: true,
    n,
    sampled: n < n0,
    sampledN: n,
    totalN: n0,
    moranI: +moranI.toFixed(4),
    expectedI: +expectedI.toFixed(4),
    zScore: +zScore.toFixed(2),
    pPerm: pPerm === null ? null : +pPerm.toFixed(3),
    isSignificant: pPerm !== null && pPerm < 0.005,
    counts,
    lisa
  };
}

// 6. 印刷機閉環補償計算器
function calcPrinterCorrection(rows, kBoards = 3, damping = 0.6) {
  if (!rows || !rows.length) return { valid: false, reason: "無資料" };
  const boards = [...new Set(rows.map(r => r.board))];
  if (!boards.length) return { valid: false, reason: "無板號" };

  const evalBoards = boards.slice(-Math.min(boards.length, kBoards));
  const evalRows = rows.filter(r => evalBoards.includes(r.board));

  const offxVals = evalRows.map(r => r.offx).filter(v => v != null && isFinite(v));
  const offyVals = evalRows.map(r => r.offy).filter(v => v != null && isFinite(v));
  if (!offxVals.length && !offyVals.length) return { valid: false, reason: "無偏移量測資料" };

  const medX = offxVals.length ? med(offxVals) : 0;
  const medY = offyVals.length ? med(offyVals) : 0;

  let medTheta = 0;
  const xyRows = evalRows.filter(r => realXY(r) && r.offx != null && r.offy != null);
  if (xyRows.length >= 10) {
    const fit = alignFit(xyRows);
    if (fit && !fit.noCoords && isFinite(fit.thDeg)) medTheta = fit.thDeg;   // alignFit 的旋轉以 thDeg（度）回傳；th 為 mrad
  }

  let rawCorrX = -damping * medX;
  let rawCorrY = -damping * medY;
  let rawCorrTheta = -damping * medTheta;

  const corrX = Math.abs(rawCorrX) >= 3 ? Math.max(-20, Math.min(20, rawCorrX)) : 0;
  const corrY = Math.abs(rawCorrY) >= 3 ? Math.max(-20, Math.min(20, rawCorrY)) : 0;
  const corrTheta = Math.abs(rawCorrTheta) >= 0.005 ? Math.max(-0.05, Math.min(0.05, rawCorrTheta)) : 0;

  let agiPoints = 0;
  for (const r of evalRows) {
    if (r.bridgemargin != null && r.bridgemargin < 30) agiPoints += 1;
    if (r.slump != null && r.slump > 25) agiPoints += 1;
  }
  const cleanNeeded = agiPoints > (evalRows.length * 0.02);
  const needsAction = corrX !== 0 || corrY !== 0 || corrTheta !== 0 || cleanNeeded;

  return {
    valid: true,
    evaluatedBoards: evalBoards,
    damping,
    observedOffset: { x: +medX.toFixed(2), y: +medY.toFixed(2), theta: +medTheta.toFixed(4) },
    correction: { offsetX_um: +corrX.toFixed(2), offsetY_um: +corrY.toFixed(2), offsetTheta_deg: +corrTheta.toFixed(4) },
    stencilCleaning: {
      agiPoints,
      triggerClean: cleanNeeded,
      recommendedMode: cleanNeeded ? "WET_VACUUM" : "NORMAL"
    },
    actionRecommended: needsAction ? "APPLY_ON_NEXT_BOARD" : "MAINTAIN"
  };
}
export { analyzePauseDecay, calcMoranAndLISA, calcPrinterCorrection };

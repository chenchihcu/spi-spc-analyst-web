/* core/nonnormal.mjs：非常態製程能力——Box-Cox、Johnson 與百分位數法 */
import { mean, sd, andersonDarling, Phi, quant, adSample } from "./stats-base.mjs";
import { isNumLim } from "../domain/scope.mjs";

function inv4(M){const n=4,A=M.map((r,i)=>[...r,...Array.from({length:n},(_,j)=>i===j?1:0)]);
  for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;if(Math.abs(A[p][c])<1e-14)return null;[A[c],A[p]]=[A[p],A[c]];const d=A[c][c];for(let j=0;j<2*n;j++)A[c][j]/=d;for(let r=0;r<n;r++)if(r!==c){const f=A[r][c];if(f)for(let j=0;j<2*n;j++)A[r][j]-=f*A[c][j]}}
  return A.map(r=>r.slice(n))}

/* =========================================================================
   進階特徵分析引擎 (Advanced Analytics Engines - RFC-SPI-2026-001)
   1. 非常態製程能力 (Box-Cox, Johnson, ISO 21747 經驗百分位數法)
   2. 停線時效衰退與安全靜置分析 (analyzePauseDecay)
   3. 空間自相關與局部 LISA 聚類 (calcMoranAndLISA)
   4. 印刷機閉環補償計算 (calcPrinterCorrection)
   ========================================================================= */

// 1. Box-Cox 冪次轉換
function fitBoxCox(vals) {
  const sorted = Float64Array.from(vals.filter(v => v != null && isFinite(v))).sort();
  const n = sorted.length;
  if (n < 10) return { valid: false, reason: "樣本數不足 10" };
  if (sorted[0] <= 0) return { valid: false, reason: "Box-Cox 需所有數據 > 0" };
  // B5：全同值轉換後 sd 只剩浮點誤差（~1e-13），會算出天文數字 cpk 冒充能力
  if (sorted[0] === sorted[n - 1]) return { valid: false, reason: "資料全同值（變異為 0），Box-Cox 無法計算" };

  let sumLog = 0;
  for (let i = 0; i < n; i++) sumLog += Math.log(sorted[i]);

  function logLikelihood(lambda) {
    let sumY = 0, sumY2 = 0;
    for (let i = 0; i < n; i++) {
      const x = sorted[i];
      const y = Math.abs(lambda) < 1e-4 ? Math.log(x) : (Math.pow(x, lambda) - 1) / lambda;
      sumY += y;
      sumY2 += y * y;
    }
    const my = sumY / n;
    const varY = (sumY2 - n * my * my) / n;
    if (varY <= 0) return -1e12;
    return -0.5 * n * Math.log(varY) + (lambda - 1) * sumLog;
  }

  let a = -5, b = 5;
  const phi = (1 + Math.sqrt(5)) / 2, resphi = 2 - phi;
  let c = a + resphi * (b - a), d = b - resphi * (b - a);
  let fc = logLikelihood(c), fd = logLikelihood(d);

  for (let iter = 0; iter < 60; iter++) {
    if (fc > fd) {
      b = d; d = c; fd = fc;
      c = a + resphi * (b - a); fc = logLikelihood(c);
    } else {
      a = c; c = d; fc = fd;
      d = b - resphi * (b - a); fd = logLikelihood(d);
    }
    if (Math.abs(b - a) < 1e-4) break;
  }
  const bestLambda = (a + b) / 2;
  // x ≤ 0 只會是 LSL（資料已確認全 > 0）：取 x→0⁺ 的極限，λ>0 為 −1/λ，λ≤0 為 −∞（下限之外的機率為 0）。
  // 以前一律寫死 −10，λ 不同時 Cpk 跟著亂跳（健檢 Low）
  const transform = (x) => (x <= 0 ? (bestLambda > 1e-4 ? -1 / bestLambda : -Infinity) : (Math.abs(bestLambda) < 1e-4 ? Math.log(x) : (Math.pow(x, bestLambda) - 1) / bestLambda));
  const trans = sorted.map(transform);
  const ym = mean(trans), ys = sd(trans);
  const ad = andersonDarling(trans);

  return {
    valid: true,
    method: "Box-Cox",
    lambda: +bestLambda.toFixed(4),
    mean: ym,
    sd: ys,
    adP: isFinite(ad.p) ? ad.p : 0,
    transform
  };
}

// 2. Slifker-Shapiro Johnson 系統轉換
function fitJohnson(vals) {
  const sorted = Float64Array.from(vals.filter(v => v != null && isFinite(v))).sort();
  const n = sorted.length;
  if (n < 10) return { valid: false, reason: "樣本數不足 10" };

  const zCandidates = [0.50, 0.54, 0.56, 0.60];
  let bestFit = null;

  for (const z of zCandidates) {
    const p1 = Phi(-3 * z), p2 = Phi(-z), p3 = Phi(z), p4 = Phi(3 * z);
    const x_3z = quant(sorted, p1), x_z = quant(sorted, p2), xz = quant(sorted, p3), x3z = quant(sorted, p4);
    const m = x3z - xz, p = xz - x_z, n_val = x_z - x_3z;
    if (m <= 0 || p <= 0 || n_val <= 0) continue;

    const qr = (m * n_val) / (p * p);
    let family = "SL", gamma = 0, eta = 1, lambda = 1, epsilon = 0;

    if (qr < 0.999) {
      family = "SB";
      const r1 = p / m, r2 = p / n_val, P = (1 + r1) * (1 + r2);
      if (P > 4 && r1 * r2 > 1) {
        eta = z / Math.acosh(0.5 * Math.sqrt(P));
        const numGamma = (r2 - r1) * Math.sqrt(P - 4), denGamma = 2 * (r1 * r2 - 1);
        gamma = eta * Math.asinh(numGamma / denGamma);
        lambda = (p * Math.sqrt((P - 4) * P)) / (r1 * r2 - 1);
        epsilon = 0.5 * (xz + x_z) - 0.5 * lambda + (p * (r2 - r1)) / (2 * (r1 * r2 - 1));
      } else {
        family = "SL";
      }
    } else if (qr > 1.001) {
      family = "SU";
      // Slifker–Shapiro (1980) SU：分母是 √(mn/p² − 1)（不是 √(P² − 1)），λ 另有 √(m/p + n/p + 2)
      const r1 = m / p, r2 = n_val / p, P = 0.5 * (r1 + r2), Q = r1 * r2 - 1;
      if (P > 1 && Q > 0) {
        eta = (2 * z) / Math.acosh(P);
        gamma = eta * Math.asinh((r2 - r1) / (2 * Math.sqrt(Q)));
        lambda = (2 * p * Math.sqrt(Q)) / ((r1 + r2 - 2) * Math.sqrt(r1 + r2 + 2));
        epsilon = 0.5 * (xz + x_z) + (p * (r2 - r1)) / (2 * (r1 + r2 - 2));
      } else {
        family = "SL";
      }
    }

    if (family === "SL" || !isFinite(gamma) || !isFinite(eta) || !isFinite(lambda) || !isFinite(epsilon) || lambda <= 0) {
      family = "SL";
      const ratio = m / p;   // Slifker–Shapiro SL 用 m/p（不是 m/n）
      if (ratio > 1) {
        eta = 2 * z / Math.log(ratio);
        gamma = eta * Math.log((ratio - 1) / (p * Math.sqrt(ratio)));
        epsilon = 0.5 * (xz + x_z) - 0.5 * p * (ratio + 1) / (ratio - 1);
        lambda = 1;
      } else {
        continue;
      }
    }

    const transform = (x) => {
      if (family === "SB") {
        const u = (x - epsilon) / lambda;
        if (u <= 1e-12) return -8;
        if (u >= 1 - 1e-12) return 8;
        return gamma + eta * Math.log(u / (1 - u));
      } else if (family === "SU") {
        const u = (x - epsilon) / lambda;
        return gamma + eta * Math.asinh(u);
      } else {
        const u = x - epsilon;
        if (u <= 1e-12) return -8;
        return gamma + eta * Math.log(u);
      }
    };

    const trans = sorted.map(transform);
    const ad = andersonDarling(trans);
    if (!bestFit || (isFinite(ad.p) && ad.p > bestFit.adP)) {
      bestFit = {
        valid: true,
        method: "Johnson",
        family,
        z,
        gamma: +gamma.toFixed(4),
        eta: +eta.toFixed(4),
        lambda: +lambda.toFixed(4),
        epsilon: +epsilon.toFixed(4),
        adP: isFinite(ad.p) ? ad.p : 0,
        transform
      };
    }
  }

  return bestFit || { valid: false, reason: "Johnson 擬合無法收斂" };
}

// 3. ISO 21747 經驗百分位數法
function fitIsoPercentile(vals, lsl, usl) {
  const sorted = Float64Array.from(vals.filter(v => v != null && isFinite(v))).sort();
  const n = sorted.length;
  if (n < 10) return { valid: false, reason: `樣本數不足（需 ≥10，目前 n=${n}）` };
  // B5：規格本身無效/缺失先擋，否則會被當單邊算出有限 ppk 或 valid:true 帶 NaN
  if (isNumLim(lsl) && isNumLim(usl) && !(usl > lsl)) return { valid: false, reason: "規格界限無效（LSL ≥ USL），無法計算能力" };
  if (!isNumLim(lsl) && !isNumLim(usl)) return { valid: false, reason: "無規格界限，無法計算能力" };

  const x00135 = quant(sorted, 0.00135);
  const x50 = quant(sorted, 0.50);
  const x99865 = quant(sorted, 0.99865);

  let ppk = NaN, pp = NaN;
  const twoSided = isNumLim(usl) && isNumLim(lsl) && usl > lsl;
  const oneSided = !twoSided && (isNumLim(lsl) || isNumLim(usl));
  if (twoSided) {
    const dUpper = x99865 - x50, dLower = x50 - x00135;
    const ppu = dUpper > 0 ? (usl - x50) / dUpper : NaN;
    const ppl = dLower > 0 ? (x50 - lsl) / dLower : NaN;
    ppk = Math.min(ppu, ppl);
    pp = (x99865 - x00135) > 0 ? (usl - lsl) / (x99865 - x00135) : NaN;
  } else if (oneSided) {
    const dUpper = x99865 - x50, dLower = x50 - x00135;
    if (isNumLim(usl)) ppk = dUpper > 0 ? (usl - x50) / dUpper : NaN;
    else ppk = dLower > 0 ? (x50 - lsl) / dLower : NaN;
  }

  const nBelow = sorted.filter(v => isNumLim(lsl) && v < lsl).length;
  const nAbove = sorted.filter(v => isNumLim(usl) && v > usl).length;
  const ppmObs = (nBelow + nAbove) / n * 1e6;
  // B5：退化分布（百分位距為 0）ppk 非有限，不得 valid:true 亮假能力
  if (!Number.isFinite(ppk)) return { valid: false, reason: "分布退化（百分位距為 0），Ppk 無法計算", ppmObs };

  return {
    valid: true,
    method: "ISO-Percentile",
    x00135,
    x50,
    x99865,
    pp,
    ppk,
    ppmObs
  };
}

// 綜合非常態製程能力計算器
function calcNonNormalCapability(vals, lsl, usl, mode = "auto") {
  if (isNumLim(lsl) && isNumLim(usl) && !(usl > lsl)) return { valid: false, reason: "規格界限無效（LSL ≥ USL），無法計算能力" };
  if (!isNumLim(lsl) && !isNumLim(usl)) return { valid: false, reason: "無規格界限，無法計算能力" };
  const clean = vals.filter(v => v != null && isFinite(v));
  if (clean.length < 10) return { valid: false, reason: `樣本數不足（需 ≥10，目前 n=${clean.length}）` };

  // 大數據抽樣守衛（與 Anderson-Darling 同一個 adSample：依資料內容決定的隨機 4000 點），防止超大型資料集計算逾時。
  // 以前固定跨步（每 Math.ceil(n/4000) 筆取 1 筆），量測列按板 × 焊墊排列時跨步剛好等於焊墊數，只抽到同一個焊墊位置（健檢 M6）
  const fitClean = clean.length > 4000 ? adSample(clean, 4000) : clean;

  let model = null;
  if (mode === "boxcox") {
    model = fitBoxCox(fitClean);
  } else if (mode === "johnson") {
    model = fitJohnson(fitClean);
  } else if (mode === "iso") {
    return fitIsoPercentile(clean, lsl, usl);
  } else {
    const jh = fitJohnson(fitClean);
    if (jh.valid && jh.adP >= 0.05) {
      model = jh;
    } else {
      const bc = fitBoxCox(fitClean);
      if (bc.valid && (bc.adP >= 0.05 || !jh.valid || bc.adP > jh.adP)) {
        model = bc;
      } else if (jh.valid) {
        model = jh;
      }
    }
  }

  if (!model || !model.valid) {
    return fitIsoPercentile(clean, lsl, usl);
  }

  const tLsl = isNumLim(lsl) ? model.transform(lsl) : -Infinity;
  const tUsl = isNumLim(usl) ? model.transform(usl) : Infinity;
  const tVals = clean.map(model.transform).filter(isFinite);
  const tMu = mean(tVals), tSd = sd(tVals);

  let cpk = NaN, ppmExp = NaN;
  if (tSd > 0) {
    const zu = isFinite(tUsl) ? (tUsl - tMu) / tSd : Infinity;
    const zl = isFinite(tLsl) ? (tMu - tLsl) / tSd : Infinity;
    cpk = Math.min(zu, zl) / 3;
    const pBelow = isFinite(tLsl) ? Phi((tLsl - tMu) / tSd) : 0;
    const pAbove = isFinite(tUsl) ? 1 - Phi((tUsl - tMu) / tSd) : 0;
    ppmExp = (pBelow + pAbove) * 1e6;
  }

  const nBelow = clean.filter(v => isNumLim(lsl) && v < lsl).length;
  const nAbove = clean.filter(v => isNumLim(usl) && v > usl).length;
  const ppmObs = (nBelow + nAbove) / clean.length * 1e6;

  if (!Number.isFinite(cpk)) return { valid: false, reason: "轉換後變異為 0 或規格超出分布範圍，Ppk 無法計算", ppmObs };
  return {
    valid: true,
    ...(model.method === "Johnson" && ((isNumLim(lsl) && tLsl <= -8) || (isNumLim(usl) && tUsl >= 8)) ? { note: "Johnson 轉換在分布邊界截斷至 ±8，規格界限超出可轉換範圍，Ppk 為截斷後估計" } : {}),
    method: model.method,
    family: model.family || null,
    lambda: model.lambda != null ? model.lambda : null,
    adP: model.adP,
    cpk,
    ppk: cpk,
    ppmExp,
    ppmObs,
    tMu,
    tSd,
    tLsl,
    tUsl
  };
}
export { inv4, calcNonNormalCapability, fitBoxCox, fitIsoPercentile, fitJohnson };

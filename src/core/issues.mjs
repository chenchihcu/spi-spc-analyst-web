/* core/issues.mjs：問題偵測入口。各階段在 detect-*.mjs，統計工具與問題卡歸併各自成檔；對外名稱都從這裡匯出 */
import { setupDetect } from "./detect-setup.mjs";
import { detectSubBoards, detectBoardOutliers, detectSystemic } from "./detect-boards.mjs";
import { detectDrift, detectPairOutliers, detectControlRules } from "./detect-trend.mjs";
import { detectGradient, detectStrokeAlign, detectDesignMsa } from "./detect-process.mjs";
import { detectFeatures } from "./detect-features.mjs";
import { corroborate } from "./detect-verdict.mjs";

/** 問題偵測：依序執行 11 個階段；中間結果放在 C，後面的階段只讀前面留下的。onStage(i, 11, 名稱) 回報進度 */
function detectIssues(st,onStage){
  if(!st.rows.length)return[];
  const stage=(i,t)=>{if(onStage)try{onStage(i,11,t)}catch(e){console.warn("問題偵測進度回報失敗：",e)}};
  const C=setupDetect(st);
  stage(1,"規格與拼板");detectSubBoards(C);
  stage(2,"單板異常");detectBoardOutliers(C);
  stage(3,"系統性問題");detectSystemic(C);
  stage(4,"持續漂移");detectDrift(C);
  stage(5,"雙變數離群");detectPairOutliers(C);
  stage(6,"空間梯度");detectGradient(C);
  stage(7,"刮刀與對位");detectStrokeAlign(C);
  stage(8,"設計與量測");detectDesignMsa(C);
  stage(9,"管制圖規則");detectControlRules(C);
  stage(10,"進階特徵");detectFeatures(C);
  stage(11,"佐證整理");return corroborate(C)}
export { CAL_B, CAL_CACHE, CAL_SEED, GEN_TABLE, GEN_TABLE_NB, genRow, isoScan, mulberry, normGen, poissonLogSumExp, poissonSf, selMed, strokeCalP, wipeCalP, wipeStat, wipeStatBuf } from "./issues-scan.mjs";
export { FAMILY, FOCUS_DOMAINS, LVL_MAP, boardOverlapAfterS0, buildFocusedProblems, buildProblemCases, focusDomainOf, focusedProblemsMd, issueCardBoardSet, issueCardMetrics, issueCaseCounts, nelsonAfterS0 } from "./issue-cases.mjs";
export { MCD_CHI2, MCD_THR, MCD_THR_N, ROBZ_A, ROBZ_A1, ROBZ_N, ROBZ_Q, detrend, fastMcd2D, filterFalseNelsonR2, isoStat, mcdThr, med, nelson1Level, resolutionOf, robZBig, robZThr, robZp, robZpTxt, robZq, robust, winsor } from "./issues-stats.mjs";
export { analyzePauseDecay, calcMoranAndLISA, calcPrinterCorrection } from "./process-signs.mjs";
export { buildStatsData, passFailMatrix, passFailMatrix0, statsDataCsv, statsRows, withScopeCsv } from "./stats-table.mjs";
export { calcNonNormalCapability, fitBoxCox, fitIsoPercentile, fitJohnson, inv4 } from "./nonnormal.mjs";
export { detectIssues };
export { bridgeSeverity, hasBridge, isBridgeRisk, MORPH_BRIDGE_GAP_MIN, MORPH_BRIDGE_MARGIN_MIN, MORPH_PEAKING_MAX } from "./detect-features.mjs";

/* render/export-data.mjs：匯出檔的內容（不碰 DOM、不下載）。
   現行版各匯出按鈕與新版面「匯出與分享」共用同一份，兩邊產生的檔案內容因此一定相同。
   每個函式回傳 { filename, data }；呼叫前由呼叫端設好共用狀態 S（回合、範圍、S.A、S.F）。 */
import { DEFECTS, METRICS, S, calcPrinterCorrection, f, fmtNowUtc8, fmtPpm, issuesCsv, issuesMd, issuesXlsx, specSrcText, statsDataCsv, toCSV, withScopeCsv } from "../core/core.mjs";
import { LVL, scopedFindings } from "./issues.mjs";
import { fmtP } from "../core/num-fmt.mjs";
import { APP } from "../next/shell.mjs";

/** 版本與建置時間由畫面層讀取後傳給 domain（健檢 M12） */
const pageMeta = () => ({ ver: (document.querySelector("#appVer") || {}).textContent || "", built: (document.querySelector("#appBuilt") || {}).textContent || "" });
function issuesMdFile() { return { filename: "spi-issues.md", data: issuesMd(scopedFindings(), undefined, pageMeta()) }; }
function issuesCsvFile() { return { filename: "spi-issues.csv", data: withScopeCsv(S, issuesCsv(scopedFindings())) }; }
async function issuesXlsxFile() { return { filename: "spi-issues.xlsx", data: await issuesXlsx(scopedFindings()) }; }
function statsCsvFile() { return { filename: "spi-stats-anomalies.csv", data: statsDataCsv(S) }; }
/** 逐板統計；src 為來源紀錄（供應商工單、委外工單），沒有時留白 */
const CSV_META_COLS = ["metric", "unit", "app_version", "generated_at"];
const csvMeta = () => [S.metric || "volume", METRICS[S.metric || "volume"] ? METRICS[S.metric || "volume"].unit : "", APP.ver, fmtNowUtc8()];
function boardStatsCsvFile(src) {
  const swo = src && src.supplierWo ? src.supplierWo : "", owo = src && src.outsourceWo ? src.outsourceWo : "";
  return { filename: "board-stats.csv", data: withScopeCsv(S, toCSV([["board", "supplier_wo", "outsource_wo", "n", "mean", "sd", "min", "q1", "median", "q3", "max", "defect_pads", "defect_rate", "spec_source", ...CSV_META_COLS], ...S.A.byBoard.map((b) => [b.board, swo, owo, b.n, f(b.mean, 3), f(b.sd, 3), b.min, f(b.q1, 2), f(b.med, 2), f(b.q3, 2), b.max, b.defects, f(b.p, 4), specSrcText(), ...csvMeta()])])) };
}
function defectPadsCsvFile() {
  return { filename: "defect-pads.csv", data: withScopeCsv(S, toCSV([["board", "pad", "component", "group", "volume_pct", "height_um", "area_pct", "offset_x_um", "offset_y_um", "defects", "spec_source", ...CSV_META_COLS], ...S.A.defRows.map((r) => [r.board, r.pad, r.comp, r.group, r.volume, r.height, r.area, r.offx, r.offy, r.codes.map((c) => DEFECTS[c]).join(" / "), specSrcText(), ...csvMeta()])])) };
}
/** 鋼板開孔修改建議表；rows 為 dfmTable() 的結果 */
function dfmCsvFile(rows) {
  return { filename: "stencil-dfm.csv", data: toCSV([["rank", "group", "aperture_mm", "source", "stencil_um", "area_ratio", "aspect_ratio", "max_thk_for_AR066_um", "transfer_eff_pct", "cv_pct", "robust_cpk", "defect_ppm", "risk", "actions", "spec_source", "representative_size_kinds"],
    ...rows.map((x, i) => [i + 1, x.g, x.geomAssumed ? "未提供" : x.ap.shape === "round" ? "D" + f(x.ap.L, 3) : f(x.ap.L, 3) + "x" + f(x.ap.W, 3), x.geomAssumed ? "未提供尺寸" : x.ap.src, x.thk, f(x.ar, 3), f(x.asp, 2), f(x.tmax, 0), f(x.te, 1), f(x.cv, 1), f(x.cpk), Math.round(x.ppm), x.lvl + " " + f(x.score, 1), x.acts.map((a) => `${a.act}（${a.why} → ${a.exp}）`).join(" | "), specSrcText(), x.sizeKinds ?? ""])]) };
}
function dfmMdFile(runName, rows) {
  return { filename: "stencil-dfm.md", data: `# 鋼板開孔修改建議表\n\n- 版本：${APP.ver} · 系統更新 ${APP.built} · 產生時間：${fmtNowUtc8()}\n- 回合：${runName || ""}；鋼板 ${S.stencil} µm${S.step.on ? "（階梯：" + S.step.zones.map((z) => z.name + " " + z.t + " µm").join("、") + "）" : ""}\n- 判定依據：IPC-7525 面積比 ≥ 0.66、寬厚比 ≥ 1.5；數值為依 SPI 資料推算的估計，開鋼板前請與鋼板廠確認。\n\n`
    + rows.map((x, i) => `## ${i + 1}. ${x.g}（風險 ${x.lvl}，${f(x.score, 1)} 分）\n\n- 代表開孔 ${x.geomAssumed ? "未提供尺寸" : `${x.ap.shape === "round" ? "Ø" + f(x.ap.L, 3) : f(x.ap.L, 3) + " × " + f(x.ap.W, 3)} mm（${x.ap.src}）`}（代表焊墊尺寸${x.sizeKinds>1?`，群組共 ${x.sizeKinds} 種尺寸，寬 ${f(x.wRange[0],3)}–${f(x.wRange[1],3)}、深 ${f(x.dRange[0],3)}–${f(x.dRange[1],3)} mm`:""}），鋼板 ${x.thk} µm\n- 面積比 ${f(x.ar, 2)}、寬厚比 ${f(x.asp, 2)}、AR 0.66 最大可用厚度 ${f(x.tmax, 0)} µm\n- 轉移效率 ${f(x.te, 1)}%、CV ${f(x.cv, 1)}%、穩健 Cpk ${f(x.cpk)}、不良 ${fmtPpm(x.ppm)} PPM\n- 建議：\n${x.acts.map((a) => `  - ${a.act}（${a.why} → ${a.exp}）`).join("\n")}\n`).join("\n") };
}
/** 印刷機閉環補償參數；資料不足時回傳 null */
function correctionJsonFile() {
  const A = S.A;
  const pc = (A && A.printerCorr) || calcPrinterCorrection(S.rows);
  if (!pc || !pc.valid) return null;
  const payload = { timestamp: fmtNowUtc8(), version: "RFC-SPI-2026-001", evaluatedBoards: pc.evaluatedBoards, damping: pc.damping, correction: pc.correction, stencilCleaning: pc.stencilCleaning, actionRecommended: pc.actionRecommended };
  return { filename: "printer-correction.json", data: JSON.stringify(payload, null, 2) };
}

/** 試產回合比較；cmp 為 { ra, rb, R, FA, FB }（compareRuns 與兩回合各自的問題清單），metric 為 Ppk 欄的量測項目 */
function compareMdFile(cmp, metric) {
  const { ra, rb, R, FA, FB } = cmp;
  const overall = R.find(x => x.g === "整體");
  const specSection = overall && !overall.comparable
    ? `**不可直接比較**：兩回合的規格、量測基準或涵蓋群組不同，或資訊不足。以下數值只列各回合結果。\n\n`
      + [["A", overall.specA], ["B", overall.specB]].map(([side, lines]) =>
        `### ${side} 套用規格\n\n${lines.map(line => "- " + String(line).replace(/[\r\n]/g, " ")).join("\n")}\n\n`).join("")
    : "";
  return { filename: "run-compare.md", data: `# 試產回合比較\n\n- 版本：${APP.ver} · 系統更新 ${APP.built} · 產生時間：${fmtNowUtc8()}\n- A（基準）：${ra.name}\n- B（比較）：${rb.name}\n\n${specSection}| 元件群組 | 面積比 | 轉移效率 % | 錫量 CV % | Ppk（${METRICS[metric].short}） | 不良 PPM（全部判定項目） | 判定 |\n|---|---|---|---|---|---|---|\n`
  +R.map(x=>{const gLabel=x.g==="整體"&&x.comparable&&(x.b.ppkGroup||x.a.ppkGroup)?`整體（最差群組 ${x.a.ppkGroup&&x.b.ppkGroup&&x.a.ppkGroup!==x.b.ppkGroup?`A ${x.a.ppkGroup}、B ${x.b.ppkGroup}`:x.b.ppkGroup||x.a.ppkGroup}）`:x.g;
    const detail=(x.better&&x.better.length?"改善："+x.better.join("、"):"")+(x.better&&x.better.length&&x.worse&&x.worse.length?"；":"")+(x.worse&&x.worse.length?"惡化："+x.worse.join("、"):"");
    const verdictCell=detail?`${x.verdict}（${detail}）`:x.verdict;
    const teDiff=x.b.te-x.a.te, ppmDiff=(x.b.rate-x.a.rate)*1e6;
    const teCell=x.comparable?(x.tTE&&isFinite(x.tTE.p)?`（p ${fmtP(x.tTE.p)}，差 ${teDiff>=0?"+":""}${f(teDiff,1)} 個百分點）`:"（無法檢定）"):"";
    const ppmCell=x.comparable?(x.pD!=null?`（p ${fmtP(x.pD)}，差 ${ppmDiff>=0?"+":""}${Math.round(ppmDiff).toLocaleString("zh-Hant")} PPM）`:"（無法檢定）"):"";
    return`| ${gLabel} | ${isFinite(x.a.ar)||isFinite(x.b.ar)?f(x.a.ar,2)+" → "+f(x.b.ar,2):"—"} | ${f(x.a.te,1)} → ${f(x.b.te,1)}${teCell} | ${f(x.a.cv,1)} → ${f(x.b.cv,1)} | ${f(x.a.ppk)} → ${f(x.b.ppk)} | ${fmtPpm(x.a.rate*1e6)} → ${fmtPpm(x.b.rate*1e6)}${ppmCell} | ${verdictCell} |`}).join("\n")
  +`\n\n## 問題偵測\n\n- A：${FA.length} 項（嚴重 ${FA.filter(x=>x.lv==="ng").length}）\n- B：${FB.length} 項（嚴重 ${FB.filter(x=>x.lv==="ng").length}）\n\n### B 仍存在的問題\n\n${FB.map(x=>`- ［${LVL[x.lv]}］${x.title}`).join("\n")||"- 無"}\n` };
}

export { boardStatsCsvFile, compareMdFile, correctionJsonFile, defectPadsCsvFile, dfmCsvFile, dfmMdFile, issuesCsvFile, issuesMdFile, issuesXlsxFile, statsCsvFile };

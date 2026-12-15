/* render/print.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { S, formatUtc8Date } from "../core/core.mjs";
import { __set_closeExportCenterModal, __set_openExportCenterModal, downloadDeliverablesQueue, safeFn, triggerExportByType } from "./problem-map.mjs";
import { closeModal, curRun, esc, openModal, toast } from "../ui/data-import.mjs";
import { $ } from "../ui/dom.mjs";
import { runSrc } from "../ui/records-db.mjs";
import { needData } from "../ui/report-export.mjs";
/* ---------- 列印／匯出 PDF：列印目前頁籤，固定用淺色，頁首附回合與設定資訊 ---------- */
const EXPORT_GROUPS = [
  { title: "報告", items: [
    { id: "chkExpPdf", type: "rep-pdf", title: "完整 SPC 分析報告", ext: ".pdf", desc: "包含圖表、製程能力與判定總結", aria: "勾選完整分析報告 PDF", tip: "立即匯出完整 PDF 報告" },
    { id: "chkExpPdfLite", type: "rep-pdf-lite", title: "精簡版分析報告", ext: ".pdf", desc: "壓縮圖檔小於 5MB，便於 Email 寄送", aria: "勾選精簡版分析報告 PDF", tip: "立即匯出精簡版 PDF 報告" },
    { id: "chkExpRepMd", type: "rep-md", title: "完整分析報告", ext: ".md", desc: "結構化純文字完整分析結論", aria: "勾選完整分析報告 Markdown", tip: "立即匯出分析報告 Markdown" },
  ]},
  { title: "診斷", items: [
    { id: "chkExpAiMd", type: "ai-md", title: "AI 智能診斷報告", ext: ".md", desc: "LLM 製程根因推理與工程改進行動", aria: "勾選 AI 智能診斷報告 Markdown", tip: "立即匯出 AI 報告 Markdown" },
  ]},
  { title: "問題與管制清單", items: [
    { id: "chkExpIssXlsx", type: "iss-xlsx", title: "問題偵測缺陷清單", ext: ".xlsx", desc: "完整問題統計與 Excel 試算表", aria: "勾選問題清單 Excel", tip: "立即匯出問題清單 Excel" },
    { id: "chkExpIssCsv", type: "iss-csv", title: "問題清單資料庫", ext: ".csv", desc: "輕量化 CSV 缺陷數據與指標", aria: "勾選問題清單 CSV", tip: "立即匯出問題清單 CSV" },
    { id: "chkExpStatsCsv", type: "stats-csv", title: "管制圖異常焊墊清單", ext: ".csv", desc: "偏離 ±3σ 管制界限之焊墊統計清單", aria: "勾選管制圖異常焊墊 CSV", tip: "立即匯出管制圖 CSV" },
    { id: "chkExpBoardCsv", type: "board-csv", title: "各板統計彙總表", ext: ".csv", desc: "每塊基板之均值、標準差與合格率", aria: "勾選各板良率彙總 CSV", tip: "立即匯出各板良率 CSV" },
    { id: "chkExpDefCsv", type: "def-csv", title: "不良焊墊明細表", ext: ".csv", desc: "違反規格上下限之焊墊明細數值", aria: "勾選不良焊墊明細 CSV", tip: "立即匯出不良焊墊 CSV" },
  ]},
  { title: "比較與改善", items: [
    { id: "chkExpDfmCsv", type: "dfm-csv", title: "DFM 鋼板開孔建議表", ext: ".csv", desc: "寬深比、面積比檢驗與開孔尺寸修正", aria: "勾選 DFM 鋼板開孔建議表 CSV", tip: "立即匯出 DFM 建議 CSV" },
    { id: "chkExpDfmMd", type: "dfm-md", title: "DFM 改善建議說明書", ext: ".md", desc: "開孔設計修正說明與 IPC 建議", aria: "勾選 DFM 改善建議說明書 Markdown", tip: "立即匯出 DFM 說明 Markdown" },
    { id: "chkExpCmpMd", type: "cmp-md", title: "試產回合比較報告", ext: ".md", desc: "跨回合前後對比與製程改善結論", aria: "勾選試產回合比較報告 Markdown", tip: "立即匯出對比結論 Markdown" },
    { id: "chkExpCorrJson", type: "correction-json", title: "印刷機補償參數", ext: ".json", desc: "錫膏印刷機自動閉環偏移修正參數", aria: "勾選印刷機補償參數 JSON", tip: "立即匯出補償參數 JSON" },
  ]},
  { title: "板面快照", items: [
    { id: "chkExpSnap3d", type: "snap-3d", title: "3D 錫膏模擬高解析快照", ext: ".png", desc: "全板 3D 錫膏厚度分佈立體渲染截圖", aria: "勾選 3D 錫膏模擬快照 PNG", tip: "立即匯出 3D 快照 PNG" },
  ]},
];

function setupExportCenter() {
  const modal = $("#exportCenterModal");
  if (!modal) return;
  const host = $("#exportGroupsHost");
  if (host && !host.children.length) {
    host.innerHTML = EXPORT_GROUPS.map(g => `<section class="export-group-card">
      <h4 class="m-0 mb-8" style="font-size:var(--fs-body)">${esc(g.title)}</h4>
      <div class="export-items-grid">${g.items.map(it => `<div class="exp-item-card">
        <label class="exp-item-main" for="${esc(it.id)}">
          <input type="checkbox" id="${esc(it.id)}" class="exp-item-chk" data-type="${esc(it.type)}" aria-label="${esc(it.aria)}">
          <span class="exp-item-info">
            <span class="exp-item-title">${esc(it.title)} <span class="pill na">${esc(it.ext)}</span></span>
            <span class="exp-item-desc">${esc(it.desc)}</span>
          </span>
        </label>
        <button type="button" class="btn-sm" data-exp-act="${esc(it.type)}" title="${esc(it.tip)}">下載</button>
      </div>`).join("")}</div>
    </section>`).join("");
  }

  function updateSelectedCount() {
    const checked = modal.querySelectorAll(".exp-item-chk:checked");
    const all = modal.querySelectorAll(".exp-item-chk");
    const countEl = $("#exportSelectedCount");
    if (countEl) countEl.textContent = checked.length;
    const chkAll = $("#chkExportSelectAll");
    if (chkAll) {
      chkAll.checked = (checked.length === all.length && all.length > 0);
      chkAll.indeterminate = (checked.length > 0 && checked.length < all.length);
    }
  }

  function open() {
    const cur = typeof curRun === "function" ? curRun() : null;
    const src = cur && typeof runSrc === "function" ? runSrc(cur) : null;
    const part = (src && src.part) || (S && S.part) || "未指定料號";
    const rev = (src && src.rev) || "";
    const lot = (src && src.lot) || (S && S.lot) || "未指定批號";
    const rowCount = (S && S.rows && S.rows.length) ? S.rows.length : 0;
    const summaryEl = $("#exportCenterSummary");
    if (summaryEl) {
      summaryEl.textContent = `料號：${part}${rev ? ` (${rev})` : ""} · 批號：${lot} · 焊墊筆數：${rowCount.toLocaleString()}`;
    }
    updateSelectedCount();
    openModal("exportCenterModal", "#btnDownloadStandardBundle");
  }
  __set_openExportCenterModal(open);

  function close() {
    closeModal("exportCenterModal");
  }
  __set_closeExportCenterModal(close);

  const closeBtn = $("#exportCenterClose");
  if (closeBtn) closeBtn.onclick = close;

  const closeBottomBtn = $("#btnExportCenterCloseBottom");
  if (closeBottomBtn) closeBottomBtn.onclick = close;

  modal.addEventListener("click", e => {
    const actBtn = e.target.closest("[data-exp-act]");
    if (actBtn) {
      triggerExportByType(actBtn.dataset.expAct);
    }
  });

  const chkAll = $("#chkExportSelectAll");
  if (chkAll) {
    chkAll.onchange = () => {
      const val = chkAll.checked;
      modal.querySelectorAll(".exp-item-chk").forEach(c => { c.checked = val; });
      updateSelectedCount();
    };
  }

  modal.querySelectorAll(".exp-item-chk").forEach(chk => {
    chk.onchange = updateSelectedCount;
  });

  const btnStandard = $("#btnDownloadStandardBundle");
  if (btnStandard) {
    btnStandard.onclick = () => {
      if (!needData()) return;
      toast("開始匯出標準試產交付包（PDF + XLSX + DFM CSV）");
      downloadDeliverablesQueue(["rep-pdf", "iss-xlsx", "dfm-csv"]);
    };
  }

  const btnSelected = $("#btnDownloadSelected");
  if (btnSelected) {
    btnSelected.onclick = () => {
      const checked = modal.querySelectorAll(".exp-item-chk:checked");
      if (!checked || !checked.length) {
        toast("請先勾選欲匯出的交付項目");
        return;
      }
      const types = Array.from(checked).map(c => c.dataset.type).filter(Boolean);
      if (!needData()) return;
      toast(`開始批次匯出 ${types.length} 項交付物`);
      downloadDeliverablesQueue(types);
    };
  }
}




/* 測試用：只有測試在載入前設定 window.SPI_TEST_HOOK 時才公開內部函式 */

function pdfFileName(){
  const src=runSrc(curRun());
  const part=safeFn((src&&src.part)||S.part||"SAMPLE");
  const lot=safeFn((src&&src.lot)||S.lot||S.source||"LOT");
  const ts=formatUtc8Date(new Date(),"YYYYMMDD-HHmm");
  return "SPI-SPC_"+part+"_"+lot+"_"+ts+".pdf";
}
function specDownloadInfo(rec){const raw=rec&&rec.ver!=null?String(rec.ver).trim():"",hasVersion=!!raw&&!/^(?:undefined|null)$/i.test(raw),version=hasVersion?safeFn(raw):"",filename="料號規格_"+safeFn(rec&&rec.part)+"_"+(hasVersion?"v"+version:"版本未知")+".json";
  return{filename,warning:hasVersion?"":"這筆規格紀錄沒有版本號；匯出檔名已標示「版本未知」"}}




const initHash=(location.hash||"").slice(1);
export { EXPORT_GROUPS, initHash, pdfFileName, setupExportCenter, specDownloadInfo };

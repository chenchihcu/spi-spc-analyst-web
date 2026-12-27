/* render/print.mjs */
import { S, formatUtc8Date } from "../core/core.mjs";
import { safeFn } from "./problem-map.mjs";
import { resolveReportIdentity } from "./report-identity.mjs";

function pdfFileName(src=null){
  // 與 PDF 封面共用同一識別解析；缺值檔名以 NA 表示，不假裝有值
  const id=resolveReportIdentity(src, S);
  const part=safeFn(id.part), lot=safeFn(id.lot);
  const ts=formatUtc8Date(new Date(),"YYYYMMDD-HHmm");
  return "SPI-SPC_"+part+"_"+lot+"_"+ts+".pdf";
}
export { pdfFileName };

/* render/print.mjs */
import { S, formatUtc8Date } from "../core/core.mjs";
import { safeFn } from "./problem-map.mjs";
import { curRun } from "../ui/data-import.mjs";
import { runSrc } from "../ui/records-db.mjs";

function pdfFileName(src=runSrc(curRun())){
  const part=safeFn((src&&src.part)||S.part||"SAMPLE");
  const lot=safeFn((src&&src.lot)||S.lot||S.source||"LOT");
  const ts=formatUtc8Date(new Date(),"YYYYMMDD-HHmm");
  return "SPI-SPC_"+part+"_"+lot+"_"+ts+".pdf";
}
export { pdfFileName };

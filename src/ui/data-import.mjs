/* ui/data-import.mjs */
import { S, csvTable, safeId } from "../core/core.mjs";
import { decodeBytes, parsePlacement, placeSizeErr } from "../domain/measure-file.mjs";
import { RecDB } from "./records-db.mjs";

/* ---------- 試產回合 ---------- */
const esc=x=>String(x??"").replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
function curRun(){return (S.runs&&S.runs.find(r=>r.id===S.runId))||null}
async function saveControlledPlacement(fl,part,rev,side,unit){
  if(RecDB.mode!=="cloud")throw new Error("請先登入並連線到雲端資料庫");
  if(!RecDB.isAdmin){await RecDB.list();if(!RecDB.isAdmin)throw new Error("只有管理者可以上傳座標檔")}
  if(!part||!rev||!side||!unit)throw new Error("請填寫正式料號與版次，並選擇面別與單位");
  if(!/\.csv$/i.test(fl.name))throw new Error("目前受控上傳只接受 CSV 原始檔");
  const u8=new Uint8Array(await readBuf(fl)),tab=csvTable(decodeBytes(u8)),res=parsePlacement(tab,unit,side);
  const sizeErr=placeSizeErr(res.items,unit);if(sizeErr)throw new Error(sizeErr);
  const rec=await RecDB.create({kind:"place",part,rev,side,unit,name:safeId(fl.name),comps:res.items.length},u8);
  return{rec,tab,res,u8};
}
function readBuf(fl){if(fl.arrayBuffer)return fl.arrayBuffer();return new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error);r.readAsArrayBuffer(fl)})}
export { curRun, esc, saveControlledPlacement };

/* next/shell.mjs */
import { S, anKey } from "../core/core.mjs";
import { $, css } from "./dom.mjs";
import { zonePadCounts, zoneRectOf } from "../domain/stencil-view.mjs";

/* 版本單一來源：主頁標題的版本與更新時間，報告與匯出一律讀這裡 */
/* 離線版（tools/build-offline.mjs 產生）：不連雲端、不存檔，匯入只在記憶體分析；網站版沒有此旗標，維持雲端受控匯入 */

const APP={get ver(){return ($("#appVer")||{}).textContent||""},get built(){return ($("#appBuilt")||{}).textContent||""}};

const charts={};
function mk(id,cfg){if(charts[id])charts[id].destroy();if(!window.Chart)return;const c=document.getElementById(id);if(!c||!c.offsetParent)return;charts[id]=new window.Chart(c,cfg)}
function chartCaptionFontPx(){
  try{
    const raw=getComputedStyle(document.documentElement).getPropertyValue("--fs-caption").trim();
    const n=parseFloat(raw);
    return Number.isFinite(n)?n:12;
  }catch(e){return 12}
}
function baseOpts(extra={}){const ink=css("--muted"),grid=css("--grid"),coarse=typeof window!=="undefined"&&window.matchMedia&&window.matchMedia("(pointer:coarse)").matches;return Object.assign({responsive:true,maintainAspectRatio:false,animation:false,
  ...(coarse?{elements:{point:{hitRadius:24,hoverRadius:8}}}:{}),
  plugins:{legend:{display:false},tooltip:{titleFont:{family:"IBM Plex Mono"},bodyFont:{family:"IBM Plex Mono"}}},
  scales:{x:{ticks:{color:ink,font:{family:"IBM Plex Mono",size:chartCaptionFontPx()},maxRotation:0,autoSkipPadding:6},grid:{color:grid}},y:{ticks:{color:ink,font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:grid}}}},extra)}
/* 鋼板厚度只在「資料與規格 → 鋼板規格設定」修改（只保留一處，避免兩邊不一致）；頂端按鈕直接帶過去 */

/* ---------- 階梯鋼板區域 ---------- */
const ZCOL=["#3D6E8F","#B5652B","#7A5BA6","#2C7A4C","#B5487A","#8A7A2C"];
function zoneRect(z){return zoneRectOf(z,S.rows)}
function zoneCounts(){return zonePadCounts(S)}
const EXT_STATS_CACHE=new WeakMap();
function getExtStats(kind,computeFn,extraKey=""){
  if(!S.rows)return null;
  let m=EXT_STATS_CACHE.get(S.rows);
  if(!m){m=new Map();EXT_STATS_CACHE.set(S.rows,m);}
  const k=kind+"|"+anKey(S)+(extraKey?"|"+extraKey:"");
  if(m.has(k))return m.get(k);
  const v=computeFn();
  if(m.size>80)m.clear();
  m.set(k,v);
  return v;
}
export { APP, ZCOL, baseOpts, chartCaptionFontPx, getExtStats, mk, zoneCounts, zoneRect, charts };

// 匯入欄位定義與判讀規則的單一正本（P1-1）。改這裡後執行 node tools/sync-import-schema.mjs；
// spi-spc.html 內嵌同一份內容（移除行首 export），lib/controlled-import.mjs 直接匯入。

/* [欄位鍵, 顯示名稱, 欄名別名]；順序即自動對應的優先順序 */
export const FIELDS=[
 ["board","板號 / 條碼",["board","boardid","板號","板","pcb","pcbid","barcode","boardno","serial","boardbarcode","pcbno","板序"]],
 ["panel","拼板號 Panel",["panel","panelid","拼板","拼板號","array","arrayid","panelno"]],
 ["figure","子板號 Figure",["figure","figureid","子板","子板號","block","blockid","piece","subboard","boardindex","arrayindex"]],
 ["comp","元件位號",["comp","component","componentid","元件","refdes","ref","位號","partname","reference","元件位號","位號欄","designator","location"]],
 ["pkg","封裝（元件群組）",["package","pkg","parttype","footprint","封裝","partdecal","pattern","元件群組","群組","group","componentgroup","compgroup","partgroup","packagetype"]],
 ["pin","腳位",["pin","pinnumber","pinno","腳位","pinid"]],
 ["pad","焊墊 ID",["pad","padid","padno","焊墊","焊盤","padname"]],
 ["x","X 座標 mm",["x","posx","座標x","xpos","centerx","locationx"]],
 ["y","Y 座標 mm",["y","posy","座標y","ypos","centery","locationy"]],
 ["volume","體積 %",["volume","體積","vol","volumepct","volume%","volumeratio"]],
 ["height","高度",["height","高度","h","heightum","hgt","heightavg"]],
 ["area","面積 %",["area","面積","areapct","area%","arearatio"]],
 ["offx","X 偏移",["offsetx","offx","x偏移","shiftx","xoffset","xshift","deltax","dx"]],
 ["offy","Y 偏移",["offsety","offy","y偏移","shifty","yoffset","yshift","deltay","dy"]],
 ["padl","焊墊長 mm",["padl","padlength","padsizex","焊墊長","焊墊x"]],
 ["padw","焊墊寬 mm",["padw","padwidth","padsizey","焊墊寬","焊墊y"]],
 ["apl","開孔長 mm",["apl","aperturel","aperturelength","aperturex","aperturesizex","開孔長","開孔x","sizex"]],
 ["apw","開孔寬 mm",["apw","aperturew","aperturewidth","aperturey","aperturesizey","開孔寬","開孔y","sizey"]],
 ["stroke","刮刀方向",["stroke","direction","printdirection","刮刀方向","方向","squeegee","squeegeedirection","printdir"]],
 ["date","日期",["date","日期","inspdate"]],
 ["time","時間",["time","時間","insptime","timestamp","datetime","date time","inspectiontime","檢測時間"]],
 ["pressure","刮刀壓力",["pressure","壓力","printpressure","squeegeepressure","刮刀壓力"]],
 ["speed","印刷速度",["speed","速度","printspeed","印刷速度","squeegeespeed"]],
 ["sep","分離速度",["sep","sepspeed","separationspeed","分離速度","snapoffspeed","separation"]],
 ["bridgegap","橋接間距 µm",["bridgegap","gap","橋接間距","錫膏間距","soldergap","mingap","padgap"]],
 ["bridgemargin","橋接裕度 %",["bridgemargin","bridgerisk","橋接裕度","間距比","gapmargin","gapratio"]],
 ["peaking","拉尖高 µm",["peaking","dogear","拉尖","拉尖高","尖峰高","peakheight","tailing"]],
 ["coplanarity","共面度 µm",["coplanarity","flatness","共面度","平整度","surfaceflatness","topflatness"]],
 ["coverage","覆蓋率 %",["coverage","coverageratio","覆蓋率","潤濕覆蓋","padcoverage"]],
 ["slump","坍塌量 µm",["slump","slumpmargin","坍塌","坍塌量","邊緣擴散","collapse","spreading"]]];
export const NUMF=["x","y","volume","height","area","offx","offy","padl","padw","apl","apw","pressure","speed","sep","bridgegap","bridgemargin","peaking","coplanarity","coverage","slump"];

/* 識別字串（板號、焊墊、元件、判定碼、名稱）只保留可見文字：去除 < > " ' ` &，避免匯入資料被當成 HTML 執行 */
export const safeId=x=>x==null?x:(typeof x==="string"&&!/[<>"'`&]/.test(x)?x.trim():String(x).replace(/[<>"'`&]/g,"").trim());
export const normH=h=>String(h||"").replace(/\u03BC/g,"\u00B5").toLowerCase().replace(/[\s_()（）\[\]\-.:/%]/g,"").replace(/(µm|um|mm)$/,"");
export function autoMap(head){const n=head.map(normH),map={};for(const[k,,al]of FIELDS){const i=n.findIndex((h,j)=>al.includes(h)&&!Object.values(map).includes(j));if(i>=0)map[k]=i}
  // 板號欄若其實是拼板，且另有子板欄時，交給 panel/figure 組合
  return map}
/* 依別名優先順序找欄位 */
export const findCol=(n,al)=>{for(const a of al){const i=n.indexOf(a);if(i>=0)return i}return-1};

/* 受控座標檔（Layout 匯出的元件座標）欄名 */
export const PLACE_COLS={
  ref:["refdes","designator","ref","reference","位號","componentid","component","partname"],
  x:["x","xmm","xmil","xin","centerx","centerxmm","centerxmil","midx","posx","xpos","locationx","座標x"],
  y:["y","ymm","ymil","yin","centery","centerymm","centerymil","midy","posy","ypos","locationy","座標y"],
  pkg:["parttype","package","footprint","pkg","封裝","partdecal","pattern"],
  side:["layer","side","面別","面","tb","mirror"],
  rot:["orient","rotation","rot","angle","角度"]};
/* 通用量測檔的面別欄（只有伺服器受控匯入檢查） */
export const MEASURE_SIDE_COLS=["side","layer","面別"];
/* 面別欄的值 → "TOP"／"BOT"／""（無法判讀）。涵蓋 TopLayer、BottomLayer、BTM、T／B、頂／底 */
export const placementSide=v=>{const s=String(v??"").trim();return/bot|底|(^|[^a-z])(btm|b)([^a-z]|$)/i.test(s)?"BOT":/top|頂|正|(^|[^a-z])t([^a-z]|$)/i.test(s)?"TOP":""};
export function headerPlaceUnit(head){const xy=head.filter(h=>/^(?:x|y|center[xy]|mid[xy]|pos[xy]|[xy]pos|location[xy])/i.test(String(h).trim()));
  const found=new Set(xy.flatMap(h=>/\bmil\b|_mil|\(mil\)/i.test(h)?["mil"]:/\binch\b|\(in\)|_in\b/i.test(h)?["inch"]:/\bmm\b|_mm\b/i.test(h)?["mm"]:[]));
  return found.size===1?[...found][0]:found.size>1?"conflict":""}

/* 加工廠橫排格式（一列一焊墊、各板量測橫向排列） */
export const WIDE_KEY_COLS={comp:["componentid","component","comp","refdes","designator","location","位號","元件","元件位號","ref","reference","partname","位號欄"],
  pad:["padid","pad","pinid","pin","焊墊","padno","padname","焊盤","pinno","pinnumber","腳位"]};
/* 找出「名稱＋板序號」欄，例如 Height(%)1、Volume(%)12、Result3；同一名稱至少出現 2 次才算 */
export function wideCols(head){const m={};head.forEach((h,i)=>{const x=String(h).trim().match(/^(.*?\D)\s*(\d{1,3})$/);if(x)(m[x[1]]=m[x[1]]||{})[+x[2]]=i});
  const bases=Object.keys(m).filter(b=>Object.keys(m[b]).length>=2);return bases.length?{bases,m}:null}
export const wideRole=b=>{const k=normH(b);return/^height|高度/.test(k)?"h":/^volume|體積/.test(k)?"v":/^area|面積/.test(k)?"a":/^(offsetx|offx|shiftx|xoffset)/.test(k)?"ox":/^(offsety|offy|shifty|yoffset)/.test(k)?"oy":/^(result|判定|judge|status)/.test(k)?"r":null};
export function isWide(head){const w=wideCols(head);return!!(w&&w.bases.some(b=>["h","v","a"].includes(wideRole(b))))}

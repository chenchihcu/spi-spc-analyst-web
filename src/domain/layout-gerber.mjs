/* domain/layout-gerber.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import * as GERBER from "../../lib/gerber-pads.mjs";
import { realXY } from "../core/spatial.mjs";
/* ---------- 板面圖檔（Gerber）套用到回合：docs/spec-gerber-layout-rfc.md ----------
   只把「零件 → 焊墊索引」與精簡幾何存在 run.info.layout；不改量測列（腳位順序未知，不寫入 x／y） */
const LAYOUT_LAYER_NAME={paste:"錫膏層",copper:"銅箔層",outline:"板框"};
/** 由量測列整理零件：鍵與問題地圖 partMapKey 相同（含子板），座標檔中心（沒有時取該子板實測焊墊座標平均）、焊墊數、腳位名 */
function layoutPartsFromRows(rows){const by=new Map();
  for(const r of rows){if(r.comp==null||r.comp==="")continue;const key=JSON.stringify([r.figure??"","comp",r.comp]);let p=by.get(key);
    if(!p){p={key,ref:String(r.comp),x:NaN,y:NaN,pads:new Set(),real:new Map()};by.set(key,p)}
    if(r.pad!=null)p.pads.add(String(r.pad));
    if(!Number.isFinite(p.x)&&Number.isFinite(r.componentX)&&Number.isFinite(r.componentY)){p.x=r.componentX;p.y=r.componentY}
    if(realXY(r)&&!p.real.has(r.pad))p.real.set(r.pad,[r.x,r.y])}
  return[...by.values()].map(p=>{let{x,y}=p;
    if(!Number.isFinite(x)&&p.real.size){x=0;y=0;for(const[a,b]of p.real.values()){x+=a;y+=b}x/=p.real.size;y/=p.real.size}
    const pre=p.ref+"-",pins=[...p.pads].map(s=>s.startsWith(pre)?s.slice(pre.length):s);
    return{key:p.key,ref:p.ref,x,y,n:Math.max(1,p.pads.size),pins}})}
/** 對應用的焊墊：有錫膏層用錫膏層，否則用銅箔層；排除 X2 標為導通孔、導體等非印刷物件 */
function layoutPadSet(layers){const src=layers.paste?"paste":layers.copper?"copper":"";if(!src)return{src,pads:[]};
  const bad=new Set(GERBER.GERBER_NON_PAD_FN);return{src,pads:layers[src].pads.filter(p=>!bad.has(p.fn))}}
const r3=v=>Math.round(v*1000)/1000;
function layoutGeomPads(pads){return pads.map(p=>{const o={x:r3(p.x),y:r3(p.y),w:r3(p.w),h:r3(p.h),s:p.shape};
  if(p.shape==="p"&&p.poly){const st=Math.max(1,Math.ceil(p.poly.length/48));o.poly=p.poly.filter((_,i)=>i%st===0).map(([a,b])=>[r3(a),r3(b)])}
  return o})}
/** 依量測列與已解析圖層建立 run.info.layout；layers：{paste?,copper?,outline?}（parseGerber 結果），ids：[{id,sha256,layer,name}] */
function buildLayoutInfo(rows,layers,ids,source){const{src,pads}=layoutPadSet(layers),parts=layoutPartsFromRows(rows);
  const info={ids,source,src,level:"none",tf:null,rate:0,total:parts.length,matched:{},pinPad:{},unresolved:[],at:{},geom:null};
  if(!src){info.error="需要錫膏層或銅箔層才能標示焊墊";return info}
  /* 座標檔不分子板：各子板同一位號中心相同，只對應一次再展開到各子板，避免被判為焊墊重疊 */
  const groups=new Map();for(const p of parts){const g=`${p.ref}\u0000${p.x}\u0000${p.y}\u0000${p.n}`;let a=groups.get(g);if(!a)groups.set(g,a=[]);a.push(p)}
  const uniq=[...groups.values()].map(a=>({...a[0],id:a[0].key})),members=new Map([...groups.values()].map(a=>[a[0].key,a]));
  const m=GERBER.matchLayoutParts(uniq,pads),matched={},pinPad={},unresolved=[];
  for(const[id,idx]of Object.entries(m.matched))for(const p of members.get(id)){matched[p.key]=idx;if(m.pinPad[id])pinPad[p.key]=m.pinPad[id]}
  for(const u of m.unresolved)for(const p of members.get(u.id)||[])unresolved.push({key:p.key,ref:p.ref,reason:u.reason});
  Object.assign(info,{level:m.level,tf:m.tf,rate:m.rate,matched,pinPad,unresolved,tried:m.tried||null,shared:[...groups.values()].some(a=>a.length>1)});
  if(m.tf)for(const u of unresolved){const p=parts.find(q=>q.key===u.key);if(p&&Number.isFinite(p.x))info.at[u.key]=GERBER.layoutTransform(m.tf,p.x,p.y).map(r3)}
  /* 鋼板開孔（只來自錫膏層）：同一零件全部開孔形狀、尺寸、面積相同才收；尺寸不一（例：QFN 散熱墊）或被清除圖形切除者列出，不猜 */
  info.ap={};info.apMixed=[];
  if(src==="paste")for(const[key,idx]of Object.entries(matched)){const ps=idx.map(k=>pads[k]),p0=ps[0];
    const same=ps.every(p=>!p.complex&&p.shape===p0.shape&&Math.abs(p.L-p0.L)<=1e-3&&Math.abs(p.W-p0.W)<=1e-3&&Math.abs(p.area-p0.area)<=p0.area*.005);
    if(same&&p0.area>0&&p0.perim>0)info.ap[key]=[+p0.L.toFixed(4),+p0.W.toFixed(4),p0.shape,+p0.area.toFixed(5),+p0.perim.toFixed(5)];else info.apMixed.push(key)}
  const outline=layers.outline?layers.outline.draws.map(s=>s.map(r3)):[];
  const bg=src==="paste"&&layers.copper?layoutGeomPads(layers.copper.pads):[];
  const all=[...pads.map(p=>[p.x-p.w/2,p.y-p.h/2,p.x+p.w/2,p.y+p.h/2]),...outline.map(s=>[Math.min(s[0],s[2]),Math.min(s[1],s[3]),Math.max(s[0],s[2]),Math.max(s[1],s[3])])];
  let box=null;for(const b of all)box=box?[Math.min(box[0],b[0]),Math.min(box[1],b[1]),Math.max(box[2],b[2]),Math.max(box[3],b[3])]:b.slice();
  info.geom={pads:layoutGeomPads(pads),bg,outline,box:box&&box.map(r3)};
  return info}
/** 對應結果的一行說明（地圖狀態列、匯入提示共用） */
function layoutStatusText(L){if(!L)return"";const n=Object.keys(L.matched||{}).length,u=(L.unresolved||[]).length,src=LAYOUT_LAYER_NAME[L.src]||"";
  if(L.error)return L.error;
  if(L.level==="none")return`板面圖檔與座標檔對不上（${L.tried?`${L.tried.accepted}／${L.tried.parts} 顆零件對上`:"沒有可對應的零件"}），未套用`;
  const how=L.level==="pad"?"逐焊墊標示":L.level==="ref"?"依圖檔位號標示零件":"依零件標示；無法對應到單一焊墊";
  const tf=L.tf&&(L.tf.o||L.tf.tx||L.tf.ty)?`；已${L.tf.o>=4?"鏡像、":""}${L.tf.o%4?`旋轉 ${(L.tf.o%4)*90}°、`:""}平移 ${L.tf.tx}, ${L.tf.ty} mm`:"";
  return`${src} · ${how} · ${n} 顆零件對上${u?`，${u} 顆對不上`:""}${tf}${L.shared?" · 座標檔不分子板，各子板標在同一份焊墊":""}${L.source==="lookup"?" · 依料號版次套用":""}`}
export { LAYOUT_LAYER_NAME, buildLayoutInfo, layoutGeomPads, layoutPadSet, layoutPartsFromRows, layoutStatusText, r3 };

/* domain/state.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { compXY, realXY } from "../core/xy.mjs";
/* ============ 狀態 ============ */
const METRICS={volume:{label:"體積",short:"體積",unit:"%"},height:{label:"高度",short:"高度",get unit(){return S.heightUnit==="unknown"?"單位未知":"µm"}},hpct:{label:"高度 % 鋼板厚",short:"高度%厚",unit:"%"},area:{label:"面積",short:"面積",unit:"%"},offx:{label:"X 偏移",short:"X 偏移",unit:"µm"},offy:{label:"Y 偏移",short:"Y 偏移",unit:"µm"}};
const DEF_SPECS={volume:{lsl:70,usl:130,tgt:100},height:{lsl:90,usl:150,tgt:120},hpct:{lsl:75,usl:125,tgt:100},area:{lsl:70,usl:130,tgt:100},offx:{lsl:-75,usl:75,tgt:0},offy:{lsl:-75,usl:75,tgt:0}};
const DEFECTS={INS:"少錫（體積 < LSL）",EXC:"多錫（體積 > USL）",BRG:"面積過大（連錫風險，面積 > USL）",LOWA:"面積不足（面積 < LSL）",LOWH:"高度不足",HIH:"高度過高 / 拉尖",OFF:"印刷偏移"};
const ALL_GRP="__ALL__";
const isAllGrp=g=>g===ALL_GRP||g==="ALL";
/* windows-parity：改由 lib/windows-parity.mjs 匯入 */
/* spi-stats-ext：改由 lib/spi-stats-ext.mjs 匯入 */
/* gerber-pads：改由 lib/gerber-pads.mjs 匯入（GERBER 命名空間） */
const S={rows:[],metrics:[],metric:"volume",group:ALL_GRP,comp:null,chart:"xbars",relChart:"specScatter",pad:null,board:null,specSrc:"sample",partSpec:null,specDraft:null,specsG:null,sqDir:"Y",specs:JSON.parse(JSON.stringify(DEF_SPECS)),stencil:120,heightUnit:"um",htol:{lo:75,hi:125},step:{on:false,zones:[{id:1,name:"BGA 減薄區",mode:"group",group:"U2 BGA",x0:36,y0:8,x1:48,y1:20,t:100}]},selZone:1,wipe:5,aperture:{groups:{}},geometryPads:null,padCoverage:null,pendingVerify:false,runVendor:"generic",ovCapSnap:null,ovCapSnapKey:"",source:"範例資料",tab:"issues",sub:"import",issuesSub:"list",controlSub:"uni",deepSub:"var",improveSub:"compare",F:[],issLv:"all",issEnt:null,pmapSelection:null,ctx:null,colorMode:"status",heatMode:"avg",sim3dMode:"real",comp3dMode:"off",exag:20,ghost:true,bridgeWarn:true,csAxis:"X",selectedPad:null,A:null,ai:"",aiModel:"",duo:{active:false,posture:"folded",mode:"master-detail",leftTab:"issues",rightTab:"sim3d",thumbSide:"right",pinnedPad:null,dockOpen:false}};
/* N27：只看傳入 st 的 heightUnit；METRICS.height.unit getter 讀全域 S，st 與 S 不同步時會污染 */
function metricUnit(k,st=S){if(k==="height")return st&&st.heightUnit==="unknown"?"單位未知":"µm";return (METRICS[k]&&METRICS[k].unit)||""}


/* 階梯鋼板：由上而下第一個符合的區域生效，否則用基礎厚度 */
function zoneOf(r,st){if(!st.step||!st.step.on)return null;for(const z of st.step.zones){if(!(z.t>0))continue;
  if(z.mode==="group"){if(r.group===z.group)return z}
  else{const xa=Math.min(z.x0,z.x1),xb=Math.max(z.x0,z.x1),ya=Math.min(z.y0,z.y1),yb=Math.max(z.y0,z.y1);if(realXY(r)?r.x>=xa&&r.x<=xb&&r.y>=ya&&r.y<=yb
      /* 只有元件座標（受控座標檔）的資料：區域標明 by:"comp" 時，元件中心在框內就整顆算進去。以前建立的區域沒有這個標記，維持原本結果 */
      :z.by==="comp"&&compXY(r)&&r.componentX>=xa&&r.componentX<=xb&&r.componentY>=ya&&r.componentY<=yb)return z}}return null}
/* 由高度 % 匯入的回合（立榮格式 Height(%)）：基礎鋼板厚度由 from 改為 to 時，每列依自身有效厚度（階梯區域厚度不隨基礎厚度變）換算 µm 高度，高度 % 不變。回傳換算的列數 */
function rescaleHpct(rows,from,to,st){if(!(from>0)||!(to>0)||from===to)return 0;let n=0;
  for(const r of rows)if(r.height!=null&&isFinite(r.height)){const z=st?zoneOf(r,st):null,k=z?1:to/from;if(k!==1){r.height=r.height*k;n++}}return n}
function padThk(r,st){const z=zoneOf(r,st);return z?z.t:st.stencil||120}
/* 規格一律由使用者定義（料號規格）；範例資料使用內建示範規格。元件群組覆寫存在 specsG（已補齊全板值的完整規格） */
function specOfGroup(st,g,m){if(m==="height"&&st.heightUnit==="unknown")return null;const G=st.specsG&&st.specsG[g];return G&&G[m]?G[m]:st.specs[m]}
export { ALL_GRP, DEFECTS, DEF_SPECS, METRICS, S, isAllGrp, metricUnit, padThk, rescaleHpct, specOfGroup, zoneOf };

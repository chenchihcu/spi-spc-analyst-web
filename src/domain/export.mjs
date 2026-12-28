/* domain/export.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { f, fmtNowUtc8 } from "../core/analyze.mjs";
import { LVL_MAP, detectIssues, focusedProblemsMd } from "../core/issues.mjs";
import { SPI_KB_RULES_LOAD_ERROR, SPI_KB_RULES_VERSION, SPI_PROCESS_KB_RULES } from "../core/stats-base.mjs";
import { currentGroupBasis } from "./import.mjs";
import { scopeLabel, scopeNote } from "./scope.mjs";
import { S } from "./state.mjs";
import { APP_BUILT, APP_VERSION } from "../../lib/version.mjs";
/* 匯出 CSV：文字以 = + - @ 或定位／換行字元開頭時前面加 '，避免在 Excel 開啟時被當成公式執行；純數值（含 -1.5、+3%）維持數值 */
function toCSV(rows){return rows.map(r=>r.map(v=>{let s=v==null?"":String(v);if(typeof v==="string"&&/^[=+\-@\t\r]/.test(s)&&!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?%?$/i.test(s))s="'"+s;return/[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s}).join(",")).join("\n")}

function overallVerdict(st,F){
  if(!F)F=detectIssues(st);
  if(F&&F.meta&&F.meta.verdict){
    const v=F.meta.verdict,A=st&&st.A;
    if(A&&A.stable===null){const reason=`X̄ 管制穩定性無法判定：${A.xs&&A.xs.reason||"X̄ 圖界限不可用"}`,reasons=(v.reasons||[]).slice();if(!reasons.includes(reason))reasons.push(reason);const level=v.level==="ok"?"warn":v.level,label={ok:"正常",warn:"警示",ng:"異常"}[level];return{verdict:label,level,label,worst:v.worstCap,worstCap:v.worstCap,reasons}}
    return{verdict:v.label,level:v.level,label:v.label,worst:v.worstCap,worstCap:v.worstCap,reasons:v.reasons};
  }
  if(!F.length&&!(st&&st.rows&&st.rows.length)&&!(st&&st.A&&st.A.N))return{verdict:"無法判定",level:"warn",label:"無法判定",worst:null,worstCap:null,reasons:["無量測資料，無法判定"]};
  const ngCards=F.filter(x=>x.lv==="ng"||x.level==="嚴重"),warnCards=F.filter(x=>x.lv==="warn"||x.level==="警示");
  let vLevel="ok",reasons=[];
  if(ngCards.length){vLevel="ng";reasons.push(`有 ${ngCards.length} 張嚴重問題卡`);}
  else if(warnCards.length){vLevel="warn";reasons.push(`有 ${warnCards.length} 張警示問題卡`);}
  const A=st&&st.A;if(A&&A.stable===null){vLevel=vLevel==="ok"?"warn":vLevel;reasons.push(`X̄ 管制穩定性無法判定：${A.xs&&A.xs.reason||"X̄ 圖界限不可用"}`)}
  const label={ok:"正常",warn:"警示",ng:"異常"}[vLevel]||"正常";
  return{verdict:label,level:vLevel,label,worst:null,worstCap:null,reasons};
}

/* 判定規格來源（報告、PDF、AI 資料與各匯出檔共用同一段文字） */
function specSrcText(){
  if(S.specSrc==="sample")return"示範規格（範例資料，非使用者定義）";
  const p=S.partSpec;if(S.specSrc==="part"&&p&&p.offline)return`離線規格 ${p.part}（未存檔，SHA-256 ${String(p.sha||"").slice(0,12)}）`;
  if(S.specSrc==="part"&&p)return`料號規格 ${p.part} v${p.ver}（SHA-256 ${String(p.sha||"").slice(0,12)}）${p.stencilRef&&p.stencilRef!==S.stencil?`；規格存檔時鋼板厚度 ${p.stencilRef} µm，本回合 ${S.stencil} µm`:""}${S.runPart&&S.runPart!==p.part?`；⚠ 規格料號 ${p.part} 與本回合料號 ${S.runPart} 不同`:""}`;
  return"尚未套用料號規格";
}
const ISS_CSV_COLS=["no","level","category","title","rule_id","rule_name","metric","boards","subboard","group","group_basis","refdes","pads","observed","limit","z","p","facts","inference","confidence","action","corroborated_by","same_phenomenon","explained_pads","spec_source","case_id","case_title"];
function issuesCsv(F,groupBasis=currentGroupBasis()){
  const toS=v=>v==null?"":Array.isArray(v)?v.join("; "):String(v);
  return toCSV([
    ISS_CSV_COLS,
    ...F.map(x=>[
      x.no!=null?x.no:x.id,
      x.level||(LVL_MAP&&LVL_MAP[x.lv])||x.lv,
      x.category||x.cat,
      x.title,
      x.rule_id||"不適用",
      x.rule_name||"不適用",
      x.metric||"不適用",
      toS(x.boards)||"不適用",
      toS(x.subboard)||"不適用",
      toS(x.group)||"不適用",
      groupBasis,
      toS(x.refdes)||"不適用",
      toS(x.pads)||"不適用",
      toS(x.observed)||"不適用",
      toS(x.limit)||"不適用",
      x.z!=null?x.z:"不適用",
      x.p!=null?x.p:"不適用",
      toS(x.facts)||"不適用",
      x.inference||x.cause||"不適用",
      x.confidence||x.conf||"不適用",
      x.action||"不適用",
      toS(x.corroborated_by!=null?x.corroborated_by:x.corrob),
      toS(x.same_phenomenon),
      toS(x.explained_pads),
      specSrcText(),
      x.case_id!=null?x.case_id:"",
      x.case_title||""
    ])
  ]);
}

const CRC32_TABLE = new Uint32Array(256);
for(let i=0; i<256; i++){
  let c = i;
  for(let k=0; k<8; k++) c = ((c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1));
  CRC32_TABLE[i] = c >>> 0;
}
function crc32(bytes){
  let c = 0xFFFFFFFF;
  for(let i=0; i<bytes.length; i++) c = (c >>> 8) ^ CRC32_TABLE[(c ^ bytes[i]) & 0xFF];
  return ((c ^ 0xFFFFFFFF) >>> 0);
}
function createZipStored(files){
  const te = typeof TextEncoder !== "undefined" ? new TextEncoder() : { encode: s => new Uint8Array(Buffer.from(s, "utf8")) };
  const entries = files.map(f => {
    const data = typeof f.data === "string" ? te.encode(f.data) : f.data;
    const name = te.encode(f.name);
    const crc = crc32(data);
    return { name, data, crc, len: data.length };
  });
  let totalLocal = 0;
  for(const e of entries) totalLocal += 30 + e.name.length + e.len;
  let totalCD = 0;
  for(const e of entries) totalCD += 46 + e.name.length;
  const out = new Uint8Array(totalLocal + totalCD + 22);
  const dv = new DataView(out.buffer);
  let p = 0;
  const offsets = [];
  for(const e of entries){
    offsets.push(p);
    dv.setUint32(p, 0x04034b50, true); p += 4;
    dv.setUint16(p, 20, true); p += 2;
    dv.setUint16(p, 0x0800, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint32(p, e.crc, true); p += 4;
    dv.setUint32(p, e.len, true); p += 4;
    dv.setUint32(p, e.len, true); p += 4;
    dv.setUint16(p, e.name.length, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    out.set(e.name, p); p += e.name.length;
    out.set(e.data, p); p += e.len;
  }
  const cdStart = p;
  for(let i=0; i<entries.length; i++){
    const e = entries[i];
    dv.setUint32(p, 0x02014b50, true); p += 4;
    dv.setUint16(p, 20, true); p += 2;
    dv.setUint16(p, 20, true); p += 2;
    dv.setUint16(p, 0x0800, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint32(p, e.crc, true); p += 4;
    dv.setUint32(p, e.len, true); p += 4;
    dv.setUint32(p, e.len, true); p += 4;
    dv.setUint16(p, e.name.length, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint32(p, 0, true); p += 4;
    dv.setUint32(p, offsets[i], true); p += 4;
    out.set(e.name, p); p += e.name.length;
  }
  const cdSize = p - cdStart;
  dv.setUint32(p, 0x06054b50, true); p += 4;
  dv.setUint16(p, 0, true); p += 2;
  dv.setUint16(p, 0, true); p += 2;
  dv.setUint16(p, entries.length, true); p += 2;
  dv.setUint16(p, entries.length, true); p += 2;
  dv.setUint32(p, cdSize, true); p += 4;
  dv.setUint32(p, cdStart, true); p += 4;
  dv.setUint16(p, 0, true); p += 2;
  return out;
}
function issuesXlsx(F,groupBasis=currentGroupBasis()){
  const toS=v=>v==null?"":Array.isArray(v)?v.join("; "):String(v);
  const scope=scopeNote(S);   // 只看部分板、群組或元件時第一列寫明範圍，與 CSV 相同
  const rows = [
    ...(scope?[["分析範圍",scope]]:[]),
    ISS_CSV_COLS,
    ...F.map(x=>[
      x.no!=null?x.no:x.id,
      x.level||(LVL_MAP&&LVL_MAP[x.lv])||x.lv,
      x.category||x.cat,
      x.title,
      x.rule_id||"不適用",
      x.rule_name||"不適用",
      x.metric||"不適用",
      toS(x.boards)||"不適用",
      toS(x.subboard)||"不適用",
      toS(x.group)||"不適用",
      groupBasis,
      toS(x.refdes)||"不適用",
      toS(x.pads)||"不適用",
      toS(x.observed)||"不適用",
      toS(x.limit)||"不適用",
      x.z!=null?x.z:"不適用",
      x.p!=null?x.p:"不適用",
      toS(x.facts)||"不適用",
      x.inference||x.cause||"不適用",
      x.confidence||x.conf||"不適用",
      x.action||"不適用",
      toS(x.corroborated_by!=null?x.corroborated_by:x.corrob),
      toS(x.same_phenomenon),
      toS(x.explained_pads),
      specSrcText(),
      x.case_id!=null?x.case_id:"",
      x.case_title||""
    ])
  ];
  function colRef(idx){
    let s = "";
    idx++;
    while(idx > 0){
      const m = (idx - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      idx = Math.floor((idx - m) / 26);
    }
    return s;
  }
  // C16：清 XML 1.0 非法控制字元（匯入檔名/位號可能帶入），否則 Excel 報損毀；以 � 取代保留位置
  const escXml = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,"\uFFFD").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  // C16：欄寬依表頭/內容估計（上限 48）＋凍結首列
  const widths = ISS_CSV_COLS.map((h, c) => Math.min(48, Math.max(10, h.length + 2, ...rows.slice(1, 201).map(r => String(r[c] ?? "").length))));
  const colsXml = `<cols>${widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`;
  let sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${colsXml}<sheetData>`;
  for(let r=0; r<rows.length; r++){
    const rowNum = r + 1;
    sheetXml += `<row r="${rowNum}">`;
    const row = rows[r];
    for(let c=0; c<row.length; c++){
      const val = row[c];
      const cellRef = colRef(c) + rowNum;
      if(val == null || val === "") continue;
      // C16：% 字串只在已知數值欄（observed/limit）轉數值百分比，其他欄的「50%」是文字標籤不轉型
      if(r > 0 && (c === 13 || c === 14) && typeof val === "string" && /^[+-]?\d+(?:\.\d+)?%$/.test(val.trim())){
        const num = parseFloat(val) / 100;
        sheetXml += `<c r="${cellRef}" s="1"><v>${num}</v></c>`;
      } else if(typeof val === "number" && isFinite(val)){
        sheetXml += `<c r="${cellRef}"><v>${val}</v></c>`;
      } else {
        sheetXml += `<c r="${cellRef}" t="inlineStr"><is><t>${escXml(val)}</t></is></c>`;
      }
    }
    sheetXml += `</row>`;
  }
  sheetXml += `</sheetData></worksheet>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="10" formatCode="0.00%"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`;
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const wbRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const wbXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Issues" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  return createZipStored([
    { name: "[Content_Types].xml", data: contentTypesXml },
    { name: "_rels/.rels", data: relsXml },
    { name: "xl/_rels/workbook.xml.rels", data: wbRelsXml },
    { name: "xl/workbook.xml", data: wbXml },
    { name: "xl/styles.xml", data: stylesXml },
    { name: "xl/worksheets/sheet1.xml", data: sheetXml }
  ]);
}

function fmKbEsc(s){return String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function fmKbHeadHtml(){
  if(typeof SPI_KB_RULES_LOAD_ERROR!=="undefined"&&SPI_KB_RULES_LOAD_ERROR)return `<p class="pill warn" style="margin:0 0 8px">SPI 製程對應知識庫規則無法載入：${fmKbEsc(SPI_KB_RULES_LOAD_ERROR)}</p>`;
  const ver=typeof SPI_KB_RULES_VERSION!=="undefined"?SPI_KB_RULES_VERSION:"";
  return `<p class="note" style="margin:0 0 8px">SPI 製程對應知識庫規則 <span class="mono">v${fmKbEsc(ver)}</span></p>`;
}
function fmKbDetailsHtml(ruleIds){
  if(!ruleIds||!ruleIds.length)return "";
  const body=ruleIds.map(rid=>{const rObj=SPI_PROCESS_KB_RULES.find(x=>x.id===rid);
    if(!rObj)return `<div><b class="mono">${fmKbEsc(rid)}</b></div>`;
    return `<div style="margin:4px 0"><b class="mono">${fmKbEsc(rid)}</b>（${fmKbEsc(rObj.type)}）：${fmKbEsc(rObj.desc)}<br><span style="color:var(--muted)">原因：${rObj.causes.map(fmKbEsc).join("；")}｜建議：${fmKbEsc(rObj.action)}</span></div>`}).join("");
  return `<div style="margin-top:6px;padding:6px 10px;background:var(--surface2);border-radius:4px;font-size:var(--fs-caption)"><b style="color:var(--ink)">SPI 製程對應知識庫規則：</b>${body}</div>`;
}

/** 問題清單 Markdown。版本與建置時間由呼叫端傳入（domain 層不讀畫面，健檢 M12）；沒傳時用 APP_VERSION／APP_BUILT */
function issuesMd(F, st, meta = {}){
  if(!F)F=(st&&st.F)||S.F||[];
  if(!st)st=S;
  const ver=meta.ver!=null?meta.ver:APP_VERSION;
  const built=meta.built!=null?meta.built:APP_BUILT;
  const src=st.source||"";
  const sten=st.stencil||"";
  const stepOn=st.step&&st.step.on;
  /* N11：與完整報告/CSV/XLSX 一致，表頭帶整體判定結論與規格來源；判定依本清單（範圍內發現）計算 */
  const vd=overallVerdict(st,F);
  const ngN=F.filter(x=>x.lv==="ng"||x.level==="嚴重").length,warnN=F.filter(x=>x.lv==="warn"||x.level==="警示").length;
  return `# SPI 問題偵測清單

- 版本：${ver} · 系統更新 ${built} · 產生時間：${fmtNowUtc8()}
- 資料來源：${src}；鋼板 ${sten} µm${stepOn?"（階梯）":""}
- 分析範圍：${typeof scopeLabel==="function"?scopeLabel(st):"全部元件"}
- 整體判定：${vd.label}（問題 ${F.length} 項：嚴重 ${ngN}、警示 ${warnN}）${vd.reasons&&vd.reasons.length?" · 原因："+vd.reasons.join("；"):""}
- 規格來源：${specSrcText()}

`+focusedProblemsMd(F,"##")+`## 統計發現清單

`+F.map(x=>`## #${x.no!=null?x.no:x.id}［${x.level||(typeof LVL_MAP!=="undefined"&&LVL_MAP[x.lv])||x.lv}］${x.title}

- 面向：${x.category||x.cat}｜規則：${x.rule_id}（${x.rule_name}）｜量測項目：${x.metric}
- 板號：${x.boards}｜子板：${x.subboard}｜元件群組：${x.group}｜元件位號：${x.refdes}｜焊墊：${x.pads}
- 觀測值：${x.observed}｜界限／規格：${x.limit}｜z：${x.z}｜p：${x.p}
- 事實：
${(x.facts||[]).map(t=>"  - "+t).join("\n")}
- 推論（信心 ${x.confidence||x.conf}）：${x.inference||x.cause}
- 建議動作：${x.action}
- 跨面向佐證：${(x.corroborated_by||x.corrob||[]).length?(x.corroborated_by||x.corrob).map(i=>"#"+i).join("、"):"無"}${(x.same_phenomenon||[]).length?`；同一現象：${x.same_phenomenon.map(i=>"#"+i).join("、")}`:""}${(x.explained_pads||[]).length?`；已解釋焊墊：${x.explained_pads.join("；")}`:""}
`).join("\n")+fmMd(F,st);
}
function fmMd(F, st){
  if(!F)F=(st&&st.F)||S.F||[];
  const Me=F.meta||(S.F&&S.F.meta);if(!Me||!Me.modes)return"";
  return `\n## 失效模式交叉比對

規則：至少兩個獨立面向支持、含必要面向且無矛盾，才判「可能」。單板異常共 ${Me.tests} 次檢定（門檻依板數校準），全無異常時預期約 ${f(Me.expFA,1)} 次誤報；此數字只涵蓋單板異常。

| 候選失效模式 | 判讀 | 支持面向 | 證據與製程知識庫規則 |
|---|---|---|---|
`+Me.modes.map(m=>`| ${m.name} | ${m.verdict} | ${(m.dims||[]).join("、")||"—"} | ${[m.need||"",...(m.sup||[]).map(e=>"✓ "+e.d+"："+e.txt),...(m.con||[]).map(e=>"✗ "+e.d+"："+e.txt),...(m.rules&&m.rules.length?[`規則來源：${m.rules.join("、")}`]:[])].filter(Boolean).join("<br>").replace(/\|/g,"／")} |`).join("\n")+"\n";
}
export { CRC32_TABLE, ISS_CSV_COLS, crc32, createZipStored, fmKbDetailsHtml, fmKbEsc, fmKbHeadHtml, fmMd, issuesCsv, issuesMd, issuesXlsx, overallVerdict, specSrcText, toCSV };

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { loadCore, baseState } = require("./_load.js");
const c = loadCore();
const st = (rows, extra={}) => baseState(c,{rows,metrics:["volume","height","area"],metric:"volume",...extra});
const row=(board,pad,group,volume)=>({board,pad,comp:group,group,volume,height:120,area:100});
const src=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("N1 無資料板別交叉不可判ok",()=>{
  const A=c.analyze(st([]));
  assert.equal(A.xv.rows.find(x=>x.k==="板別交叉").st,"na");
});
test("N1 X̄無法判定仍列P′越界板與真正原因",()=>{
  const rows=[];
  for(let b=1;b<=20;b++){rows.push(row("B"+b,"P1","G1",100));rows.push(row("B"+b,"P2","G2",b===10?200:100));}
  const A=c.analyze(st(rows)),xv=A.xv.rows.find(x=>x.k==="板別交叉");
  assert.equal(xv.st,"na");
  assert.match(xv.ev,/B10/);
  assert.match(xv.ev,/組內自由度不足/);
  assert.doesNotMatch(xv.ev,/板數不足/);
});
test("N2 混合群組排除揭露",()=>{
  const rows=[];
  for(let b=1;b<=10;b++){for(let i=0;i<20;i++)rows.push(row("B"+b,"P"+i,"G_OK",100+(i%5)-2));rows.push(row("B"+b,"Q1","G_TINY",100));}
  const A=c.analyze(st(rows));
  assert.ok(A.cap.ppmExpAllExcl>=1);
  assert.match(A.xv.rows.find(x=>x.k==="製程能力").ev,/排除|未納入/);
});
test("N2 排除群組揭露限長topList 10",()=>{
  const rows=[];
  for(let b=1;b<=10;b++){for(let i=0;i<20;i++)rows.push(row("B"+b,"P"+i,"G_OK",100+(i%5)-2));for(let g=0;g<15;g++)rows.push(row("B"+b,"Q"+g,"G_T"+g,100));}
  const ev=c.analyze(st(rows)).xv.rows.find(x=>x.k==="製程能力").ev;
  assert.match(ev,/另 5 個/);
  assert.doesNotMatch(ev,/G_T14/);
});
test("N3 EWMA與CUSUM sigma不可用 rejected（板平均相同、σ NaN）",()=>{
  const rows=[];
  for(let b=1;b<=8;b++){rows.push(row("B"+b,"P1","G1",90));rows.push(row("B"+b,"P2","G2",110));}
  const A=c.analyze(st(rows));
  assert.equal(A.ewma.rejected,true);
  assert.match(A.ewma.reason,/σ|變異|自由度/);
  assert.equal(A.cusum.rejected,true);
  assert.match(A.cusum.reason,/σ|變異|自由度/);
  assert.ok(A.cusum.pts.every(p=>!isFinite(p.cp)&&!isFinite(p.cm)));
});
test("N4 匯出空清單無資料不可正常",()=>{
  const S=st([]);S.A=null;
  assert.notEqual(c.overallVerdict(S,[]).level,"ok");
});
test("N5 DFM無量測不可ok",()=>{
  const rows=[{board:"B1",pad:"P1",comp:"U1",group:"G",volume:null,height:120,area:100,w:.5,d:.5}];
  const d=c.dfmTable(st(rows))[0];
  assert.equal(d.st,"na");
  assert.equal(d.lvl,"無法判定");
});
test("N5 DFM幾何高風險無體積保留判定並註明缺體積",()=>{
  const rows=[{board:"B1",pad:"P1",comp:"U1",group:"G",volume:null,height:120,area:100,w:.2,d:.2}];
  const d=c.dfmTable(st(rows))[0];
  assert.ok(Math.abs(d.ar-0.42)<0.01,`ar=${d.ar}`);
  assert.equal(d.st,"ng");
  assert.equal(d.lvl,"高");
  assert.match(d.acts.map(a=>a.act+a.why).join("；"),/無體積|缺體積/);
});
test("N5 na消費端寫無法判定、長條不畫低風險綠",()=>{
  assert.match(src("src/next/report-export.mjs"),/d\.st===['"]na['"]\?['"]無法判定['"]/);
  assert.match(src("src/render/problem-map.mjs"),/d\.st===['"]na['"]\?['"]無法判定['"]/);
  const imp=src("src/next/improve.tsx");
  assert.match(imp,/無法判定:\s*"na"/);
  assert.match(imp,/x\.lvl === "低" \? "z-ok" : "mute-bar"/);
});
test("N6 群組名ALL匯入改名不碰撞",()=>{
  const csv="Board,Package,RefDes,Pin,Volume,Height,Area\nB1,ALL,U1,1,100,120,100\nB1,ALL,U1,2,101,120,100";
  const out=c.parseCSV(csv);
  assert.ok(out.rows.every(r=>r.group!=="ALL"),JSON.stringify(out.rows.map(r=>r.group)));
  assert.deepEqual(out.read.renamedGroups,[{from:"ALL",to:"ALL_USER"}]);
});
test("N6 ALL與既有ALL_USER不併群組、讀檔紀錄寫改名",()=>{
  const csv="Board,Package,RefDes,Pin,Volume,Height,Area\nB1,ALL,U1,1,100,120,100\nB1,ALL_USER,U2,1,100,120,100\nB1,ALL_USER_2,U3,1,100,120,100";
  const out=c.parseCSV(csv),byComp=Object.fromEntries(out.rows.map(r=>[r.comp,r.group]));
  assert.equal(byComp.U2,"ALL_USER");
  assert.equal(byComp.U3,"ALL_USER_2");
  assert.notEqual(byComp.U1,"ALL");
  assert.notEqual(byComp.U1,"ALL_USER");
  assert.notEqual(byComp.U1,"ALL_USER_2");
  assert.deepEqual(out.read.renamedGroups,[{from:"ALL",to:byComp.U1}]);
  assert.match(src("src/next/engine-read.mjs"),/renamedGroups/);
});
test("N7 匯入時間以Asia/Taipei解讀",()=>{
  const csv="Board,RefDes,Pin,Volume,Height,Area,Date,Time\nB1,U1,1,100,120,100,2026-12-26,08:00:00";
  const out=c.parseCSV(csv);
  assert.equal(out.rows[0].ts,Date.parse("2026-12-26T08:00:00+08:00"));
});
test("N7 分鐘秒未補零也以Asia/Taipei解讀",()=>{
  for(const [t,iso] of [["8:5","2026-12-26T08:05:00+08:00"],["8:5:3","2026-12-26T08:05:03+08:00"]]){
    const csv=`Board,RefDes,Pin,Volume,Height,Area,Date,Time\nB1,U1,1,100,120,100,2026-12-26,${t}`;
    assert.equal(c.parseCSV(csv).rows[0].ts,Date.parse(iso),t);
  }
});

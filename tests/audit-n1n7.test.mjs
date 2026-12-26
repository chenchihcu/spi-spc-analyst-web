import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { loadCore, baseState } = require("./_load.js");
const c = loadCore();
const st = (rows, extra={}) => baseState(c,{rows,metrics:["volume","height","area"],metric:"volume",...extra});
const row=(board,pad,group,volume)=>({board,pad,comp:group,group,volume,height:120,area:100});

test("N1 無資料板別交叉不可判ok",()=>{
  const A=c.analyze(st([]));
  assert.equal(A.xv.rows.find(x=>x.k==="板別交叉").st,"na");
});
test("N2 混合群組排除揭露",()=>{
  const rows=[];
  for(let b=1;b<=10;b++){for(let i=0;i<20;i++)rows.push(row("B"+b,"P"+i,"G_OK",100+(i%5)-2));rows.push(row("B"+b,"Q1","G_TINY",100));}
  const A=c.analyze(st(rows));
  assert.ok(A.cap.ppmExpAllExcl>=1);
  assert.match(A.xv.rows.find(x=>x.k==="製程能力").ev,/排除|未納入/);
});
test("N3 EWMA sigma不可用 rejected",()=>{
  const rows=[];for(let b=1;b<=6;b++)rows.push(row("B"+b,"P1","G",100));
  const A=c.analyze(st(rows));
  assert.equal(A.ewma.rejected,true);
  assert.match(A.ewma.reason,/σ|變異|自由度/);
});
test("N4 匯出空清單無資料不可正常",()=>{
  const S=st([]);S.A=null;
  assert.notEqual(c.overallVerdict(S,[]).level,"ok");
});
test("N5 DFM無量測不可ok",()=>{
  const rows=[{board:"B1",pad:"P1",comp:"U1",group:"G",volume:null,height:120,area:100,w:.5,d:.5}];
  const d=c.dfmTable(st(rows))[0];
  assert.notEqual(d.st,"ok");
});
test("N6 群組名ALL匯入改名不碰撞",()=>{
  const csv="Board,Package,RefDes,Pin,Volume,Height,Area\nB1,ALL,U1,1,100,120,100\nB1,ALL,U1,2,101,120,100";
  const out=c.parseCSV(csv);
  assert.ok(out.rows.every(r=>r.group!=="ALL"),JSON.stringify(out.rows.map(r=>r.group)));
});
test("N7 匯入時間以Asia/Taipei解讀",()=>{
  const csv="Board,RefDes,Pin,Volume,Height,Area,Date,Time\nB1,U1,1,100,120,100,2026-12-26,08:00:00";
  const out=c.parseCSV(csv);
  assert.equal(out.rows[0].ts,Date.parse("2026-12-26T08:00:00+08:00"));
});

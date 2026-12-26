import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const { loadCore, baseState }=require('./_load.js');
const C=loadCore();
const row=(extra={})=>({board:'B1',figure:'1',comp:'U1',pad:'P1',group:'G',volume:100,height:120,area:100,offx:0,offy:0,pressure:4,speed:30,sep:2,...extra});
const state=rows=>baseState(C,{rows,specSrc:'sample',metric:'volume',group:'ALL',heightUnit:'um'});
test('診斷分母限規格可判定列，多代碼只計一次，保留缺值及零分母',()=>{
  const rows=[row({volume:200,height:300,area:200}),row({volume:null,height:null,area:null,offx:null,offy:null}),row({volume:100,height:null}),row({group:'NO',volume:100})];
  const st=state(rows);st.specsG={NO:{volume:{lsl:null,usl:null},height:{lsl:null,usl:null},area:{lsl:null,usl:null},offx:{lsl:null,usl:null},offy:{lsl:null,usl:null}}};
  const before=JSON.stringify(st),M=C.buildDiagnosticModel(st,{matrixBy:'group'}),g=M.cells.get('B1').get(JSON.stringify(['group','G']));
  assert.equal(g.n,2);assert.equal(g.bad,1);assert.equal(g.rate,.5);assert.equal(g.missing,1);assert.equal(g.partial,1);
  assert.equal(M.cells.get('B1').get(JSON.stringify(['group','NO'])).rate,null);assert.equal(JSON.stringify(st),before);
  const none=C.buildDiagnosticModel({...st,specSrc:'none'});assert.equal([...none.cells.get('B1').values()][0].rate,null);
});
test('跨子板相同位號分開；元件範圍、單邊面積規格與未知高度沿用既有語意',()=>{
  const st=state([row(),row({figure:'2'}),row({comp:'U2'})]);
  assert.equal(C.buildDiagnosticModel(st).entities.length,3);
  st.comp=C.compKeyOf(st.rows[1]);assert.equal(C.buildDiagnosticModel(st).rows.length,1);
  const only=state([row({volume:null,height:200,area:50,offx:null,offy:null})]);only.heightUnit='unknown';only.specs.area={lsl:70,usl:null};
  const c=[...C.buildDiagnosticModel(only).cells.get('B1').values()][0];assert.equal(c.n,1);assert.equal(c.bad,1);assert.equal(c.rate,1);/* B2：面積只有 LSL 也可判定，50<70 報 LOWA，與能力雙邊一致 */
});
test('盒鬚圖用 1.5 IQR，另列板數，方向缺值不做奇偶補值；因素排除 null 和空字串',()=>{
  const rows=[1,2,3,4,100].map((v,i)=>row({board:'B'+(i+1),volume:v,stroke:i===4?null:'F',pressure:i===0?null:i===1?'':4}));
  const M=C.buildDiagnosticModel(state(rows));assert.equal(M.box[0].lo,1);assert.equal(M.box[0].hi,4);assert.deepEqual([...M.box[0].out],[100]);assert.equal(M.box[0].boards,5);
  assert.equal(M.missingFactor,2);assert.equal(M.factors.length,3);assert.equal(M.factorComparable,false);
  const D=C.buildDiagnosticModel(state(rows),{boxBy:'stroke'});assert.equal(D.missingStroke,1);assert.equal(D.box[0].n,4);
});
test('製程因素按板、群組、實際值聚合，不把同板不同設定混為一點',()=>{
  const rows=[row({volume:80}),row({volume:120}),row({pressure:5,volume:60}),row({board:'B2'}),row({group:'H'})];
  const M=C.buildDiagnosticModel(state(rows));assert.equal(M.factors.length,4);assert.equal(M.factors[0].y,100);assert.equal(M.factors[0].n,2);assert.equal(M.factorComparable,true);
});
test('來源 ID、量測、板與實體可解析；模糊焊墊與無歸屬問題保留回合',()=>{
  const st=state([row(),row({figure:'2',board:'B2'}),row({pad:'UNIQUE',comp:'U2'})]);
  const s=C.diagnosticSource(st,{id:4,go:{metric:'height'},ents:['p:UNIQUE','b:B1']});assert.equal(s.issue,4);assert.equal(s.metric,'height');assert.equal(s.parts.length,1);assert.deepEqual([...s.boards],['B1']);
  const vague=C.diagnosticSource(st,{id:5,ents:['p:P1']});assert.equal(vague.parts.length,0);assert.ok(st.rows.every(r=>C.diagnosticMatch(r,{source:vague})));
  const drift=C.diagnosticSource(st,{id:6,ents:['drift:B2']});assert.deepEqual([...drift.boards],['B2']);
});

// issue #385 Claude Code 建議：C13 建立者/群組元件揭露、C5 降品質觸發、A1 小樣本箱、B4 用詞
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadEngine } from "./_engine-bundle.mjs";
const src=(p)=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("C13：無備註但有建立者要揭露；選群組/元件提醒連結含全部列",async()=>{
  const E=await loadEngine(),[run]=E.sampleRuns();
  const r={...run,cfg:{...run.cfg,partSpec:{id:"x",part:"DEMO",user:"someone",note:"",groups:{}}}};
  assert.match(E.shareDisclosureOf(r,null).join("；"),/料號規格資訊（含建立者）/);
  const r2={...run,cfg:{...run.cfg,partSpec:{id:"x",part:"DEMO",user:"",note:"備註",groups:{}}}};
  assert.match(E.shareDisclosureOf(r2,null).join("；"),/料號規格資訊（含規格備註）/);
  assert.doesNotMatch(E.shareDisclosureOf(r2,null).join("；"),/建立者/);
  const g=E.shareDisclosureOf(run,null,{group:"R 0603",comp:null,from:1,to:0}).join("；");
  assert.match(g,/目前選了群組.*連結仍含全部/);
  const c=E.shareDisclosureOf(run,null,{group:"ALL",comp:E.compsOf(run,"ALL")[0].key,from:1,to:0}).join("；");
  assert.match(c,/目前選了元件.*連結仍含全部/);
  const all=E.shareDisclosureOf(run,null,{group:"ALL",comp:null,from:1,to:0}).join("；");
  assert.doesNotMatch(all,/目前選了/);
});

test("A1：n<20 小樣本箱不變紅、另標示；圖例說明",()=>{
  const improve=src("src/next/improve.tsx");
  const line=improve.split("\n").find(l=>l.includes('testid="aoi-chart"'));
  assert.match(line,/b\.n<20/, "小樣本條件進 tones/tips");
  assert.match(improve,/樣本不足（n<20）/);
  assert.match(improve,/不以紅色標示|不變紅/);
});

test("B4：不用「差異確定為 0」，寫兩邊觀察到的不良皆為 0",()=>{
  const s=src("src/core/runs-compare.mjs");
  assert.doesNotMatch(s,/確定為 0/);
  assert.match(s,/兩邊觀察到的不良皆為 0/);
});

test("C5：liteLimit 可注入，降品質路徑可觸發（原始碼契約）",()=>{
  const s=src("src/render/problem-map.mjs");
  assert.match(s,/opts\.liteLimit/);
});

// 健檢 AI 冗餘碼：新版面不再出現雙重型別斷言、只為強制重繪的計數器、沒人用的匯出。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const files = (dir) => fs.readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((f) => /\.(mts|tsx|ts)$/.test(f) && !f.endsWith(".d.mts")).map((f) => `${dir}/${f}`);

test("src/next、src/app 沒有 as unknown as 雙重型別斷言", () => {
  for (const f of [...files("src/next"), ...files("src/app")]) assert.doesNotMatch(read(f), /as unknown as/, f);
});

test("App.tsx 沒有只為強制重繪的計數器（settingsTick）", () => {
  assert.doesNotMatch(read("src/next/App.tsx"), /settingsTick|void \w+Tick;/);
});

test("只在檔內使用的函式不匯出：sortable 的 applySort／sortBy、cloud 的 recordOf", () => {
  assert.doesNotMatch(read("src/next/sortable.ts"), /export function (applySort|sortBy)\b/);
  assert.doesNotMatch(read("src/next/cloud.mts"), /export function recordOf\b/);
});

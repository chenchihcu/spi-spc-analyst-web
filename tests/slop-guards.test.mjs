// 健檢 AI 冗餘碼：新版面不再出現雙重型別斷言、只為強制重繪的計數器、沒人用的匯出。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { pagesSource, PAGE_FILES, DETECT_FILES } from "./_sources.mjs";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const files = (dir) => fs.readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((f) => /\.(mts|tsx|ts)$/.test(f) && !f.endsWith(".d.mts")).map((f) => `${dir}/${f}`);

test("src/next、src/app 沒有 as unknown as 雙重型別斷言", () => {
  for (const f of [...files("src/next"), ...files("src/app")]) assert.doesNotMatch(read(f), /as unknown as/, f);
});

test("App.tsx 沒有只為強制重繪的計數器（settingsTick）", () => {
  assert.doesNotMatch(pagesSource(), /settingsTick|void \w+Tick;/);
});

test("只在檔內使用的函式不匯出：sortable 的 applySort／sortBy、cloud 的 recordOf", () => {
  assert.doesNotMatch(read("src/next/sortable.ts"), /export function (applySort|sortBy)\b/);
  assert.doesNotMatch(read("src/next/cloud.mts"), /export function recordOf\b/);
});

test("分頁與問題偵測的檔案都在原始碼檢查清單內", () => {
  const imported = (p) => [...read(p).matchAll(/from "\.\/([\w-]+\.(?:tsx?|mjs))"/g)].map((m) => m[1]);
  const pages = imported("src/next/App.tsx").filter((f) => /-page\.tsx$|^scope-bar\.tsx$|^run-state\.ts$/.test(f));
  assert.ok(pages.length >= 6);
  for (const f of pages) assert.ok(PAGE_FILES.includes(f), f);
  for (const f of imported("src/core/issues.mjs")) assert.ok(DETECT_FILES.includes(f), f);
});

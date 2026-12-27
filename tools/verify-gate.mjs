#!/usr/bin/env node
// 驗證閘門落地檢查（AGENTS.md「驗證閘門」節）：
// 1. 無參數：檢查閘門文件、PR 模板必填欄位與既有驗證入口齊全。
// 2. --pr-body <檔案>：檢查 PR 描述必填節與欄位，缺項 exit 1（BLOCKED）。
// 本工具只查「證據欄位是否齊全」，不取代各驗證入口本身的執行證據。
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const PR_REQUIRED = [
  "## 問題與範圍",
  "## 重現證據",
  "## 獨立預言機",
  "## 執行揭露",
  "### 指令（原文",
  "### 腳本（生成／批次改檔必填",
  "### diff 外操作與產物",
  "### 失敗與重跑",
  "### 未執行項目",
  "## 合併閘門（exact head）",
  "## 未驗證／待實測",
];

export function checkPrBody(body) {
  const missing = PR_REQUIRED.filter((s) => !body.includes(s));
  const empty = [];
  for (const field of ["執行者／工具：", "Base／Head：", "環境：", "核准："]) {
    const line = body.split("\n").find((l) => l.includes(field));
    if (line && line.trim().endsWith(field)) empty.push(field);
  }
  return { ok: missing.length === 0 && empty.length === 0, missing, empty };
}

export function checkRepo(root = ROOT) {
  const problems = [];
  const agents = existsSync(path.join(root, "AGENTS.md")) ? readFileSync(path.join(root, "AGENTS.md"), "utf8") : "";
  for (const s of ["## 驗證閘門", "重現閘門", "獨立預言機", "不變量閘門", "執行揭露閘門", "Exact-head 閘門", "正式審核閘門", "合併佇列閘門", "部署後閘門", "自我改善閘門", "閘門繞過 0"]) {
    if (!agents.includes(s)) problems.push(`AGENTS.md 缺「${s}」`);
  }
  const tplPath = path.join(root, ".github/pull_request_template.md");
  if (!existsSync(tplPath)) problems.push("缺 .github/pull_request_template.md");
  else {
    const r = checkPrBody(readFileSync(tplPath, "utf8"));
    if (r.missing.length) problems.push(`PR 模板缺節：${r.missing.join("、")}`);
  }
  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  for (const s of ["test", "lint", "typecheck", "golden:check", "release-check:scans", "verify:ui:ci", "verify:gate"]) {
    if (!pkg.scripts?.[s]) problems.push(`package.json 缺 script「${s}」`);
  }
  for (const f of ["tools/mutation-check.mjs", "tools/deploy-verify.mjs", "tools/pr-merge-sync.mjs"]) {
    if (!existsSync(path.join(root, f))) problems.push(`缺 ${f}`);
  }
  return { ok: problems.length === 0, problems };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--pr-body");
  if (i >= 0) {
    const file = process.argv[i + 1];
    if (!file || !existsSync(file)) { console.error("用法：node tools/verify-gate.mjs --pr-body <檔案>"); process.exit(2); }
    const r = checkPrBody(readFileSync(file, "utf8"));
    if (!r.ok) {
      if (r.missing.length) console.error(`BLOCKED 缺節：${r.missing.join("、")}`);
      if (r.empty.length) console.error(`BLOCKED 欄位留空：${r.empty.join("、")}`);
      process.exit(1);
    }
    console.log("verify-gate: PR 描述欄位齊全");
  } else {
    const r = checkRepo();
    if (!r.ok) { console.error("BLOCKED\n" + r.problems.join("\n")); process.exit(1); }
    console.log("verify-gate: 閘門文件、PR 模板與驗證入口齊全");
  }
}

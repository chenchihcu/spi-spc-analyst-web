#!/usr/bin/env node
// 驗證閘門落地檢查（AGENTS.md「驗證閘門」節）：
// 1. 無參數：檢查閘門文件、PR 模板必填欄位與既有驗證入口齊全。
// 2. --pr-body <檔案>：檢查 PR 描述必填節與欄位，缺項、空白或留著範本提示文字 exit 1（BLOCKED）。
//    --pr-event：同上，描述取自 GitHub Actions 的事件檔（.github/workflows/pr-description.yml）。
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

const FIELDS = ["執行者／工具：", "Base／Head：", "環境：", "核准：", "風險等級："];

/** 正式審核留言檢查（AGENTS.md 第 6 道）：高風險需 Claude Code＋醫電都正式通過，非高風險一位即可；
 * 作者自審不算，正式通過綁 exact head，同一審核者以最新結論為準。留言讀不到（null）回 BLOCKED 不假綠。 */
export function checkFormalReviews({ comments, author, head, risk, reviewers } = {}) {
  const problems = [];
  if (!Array.isArray(comments)) return { ok: false, problems: ["正式審核留言未驗證（讀不到 GitHub 留言）"] };
  if (!/^[0-9a-f]{40}$/i.test(head ?? "")) problems.push("exact head SHA 未驗證");
  const bound = (who) => reviewers?.[who]?.toLowerCase() || null;
  const needed = risk === "高" ? ["Claude Code", "醫電"] : ["Claude Code", "醫電"].filter((w) => bound(w));
  if (risk !== "高" && needed.length === 0) problems.push("審核者 login 未綁定（VERIFY_GATE_REVIEWER_LOGINS）");
  for (const who of risk === "高" ? needed : []) if (!bound(who)) problems.push(`${who} login 未綁定（VERIFY_GATE_REVIEWER_LOGINS）`);
  const latest = new Map();
  for (const c of comments) {
    // 嚴格格式：第一行結論、審查者行、head 行，引用/程式碼區塊/內文提及/有條件通過都不算
    const lines = String(c?.body ?? "").replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim());
    const verdict = /^審查結果：(通過|需修正)$/.exec(lines[0] ?? "")?.[1];
    const who = lines.map((l) => /^審查者：(Claude Code|醫電)$/.exec(l)?.[1]).find(Boolean);
    const sha = lines.map((l) => /^head：([0-9a-f]{40})$/i.exec(l)?.[1]?.toLowerCase()).find(Boolean);
    if (!verdict || !who || !sha) continue;
    if (!bound(who) || String(c.user ?? "").toLowerCase() !== bound(who)) continue; // login 未綁定或不符不算
    if (author && String(c.user).toLowerCase() === String(author).toLowerCase()) continue;
    latest.set(who, { verdict, sha });
  }
  if (risk === "高") {
    for (const who of needed) {
      const r = latest.get(who);
      if (!r) problems.push(`缺 ${who} 正式通過留言`);
      else if (r.verdict !== "通過") problems.push(`${who} 最新結論為需修正`);
      else if (r.sha !== String(head).toLowerCase()) problems.push(`${who} 正式通過未綁 exact head`);
    }
  } else {
    const okOne = needed.some((who) => { const r = latest.get(who); return r?.verdict === "通過" && r.sha === String(head).toLowerCase(); });
    if (!okOne) problems.push("缺一位正式通過留言（Claude Code 或醫電，綁 exact head、login 綁定、非作者）");
    if (needed.some((who) => latest.get(who)?.verdict === "需修正")) problems.push("有審核者最新結論為需修正");
  }
  return { ok: problems.length === 0, problems };
}

/** 解析 VERIFY_GATE_REVIEWER_LOGINS="Claude Code=<login>,醫電=<login>"；未設定回 {}（fail-closed） */
export function parseReviewerLogins(text) {
  const out = {};
  for (const part of String(text ?? "").split(",")) {
    const m = /^\s*(Claude Code|醫電)\s*=\s*([A-Za-z0-9-]+(?:\[bot\])?)\s*$/.exec(part);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/** 從 PR 描述讀風險等級；讀不到回 null（視同高風險 fail-closed 由呼叫端決定） */
export function parseRisk(body) {
  const m = /風險等級：\s*(高|非高)/.exec(String(body ?? ""));
  return m ? m[1] : null;
}

/** 高風險路徑（判定／權限／設定／共用模組／相依／遷移／部署）：命中即強制高風險，作者自報非高不得降級 */
const HIGH_RISK_PATH = [
  /^tools\//, /^\.github\//, /^\.claude\//, /^(AGENTS|CLAUDE)\.md$/,
  /^package(-lock)?\.json$/, /^(lib|src\/lib|functions\/_lib)\//,
  /^migrations\//, /\.sql$/, /^wrangler\.(toml|jsonc?)$/, /(^|\/)\.?env(\.|$)/,
  /(^|[\/_-])(auth|permission|security|quota|billing|payment|migration|deploy|config|settings)([\/_.-]|$)/i,
];
/** 風險判定：自報高、未自報、檔案清單讀不到（null）或 diff 命中高風險路徑皆為高；僅自報非高且清單已知無命中才是非高 */
export function classifyRisk({ declared, files } = {}) {
  if (declared !== "非高" || !Array.isArray(files)) return "高";
  return files.some((f) => HIGH_RISK_PATH.some((re) => re.test(String(f)))) ? "高" : "非高";
}

/** 去掉註解與換行差異後切成行；fenced 標記程式碼區塊內的行（裡面的 # 不是標題） */
function readLines(text) {
  let fence = "";
  return String(text ?? "").replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?(?:-->|$)/g, "").split("\n").map((raw) => {
    const line = raw.trim(), mark = /^(`{3,}(?=[^`]*$)|~{3,})/.exec(line)?.[1] || ""; // ```x``` 寫在同一行是行內程式碼，不是區塊開頭
    const fenced = !!fence || !!mark;
    if (!fence) fence = mark;
    else if (mark && mark[0] === fence[0] && mark.length >= fence.length && line === mark) fence = "";
    return { line, fenced, mark: !!mark };
  });
}
const isHeading = (l) => !l.fenced && /^#{1,6}\s/.test(l.line);
/** 表頭、分隔線與空白列不算內容 */
const isBlankRow = (s) => s.startsWith("|") && /^\d*$/.test(s.replace(/[\s|:-]/g, ""));

/** PR 描述檢查。template 有給時，範本的提示文字原封不動留著也算沒有填寫 */
export function checkPrBody(body, template = "") {
  const lines = readLines(body), tpl = readLines(template);
  const hints = new Set(tpl.filter((l) => l.line && !isHeading(l)).map((l) => l.line));
  const missing = [], empty = [];
  for (const s of PR_REQUIRED) {
    const at = lines.findIndex((l) => isHeading(l) && l.line.startsWith(s));
    if (at < 0) { missing.push(s); continue; }
    // 這一節自己的內容，加上底下的小節；大標題要到下一個同級標題才結束
    const level = /^#+/.exec(s)[0].length;
    let end = lines.findIndex((l, i) => i > at && isHeading(l) && /^#+/.exec(l.line)[0].length <= level);
    if (end < 0) end = lines.length;
    const filled = lines.slice(at + 1, end).some((l) => l.line && !isHeading(l) && !l.mark && !isBlankRow(l.line) && !hints.has(l.line));
    if (!filled) empty.push(s);
  }
  for (const field of FIELDS) {
    const l = lines.find((x) => !x.fenced && x.line.replace(/^[-*]\s*/, "").startsWith(field));
    if (!l) missing.push(field);
    else if (l.line.endsWith(field) || hints.has(l.line)) empty.push(field);
  }
  // 有提示文字的欄位（CI、正式審核等）留著範本原文也算沒填
  for (const l of tpl) {
    const label = !isHeading(l) && /^-\s*([^：]+：)/.exec(l.line)?.[1];
    if (label && !FIELDS.includes(label) && lines.some((x) => !x.fenced && x.line === l.line)) empty.push(label);
  }
  return { ok: missing.length === 0 && empty.length === 0, missing, empty };
}

const readTemplate = (root = ROOT) => {
  const p = path.join(root, ".github/pull_request_template.md");
  return existsSync(p) ? readFileSync(p, "utf8") : "";
};

export function checkRepo(root = ROOT) {
  const problems = [];
  const agents = existsSync(path.join(root, "AGENTS.md")) ? readFileSync(path.join(root, "AGENTS.md"), "utf8") : "";
  for (const s of ["## 驗證閘門", "重現閘門", "獨立預言機", "不變量閘門", "執行揭露閘門", "Exact-head 閘門", "正式審核閘門", "合併佇列閘門", "部署後閘門", "自我改善閘門", "閘門繞過 0", "高風險", "作者自審不算"]) {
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

/** 分頁抓全部留言（跟隨 Link rel=next）；任一頁失敗回 null，不漏審核留言也不假綠 */
export async function fetchAllComments(fetchFn, url, headers) {
  const all = [];
  for (let next = url, guard = 0; next; guard++) {
    if (guard > 100) return null;
    const res = await fetchFn(next, { headers });
    if (!res?.ok) return null;
    all.push(...(await res.json()).map((c) => ({ user: c.user?.login ?? c.user, body: c.body })));
    next = /<([^>]+)>;\s*rel="next"/.exec(res.headers?.get?.("link") ?? "")?.[1] ?? null;
  }
  return all;
}

/** 讀 PR 留言：VERIFY_GATE_COMMENTS_FILE（JSON 陣列）優先，否則 GitHub API；讀不到回 null（BLOCKED 不假綠） */
async function fetchComments(ev) {
  const f = process.env.VERIFY_GATE_COMMENTS_FILE;
  if (f && existsSync(f)) {
    try { return JSON.parse(readFileSync(f, "utf8")).map((c) => ({ user: c.user?.login ?? c.user, body: c.body })); } catch { return null; }
  }
  const repo = ev?.repository?.full_name, num = ev?.pull_request?.number;
  if (!repo || !num) return null;
  try {
    const headers = { accept: "application/vnd.github+json" };
    if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    return await fetchAllComments(fetch, `https://api.github.com/repos/${repo}/issues/${num}/comments?per_page=100`, headers);
  } catch { return null; }
}

/** 讀 PR 變更檔案清單：VERIFY_GATE_FILES_FILE（JSON 陣列）優先，否則 GitHub API 分頁；讀不到回 null（視同高風險） */
async function fetchChangedFiles(ev) {
  const f = process.env.VERIFY_GATE_FILES_FILE;
  if (f && existsSync(f)) {
    try { return JSON.parse(readFileSync(f, "utf8")).map((x) => x?.filename ?? x); } catch { return null; }
  }
  const repo = ev?.repository?.full_name, num = ev?.pull_request?.number;
  if (!repo || !num) return null;
  try {
    const headers = { accept: "application/vnd.github+json" };
    if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const all = [];
    for (let next = `https://api.github.com/repos/${repo}/pulls/${num}/files?per_page=100`, guard = 0; next; guard++) {
      if (guard > 100) return null;
      const res = await fetch(next, { headers });
      if (!res?.ok) return null;
      all.push(...(await res.json()).map((x) => x.filename));
      next = /<([^>]+)>;\s*rel="next"/.exec(res.headers?.get?.("link") ?? "")?.[1] ?? null;
    }
    return all;
  } catch { return null; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--pr-body"), event = process.argv.includes("--pr-event");
  if (i >= 0 || event) {
    const file = event ? process.env.GITHUB_EVENT_PATH : process.argv[i + 1];
    if (!file || !existsSync(file)) { console.error("用法：node tools/verify-gate.mjs --pr-body <檔案>，或在 GitHub Actions 的 pull_request 事件用 --pr-event"); process.exit(2); }
    const text = readFileSync(file, "utf8");
    const ev = event ? JSON.parse(text) : null;
    const body = event ? ev.pull_request?.body : text;
    // 只印固定的節名與欄位名，不印描述內容（描述是任何人都能寫的文字，可能夾帶 Actions 指令）
    const r = checkPrBody(body, readTemplate());
    if (!r.ok) {
      if (r.missing.length) console.error(`BLOCKED 缺少：${r.missing.join("、")}`);
      if (r.empty.length) console.error(`BLOCKED 沒有填寫：${r.empty.join("、")}`);
      console.error("請照 .github/pull_request_template.md 補齊 PR 說明；不適用的項目寫「無」或原因。改完說明會自動重新檢查。");
      process.exit(1);
    }
    if (event) {
      const risk = classifyRisk({ declared: parseRisk(body), files: await fetchChangedFiles(ev) }); // 自報非高但 diff 命中高風險路徑強制高，讀不到清單視同高
      const fr = checkFormalReviews({ comments: await fetchComments(ev), author: ev.pull_request?.user?.login, head: ev.pull_request?.head?.sha, risk, reviewers: parseReviewerLogins(process.env.VERIFY_GATE_REVIEWER_LOGINS) });
      if (!fr.ok) { console.error("BLOCKED 正式審核：" + fr.problems.join("、")); process.exit(1); }
    }
    console.log("verify-gate: PR 描述欄位齊全" + (event ? "，正式審核留言通過" : ""));
  } else {
    const r = checkRepo();
    if (!r.ok) { console.error("BLOCKED\n" + r.problems.join("\n")); process.exit(1); }
    console.log("verify-gate: 閘門文件、PR 模板與驗證入口齊全");
  }
}

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { checkPrBody, checkRepo, PR_REQUIRED } from "../tools/verify-gate.mjs";

test("verify-gate: repo 閘門文件、模板與入口齊全", () => {
  const r = checkRepo();
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
});

test("verify-gate: PR 模板本身通過欄位檢查（欄位待填除外）", () => {
  const tpl = readFileSync(new URL("../.github/pull_request_template.md", import.meta.url), "utf8");
  assert.deepEqual(checkPrBody(tpl).missing, []);
});

const tpl = readFileSync(new URL("../.github/pull_request_template.md", import.meta.url), "utf8");
const FIELDS = "- 執行者／工具：Claude Code\n- Base／Head：main a → head b\n- 環境：Linux\n- 核准：無\n- 風險等級：非高（測試夾具）\n";
/** 每一節都有內容的描述；over 可改掉某一節 */
const full = (over = {}) => PR_REQUIRED.map((s) => `${s}\n${over[s] ?? (s === "## 執行揭露" ? FIELDS : "無")}`).join("\n");

test("verify-gate: 每節都有內容才通過；CRLF 換行（網頁編輯）結果相同", () => {
  assert.deepEqual(checkPrBody(full(), tpl), { ok: true, missing: [], empty: [] });
  assert.equal(checkPrBody(full().replace(/\n/g, "\r\n"), tpl).ok, true);
});

test("verify-gate: 缺節、欄位留空或整行刪掉都判定 BLOCKED", () => {
  const blank = checkPrBody(full({ "## 執行揭露": FIELDS.replace("Claude Code", "") }), tpl);
  assert.deepEqual([blank.ok, blank.empty], [false, ["執行者／工具："]]);
  const gone = checkPrBody(full({ "## 執行揭露": "- 環境：Linux" }), tpl);
  assert.deepEqual(gone.missing, ["執行者／工具：", "Base／Head：", "核准：", "風險等級："]);
  assert.ok(checkPrBody("只有結論", tpl).missing.length > 0);
  for (const none of ["", null, undefined]) assert.equal(checkPrBody(none, tpl).ok, false);
});

test("verify-gate: 只貼標題、原封不動的範本、空白表格與註解都不算填寫", () => {
  assert.deepEqual(checkPrBody(PR_REQUIRED.join("\n"), tpl).empty.slice(0, PR_REQUIRED.length), PR_REQUIRED);
  const raw = checkPrBody(tpl, tpl);
  assert.equal(raw.ok, false);
  assert.deepEqual(PR_REQUIRED.filter((s) => !raw.empty.includes(s)), []);
  for (const fake of ["<!-- 之後補 -->", "| 1 |  |  |", "|---|---|", "```\n```"]) assert.deepEqual(checkPrBody(full({ "### 失敗與重跑": fake }), tpl).empty, ["### 失敗與重跑"], fake);
  const ci = "- CI：（run 連結＋exact head SHA，test＋responsiveness 雙綠）";
  assert.deepEqual(checkPrBody(full({ "## 合併閘門（exact head）": `${ci}\n- 正式審核：尚無` }), tpl).empty, ["CI："]);
});

test("verify-gate: 標題寫在程式碼區塊裡不算有這一節", () => {
  const body = full().replace("## 未驗證／待實測\n無", "```\n## 未驗證／待實測\n無\n```");
  assert.deepEqual(checkPrBody(body, tpl).missing, ["## 未驗證／待實測"]);
  // 同一行寫完的 ```x``` 不是區塊，後面的標題要照常認得；沒關閉的區塊則到文末都算程式碼（與 GitHub 顯示相同）
  assert.equal(checkPrBody(full({ "## 問題與範圍": "```npm test``` 修正" }), tpl).ok, true);
  assert.equal(checkPrBody(full({ "## 問題與範圍": "```js\nx\n~~~\n```\n修正" }), tpl).ok, true);
  assert.ok(checkPrBody(full({ "## 問題與範圍": "```js\nx" }), tpl).missing.length > 5);
});

test("verify-gate --pr-event: 從事件檔讀描述，紀錄不印描述內容（可能夾帶 Actions 指令）", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "gate-")), file = path.join(dir, "event.json");
  const cli = (body) => {
    writeFileSync(file, JSON.stringify({ repository: { full_name: "chenchihcu/spi-spc-analyst-web" }, pull_request: { body, number: 1, user: { login: "chenchihcu" }, head: { sha: "a".repeat(40) } } }));
    writeFileSync(file + ".comments", JSON.stringify([{ user: "yidian-bot", body: "審查結果：通過\n審查者：醫電\nhead：" + "a".repeat(40) }]));
    writeFileSync(file + ".files", JSON.stringify(["docs/readme.md"]));
    return spawnSync(process.execPath, ["tools/verify-gate.mjs", "--pr-event"], { encoding: "utf8", env: { ...process.env, GITHUB_EVENT_PATH: file, VERIFY_GATE_COMMENTS_FILE: file + ".comments", VERIFY_GATE_FILES_FILE: file + ".files", VERIFY_GATE_REVIEWER_LOGINS: "醫電=yidian-bot" } });
  };
  try {
    assert.equal(cli(full()).status, 0);
    const bad = cli("::error::HACK\n$(touch hacked)\n## 問題與範圍");
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /BLOCKED 缺少/);
    assert.ok(!/HACK|touch/.test(bad.stdout + bad.stderr));
    assert.equal(cli(null).status, 1);
    // 自報非高但 diff 命中 tools/ 判定路徑：強制高，一位通過不夠
    writeFileSync(file, JSON.stringify({ repository: { full_name: "chenchihcu/spi-spc-analyst-web" }, pull_request: { body: full(), number: 1, user: { login: "chenchihcu" }, head: { sha: "a".repeat(40) } } }));
    writeFileSync(file + ".files", JSON.stringify(["tools/verify-gate.mjs"]));
    const downgrade = spawnSync(process.execPath, ["tools/verify-gate.mjs", "--pr-event"], { encoding: "utf8", env: { ...process.env, GITHUB_EVENT_PATH: file, VERIFY_GATE_COMMENTS_FILE: file + ".comments", VERIFY_GATE_FILES_FILE: file + ".files", VERIFY_GATE_REVIEWER_LOGINS: "醫電=yidian-bot" } });
    assert.equal(downgrade.status, 1);
    assert.match(downgrade.stderr, /Claude Code/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("PR 說明檢查的排程檔：只讀權限、改說明會重跑、描述不放進 shell", () => {
  const yml = readFileSync(new URL("../.github/workflows/pr-description.yml", import.meta.url), "utf8");
  assert.match(yml, /types: \[[^\]]*\bedited\b/);
  assert.ok(!/:\s*write|pull_request_target|secrets\.|pull_request\.(?:body|title)/.test(yml));
});

import { checkFormalReviews } from "../tools/verify-gate.mjs";
const HEAD = "a".repeat(40);
const pass = (who, user, sha = HEAD) => ({ user, body: `審查結果：通過\n審查者：${who}\nhead：${sha}` });
test("verify-gate 正式審核：高風險需 Claude Code＋醫電都通過且綁 exact head", () => {
  assert.equal(checkFormalReviews({ comments: [pass("Claude Code", "claude-bot"), pass("醫電", "yidian-bot")], author: "chenchihcu", head: HEAD, risk: "高", reviewers: { "Claude Code": "claude-bot", "醫電": "yidian-bot" } }).ok, true);
  assert.equal(checkFormalReviews({ comments: [pass("醫電", "yidian-bot")], author: "chenchihcu", head: HEAD, risk: "高", reviewers: { "Claude Code": "claude-bot", "醫電": "yidian-bot" } }).ok, false);
  assert.equal(checkFormalReviews({ comments: [pass("Claude Code", "claude-bot", "b".repeat(40)), pass("醫電", "yidian-bot")], author: "chenchihcu", head: HEAD, risk: "高", reviewers: { "Claude Code": "claude-bot", "醫電": "yidian-bot" } }).ok, false);
});
test("verify-gate 正式審核：非高風險一位即可，作者自審不算，最新需修正擋關", () => {
  assert.equal(checkFormalReviews({ comments: [pass("醫電", "yidian-bot")], author: "chenchihcu", head: HEAD, risk: "非高", reviewers: { "Claude Code": "claude-bot", "醫電": "yidian-bot" } }).ok, true);
  assert.equal(checkFormalReviews({ comments: [pass("醫電", "chenchihcu")], author: "chenchihcu", head: HEAD, risk: "非高", reviewers: { "Claude Code": "claude-bot", "醫電": "yidian-bot" } }).ok, false);
  const fix = { user: "yidian-bot", body: `審查結果：需修正\n審查者：醫電\nhead：${HEAD}` };
  assert.equal(checkFormalReviews({ comments: [pass("醫電", "yidian-bot"), fix], author: "chenchihcu", head: HEAD, risk: "非高", reviewers: { "Claude Code": "claude-bot", "醫電": "yidian-bot" } }).ok, false);
  assert.equal(checkFormalReviews({ comments: null, author: "chenchihcu", head: HEAD, risk: "非高", reviewers: { "Claude Code": "claude-bot", "醫電": "yidian-bot" } }).ok, false);
});

import { fetchAllComments } from "../tools/verify-gate.mjs";
const REVIEWERS = { "Claude Code": "claude-bot", "醫電": "yidian-bot" };
test("正式審核 login 綁定：未綁定或 login 不符不算通過", () => {
  assert.equal(checkFormalReviews({ comments: [pass("醫電", "yidian-bot")], author: "chenchihcu", head: HEAD, risk: "非高" }).ok, false);
  assert.equal(checkFormalReviews({ comments: [pass("醫電", "someone-else")], author: "chenchihcu", head: HEAD, risk: "非高", reviewers: REVIEWERS }).ok, false);
  assert.equal(checkFormalReviews({ comments: [pass("醫電", "Yidian-Bot")], author: "chenchihcu", head: HEAD, risk: "非高", reviewers: REVIEWERS }).ok, true);
});
test("正式審核解析收緊：有條件通過、引用、內文提及、sha 不在 head 行都不算", () => {
  const mk = (body) => ({ user: "yidian-bot", body });
  const bad = [
    `審查結果：有條件通過\n審查者：醫電\nhead：${HEAD}`,
    `> 審查結果：通過\n審查者：醫電\nhead：${HEAD}`,
    `結論如下\n審查結果：通過\n審查者：醫電\nhead：${HEAD}`,
    `審查結果：通過\n審查者：醫電\n參考 ${HEAD}`,
    "```\n審查結果：通過\n審查者：醫電\nhead：" + HEAD + "\n```",
  ];
  for (const b of bad) assert.equal(checkFormalReviews({ comments: [mk(b)], author: "chenchihcu", head: HEAD, risk: "非高", reviewers: REVIEWERS }).ok, false, b);
});
test("留言分頁：跟隨 Link next 抓全部，任一頁失敗回 null", async () => {
  const pages = {
    u1: { ok: true, headers: { get: () => '<u2>; rel="next"' }, json: async () => [{ user: { login: "a" }, body: "1" }] },
    u2: { ok: true, headers: { get: () => null }, json: async () => [{ user: { login: "b" }, body: "2" }] },
  };
  const all = await fetchAllComments(async (u) => pages[u], "u1", {});
  assert.deepEqual(all.map((c) => c.body), ["1", "2"]);
  assert.equal(await fetchAllComments(async () => ({ ok: false }), "u1", {}), null);
});

import { classifyRisk, parseReviewerLogins } from "../tools/verify-gate.mjs";
test("風險自動判定：作者自報非高但 diff 命中判定／設定／共用模組路徑強制高，讀不到檔案清單視同高", () => {
  for (const f of ["tools/verify-gate.mjs", ".github/workflows/pr-description.yml", "AGENTS.md", ".claude/rules/release.md", "package.json", "package-lock.json", "lib/version.mjs", "src/lib/auth.ts", "functions/_lib/quota.ts", "migrations/0001.sql", "wrangler.toml"]) {
    assert.equal(classifyRisk({ declared: "非高", files: [f] }), "高", f);
  }
  assert.equal(classifyRisk({ declared: "非高", files: ["docs/readme.md", "CHANGELOG.md"] }), "非高");
  assert.equal(classifyRisk({ declared: "高", files: ["docs/readme.md"] }), "高");
  assert.equal(classifyRisk({ declared: "非高", files: null }), "高");
  assert.equal(classifyRisk({ declared: null, files: ["docs/readme.md"] }), "高");
});
test("審核者 login 支援 bot 帳號形式 xxx[bot]", () => {
  assert.deepEqual(parseReviewerLogins("Claude Code=claude[bot],醫電=yidian-bot"), { "Claude Code": "claude[bot]", "醫電": "yidian-bot" });
  assert.equal(checkFormalReviews({ comments: [pass("Claude Code", "claude[bot]"), pass("醫電", "yidian-bot")], author: "chenchihcu", head: HEAD, risk: "高", reviewers: parseReviewerLogins("Claude Code=claude[bot],醫電=yidian-bot") }).ok, true);
});

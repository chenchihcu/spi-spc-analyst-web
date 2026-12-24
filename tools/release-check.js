// 上線前檢查：依 validate-production-release 的七大類，改寫為適用單頁 HTML 工具的版本
// 用法：node tools/release-check.js [--json] [--scans-only]
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const args = process.argv.slice(2);
if (args.some(a => !["--json", "--scans-only"].includes(a))) {
  console.error("Usage: node tools/release-check.js [--json] [--scans-only]");
  process.exit(2);
}
const scansOnly = args.includes("--scans-only");

const ROOT = path.join(__dirname, "..");
const read = (f) => (fs.existsSync(path.join(ROOT, f)) ? fs.readFileSync(path.join(ROOT, f), "utf8") : null);
const out = {};
const put = (k, status, messages) => (out[k] = { status, messages });
// 掃描對象是實際部署的首頁：tools/release-home.mjs 用 build:cloudflare 同一個 renderNextHtml 建置 .build/release-home.html，
// 並列出打包進首頁的本專案原始碼（除錯殘留只掃這些，不掃 React 等第三方套件）。舊版 spi-spc.html 已不部署，
// 只用於下方 sync 關卡與共用模組測試（健檢 H4：以前版本、除錯殘留、CDN 鎖版都在掃 spi-spc.html）。
let html = "", homeSrc = "", homeErr = "";
try {
  const j = JSON.parse(String(execSync("node tools/release-home.mjs", { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 })).trim().split("\n").pop());
  html = read(j.file) || "";
  homeSrc = (j.modules || []).map((f) => read(f) || "").join("\n");
  if (!html) homeErr = `建置結果 ${j.file} 是空的`;
  else if (!homeSrc) homeErr = "建置結果沒有列出本專案原始碼模組";
} catch (e) {
  homeErr = String(e.stderr || e.stdout || e.message || "").trim().split("\n")[0].slice(0, 200) || "無輸出";
}

// 1. 版本與封裝
{
  const m = [], ver = (html.match(/id="appVer">([^<]+)</) || [])[1], built = (html.match(/id="appBuilt">([^<]*)</) || [])[1];
  let st = "pass";
  if (homeErr) { st = "fail"; m.push(`FACT: 無法建置部署首頁（node tools/release-home.mjs）：${homeErr}`); }
  else if (!ver) { st = "fail"; m.push("FACT: 主頁找不到版本號 #appVer"); }
  else if (!/^v\d+\.\d+\.\d+$/.test(ver)) { st = "fail"; m.push(`FACT: 版本號 ${ver} 不是語意化版本 vMAJOR.MINOR.PATCH`); }
  else m.push(`FACT: 主頁版本 ${ver}`);
  // v10.79.0（#280）起原始碼的更新時間留空，build 時才注入；留空或合法時間都算通過，其他值仍擋下
  if (built === "") m.push("FACT: 主頁更新時間留空（實際時間於 build 時注入）");
  else if (!built || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(built)) { st = "fail"; m.push(`FACT: 更新時間「${built}」不是 YYYY-MM-DD HH:MM:SS`); }
  else m.push(`FACT: 主頁更新時間預設值 ${built}（實際時間於 build 時注入）`);
  const hard = (html.match(/版本：v\d+|系統版本：v\d+/g) || []);
  if (hard.length) { st = st === "fail" ? st : "warn"; m.push(`FACT: 報告中仍有 ${hard.length} 處寫死的版本字串，應改讀主頁版本`); }
  put("version", st, m);
}
// 2. 更新紀錄
{
  const cl = read("CHANGELOG.md"), ver = ((html.match(/id="appVer">v([^<]+)</) || [])[1]) || "";
  if (!cl) put("changelog", "fail", ["FACT: 找不到 CHANGELOG.md"]);
  else {
    const top = (cl.match(/^## (v[^\s]+)\s*—\s*(\S+)/m) || []);
    const ok = top[1] === "v" + ver, dated = /^\d{4}-\d{2}-\d{2}/.test(top[2] || "");
    put("changelog", ok && dated ? "pass" : "warn", [`FACT: 最新條目 ${top[1] || "無"}（${top[2] || "無日期"}）`, ok ? "FACT: 與主頁版本一致" : `FACT: 與主頁版本 v${ver} 不一致`]);
  }
}
// 3. 除錯殘留
{
  const pats = { "console 輸出": /console\.(log|debug|warn|error)\(/g, debugger: /\bdebugger\s*;/g, "alert()": /\balert\(/g, "TODO/FIXME": /\b(TODO|FIXME|HACK|XXX)\b/g, "本機位址": /localhost|127\.0\.0\.1|0\.0\.0\.0/g };
  // 下列五條是故障時的可見診斷／防呆紀錄；只允許這些精確呼叫，其他 console 輸出仍須審查。
  const approvedDiagnostics = [
    'console.warn("3D 錫膏模擬未繪出畫面：",why,d)',
    'console.error("3D 頁側欄更新失敗：",e)',
    'console.warn("未知匯出項目：",type)',
    'console.warn("Export item error:", t, e)',
    'console.warn("問題偵測進度回報失敗：",e)'
  ];
  // 判斷是否有後端的那一行（HAS_API）刻意列出本機位址，供本機測試分享功能，不算殘留
  const scan = homeSrc.split("\n").filter((l) => !/const HAS_API=/.test(l)).join("\n");
  const diagnosticScan = approvedDiagnostics.reduce((source, call) => source.replace(call, ""), scan);
  const m = Object.entries(pats).map(([k, re]) => [k, (diagnosticScan.match(re) || []).length]).filter(([, n]) => n);
  if (homeErr) put("debug", "fail", [`FACT: 無法取得部署首頁的原始碼模組：${homeErr}`]);
  else put("debug", m.length ? (m.some(([k]) => k === "debugger") ? "fail" : "warn") : "pass", m.length ? m.map(([k, n]) => `FACT: ${k} ${n} 處`) : ["FACT: 無 console 輸出、debugger、alert、TODO、本機位址"]);
}
// 4. 文件
{
  const rd = read("README.md");
  if (!rd) put("docs", "fail", ["FACT: 找不到 README.md"]);
  else {
    const secs = ["快速開始|Getting Started|Install|安裝", "使用|Usage", "設定|Configuration"].filter((p) => new RegExp(`^##\\s*(${p})`, "m").test(rd));
    const m = [`FACT: README 標題${/^# /m.test(rd) ? "存在" : "缺少"}，含 ${secs.length} 個必要段落（快速開始／使用／設定）`];
    let st = /^# /m.test(rd) && secs.length >= 2 ? "pass" : "warn";
    // 主頁籤：部署首頁（src/next/App.tsx 的 LAYERS）的名稱與數量，README 要一致
    const app = read("src/next/App.tsx") || "";
    const layers = [...((app.match(/const LAYERS[^=]*=\s*\[([\s\S]*?)\];/) || [])[1] || "").matchAll(/label:\s*"([^"]+)"/g)].map((x) => x[1]);
    const tabs = layers.length;
    const claimed = +((rd.match(/(\d+)\s*個主頁籤/) || [])[1] || 0);
    const missing = layers.filter((l) => !rd.includes(l));
    if (!tabs) { st = "fail"; m.push("FACT: src/next/App.tsx 找不到 LAYERS 主頁籤清單"); }
    else if (claimed !== tabs) { st = "fail"; m.push(`FACT: README 主頁籤數 ${claimed || "未寫明"}，程式為 ${tabs}`); }
    else if (missing.length) { st = "fail"; m.push(`FACT: README 沒寫到主頁籤：${missing.join("、")}`); }
    else m.push(`FACT: README 主頁籤數與名稱與程式一致（${tabs}）`);
    put("docs", st, m);
  }
}
// 4b. spi-spc.html 必須等於 src/ 的建置結果（lib 正本改由建置直接匯入，不再有內嵌副本）
{
  try {
    const r = execSync("node tools/build-spa.mjs --check", { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    put("sync", "pass", [`FACT: ${String(r).trim()}`]);
  } catch (e) {
    const detail = String(e.stdout || e.stderr || e.message || "").trim().split("\n")[0].slice(0, 200);
    put("sync", "fail", [`FACT: spi-spc.html 與 src/ 建置結果不一致 ${detail}`, "NEXT: 執行 node tools/build-spa.mjs 重新建置並一併提交"]);
  }
}
// 4c. 統計輸出必須與基準檔逐位元一致（基準檔隨統計變更一併更新並說明原因）
{
  try {
    const r = execSync("node tools/gen-baseline.mjs --check tests/fixtures/baseline-p1-2.json", { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    put("baseline", "pass", [`FACT: ${String(r).trim()}`]);
  } catch (e) {
    const detail = String(e.stdout || e.stderr || e.message || "").trim().split("\n").slice(0, 4).join(" ").slice(0, 300);
    put("baseline", "fail", [`FACT: 統計輸出與 tests/fixtures/baseline-p1-2.json 不一致 ${detail}`, "NEXT: 確認差異是預期的統計變更後，執行 node tools/gen-baseline.mjs --out tests/fixtures/baseline-p1-2.json 並在 CHANGELOG 說明原因"]);
  }
}
// 5. 相依與環境
{
  const m = [];
  let st = "pass";
  // 外部網址與本站 vendor/ 檔案都需在路徑或檔名中標明版本
  const urls = [...new Set([...html.matchAll(/<script src="([^"]+)"/g), ...html.matchAll(/loadScript\("([^"]+)"\)/g)].map((x) => x[1]))];
  for (const u of urls) { const pinned = /\/\d+\.\d+\.\d+\/|@\d+\.\d+\.\d+|\/r\d+\/|-\d+\.\d+\.\d+[.-]|-r\d+[.-]/.test(u); if (!pinned) { st = "fail"; } m.push(`FACT: ${pinned ? "已鎖版" : "未鎖版"} ${u}`); }
  const pkg = read("package.json");
  if (pkg) { const d = { ...(JSON.parse(pkg).devDependencies || {}), ...(JSON.parse(pkg).dependencies || {}) };
    const loose = Object.entries(d).filter(([, v]) => /[\^~*]|latest/.test(v)); if (loose.length) { st = "warn"; m.push(`FACT: package.json 未鎖版：${loose.map((x) => x.join("@")).join("、")}`); } else m.push("FACT: package.json 相依皆鎖定版本"); }
  if (/three\.js\/r128/.test(html)) m.push("INFERENCE: three.js r128 為較舊版本（2021），功能足夠且穩定；升級需重新驗證 3D 頁");

  // 檢查 wrangler.jsonc 的 ratelimits 是否符合 9.5 / L-14 規範 (C-2)
  const w = read("wrangler.jsonc");
  if (w) {
    try {
      const cfg = JSON.parse(w);
      const rl = cfg.ratelimits;
      if (!Array.isArray(rl) || rl.length !== 1) {
        st = "fail";
        m.push(`FACT: wrangler.jsonc 的 ratelimits 必須恰好一個 binding (目前: ${rl ? rl.length : 0})`);
      } else {
        const item = rl[0];
        if (item.name !== "LOGIN_LIMIT") {
          st = "fail";
          m.push(`FACT: ratelimits 名稱必須為 LOGIN_LIMIT (目前: ${item.name})`);
        }
        if (!item.namespace_id || !/^\d+$/.test(String(item.namespace_id))) {
          st = "fail";
          m.push(`FACT: ratelimits namespace_id 必須為正整數字串 (目前: ${item.namespace_id})`);
        }
        if (!item.simple || item.simple.limit !== 10 || item.simple.period !== 60) {
          st = "fail";
          m.push(`FACT: ratelimits simple 設定必須為 { limit: 10, period: 60 }`);
        } else {
          m.push("FACT: wrangler.jsonc LOGIN_LIMIT 設定正確 (10 reqs/60s)");
        }
      }
    } catch (e) {
      st = "fail";
      m.push(`FACT: wrangler.jsonc 解析失敗: ${e.message}`);
    }
  }
  put("deps", st, m);
}
// 6. 測試；僅掃描模式不宣稱沿用或通過任何測試。
if (scansOnly) {
  put("tests", "not-run", ["FACT: 僅執行發布掃描，測試未執行；發布須另附同一受測內容、相依與環境的有效測試證據"]);
} else {
  const files = fs.existsSync(path.join(ROOT, "tests")) ? fs.readdirSync(path.join(ROOT, "tests")).filter((f) => /\.test\.m?js$/.test(f)) : [];
  if (!files.length) put("tests", "fail", ["FACT: 沒有 tests/*.test.js"]);
  else {
    try {
      // The suite includes an absolute wall-clock performance gate; file-level
      // parallelism makes its timing depend on unrelated test processes.
      const r = execSync("node --test --test-concurrency=1 tests/*.test.js tests/*.test.mjs", { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 });
      const pass = (r.match(/^(?:#|ℹ) pass (\d+)/m) || [])[1], skip = (r.match(/^(?:#|ℹ) skipped (\d+)/m) || [])[1];
      put("tests", +skip ? "warn" : "pass", [`FACT: ${files.length} 個測試檔，通過 ${pass} 項${+skip ? `，略過 ${skip} 項` : ""}`]);
    } catch (e) {
      const s = String(e.stdout || "") + "\n" + String(e.stderr || "");
      const count = (s.match(/^(?:#|ℹ) fail (\d+)/m) || [])[1];
      const cases = s.split("\n").filter((l) => /^(?:not ok|✖)/.test(l)).slice(0, 5);
      put("tests", "fail", [`FACT: 測試失敗 ${count || "未知"} 項（exit=${e.status ?? "unknown"}）`,
        ...cases.map((l) => "FACT: " + l), ...(!cases.length ? [`FACT: ${String(e.message || "測試程序未提供失敗細節").slice(0, 300)}`] : [])]);
    }
  }
}
// 7. 機密與 API 金鑰
{
  const pats = [/sk-ant-[A-Za-z0-9_-]{10,}/, /\bsk-[A-Za-z0-9]{20,}/, /\bnvapi-[A-Za-z0-9_-]{20,}/, /AKIA[0-9A-Z]{16}/, /(API_KEY|_TOKEN|_SECRET)\s*[:=]\s*["'][^"']{8,}/, /x-api-key/i, /api\.anthropic\.com/];
  // 掃描所有會部署的追蹤檔案（排除第三方函式庫、相依套件鎖定檔與二進位測試檔）
  let files = [];
  try {
    files = execSync("git ls-files --cached --others --exclude-standard", { cwd: ROOT, encoding: "utf8" }).split("\n").filter((f) => f && !/^(vendor|node_modules)\/|package-lock\.json$|^tools\/release-check\.js$|^tests\/fixtures\/|\.(xlsx|woff2|ttf|png|jpg|pdf)$/.test(f)); /* 本檔含比對樣式本身，略過 */
  } catch {
    // D-33: 非 git 目錄時遞迴掃描工作目錄，排除二進位與相依套件，避免靜默降級
    const scanDir = (dir, base = "") => {
      let r = [];
      try {
        const ents = fs.readdirSync(dir, { withFileTypes: true });
        for (const e of ents) {
          const rel = base ? `${base}/${e.name}` : e.name;
          if (e.isDirectory()) {
            if (/^(node_modules|\.git|dist|vendor)$/.test(e.name)) continue;
            r = r.concat(scanDir(path.join(dir, e.name), rel));
          } else {
            if (!/package-lock\.json$|^tools\/release-check\.js$|^tests\/fixtures\/|\.(xlsx|woff2|ttf|png|jpg|pdf)$/.test(rel)) r.push(rel);
          }
        }
      } catch {}
      return r;
    };
    files = scanDir(ROOT);
  }
  const hits = [];
  for (const f of files) { let t = ""; try { t = fs.readFileSync(path.join(ROOT, f), "utf8"); } catch { continue; } for (const re of pats) if (re.test(t)) hits.push(`${f}：${re}`); }
  // 密碼雜湊也不應寫進儲存庫
  for (const f of files) { let t = ""; try { t = fs.readFileSync(path.join(ROOT, f), "utf8"); } catch { continue; } if (/^tests\//.test(f)) continue;
    if (/pbkdf2-sha256\$\d+\$[A-Za-z0-9+/=]{16,}\$[0-9a-f]{64}/i.test(t)) hits.push(`${f}：密碼雜湊（PBKDF2）`);
    if (/pepper-hmac-sha256\$\d+\$[0-9a-f]{64}/i.test(t)) hits.push(`${f}：密碼雜湊（PEPPER-HMAC）`);
    // 舊式 SHA-256 紀錄：設定名稱之後（可跨行）出現 64 位十六進位，或任何「"名稱": "64 位十六進位"」的對應（帳號不限 email、含陣列格式的 sha256 欄位）
    if (/["']?(AUTH_PASS_SHA256|AUTH_USERS)["']?\s*[=:][\s\S]{0,400}?\b[0-9a-f]{64}\b/i.test(t) || /["'][^"'\n]{1,120}["']\s*:\s*["'][0-9a-f]{64}["']/i.test(t)) hits.push(`${f}：密碼雜湊（SHA-256）`); }
  put("secrets", hits.length ? "fail" : "pass", hits.length ? hits.map((h) => `INFERENCE: 疑似機密 ${h}`) : [`FACT: 已掃描 ${files.length} 個追蹤與待加入的原始碼檔案，未發現硬編碼 API 金鑰或密碼雜湊；Cloudflare Workers 的金鑰（含 AI Gateway）由 Worker 環境變數提供`]);
}
// 附加：表單控制項無障礙名稱
{
  const body = html.split("<script")[0];
  const ctr = [...body.matchAll(/<(input|select|textarea)\b([^>]*)>/g)];
  const labels = new Set([...body.matchAll(/<label for="([^"]+)"/g)].map((x) => x[1]));
  const bad = ctr.filter(([, , a]) => { const id = (a.match(/id="([^"]+)"/) || [])[1]; return !/aria-label/.test(a) && !/type="(radio|checkbox|file)"/.test(a) && !(id && labels.has(id)); }).map(([, , a]) => (a.match(/id="([^"]+)"/) || [])[1] || a.trim());
  put("a11y", bad.length ? "warn" : "pass", bad.length ? [`FACT: ${bad.length} 個控制項缺少標籤：${bad.join("、")}`] : [`FACT: 部署首頁 ${ctr.length} 個靜態控制項皆有標籤或包在 label 內`, "FACT: 其餘控制項由 React 產生，標籤由 UI gate（npm run verify:ui）與新版面測試檢查"]);
}
// 8. Web UI gate（.ui-gate.json watch 有變更時須有效之 .ui-gate/result.json）
{
  if (!read(".ui-gate.json")) {
    put("ui-gate", "pass", ["FACT: 未設定 .ui-gate.json，略過"]);
  } else {
    try {
      const raw = execSync("node tools/ui-gate-run.mjs --check --json", { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
      const gate = JSON.parse(String(raw).trim());
      const msgs = [`FACT: ${gate.reason || "ui-gate"}`];
      if (gate.rerun) msgs.push(`NEXT: ${gate.rerun}`);
      else if (gate.gated && gate.triggered && !gate.valid) msgs.push("NEXT: npm run verify:ui");
      if (Array.isArray(gate.changed) && gate.changed.length) msgs.push(`FACT: watch 變更：${gate.changed.slice(0, 5).join("、")}${gate.changed.length > 5 ? "…" : ""}`);
      if (Array.isArray(gate.failing) && gate.failing.length) msgs.push(`FACT: 未通過關卡：${gate.failing.join("、")}`);
      if (!gate.gated) put("ui-gate", "pass", msgs);
      else if (!gate.triggered) put("ui-gate", "pass", msgs);
      else if (gate.valid) put("ui-gate", "pass", msgs);
      else put("ui-gate", "warn", msgs);
    } catch (e) {
      const detail = String(e.stdout || e.stderr || e.message || "").trim().split("\n")[0].slice(0, 200);
      put("ui-gate", "warn", ["FACT: UI gate 檢查失敗", detail ? `FACT: ${detail}` : "FACT: 無輸出", "NEXT: npm run verify:ui"]);
    }
  }
}

const overall = Object.values(out).some((x) => x.status === "fail") ? "BLOCKED" : scansOnly ? "SCAN ONLY" : Object.values(out).some((x) => x.status === "warn") ? "NEEDS REVIEW" : "READY";
if (process.argv.includes("--json")) console.log(JSON.stringify({ overall, checks: out }, null, 2));
else { console.log(`Overall: ${overall}`); for (const [k, v] of Object.entries(out)) console.log(`[${v.status.toUpperCase()}] ${k}\n  ${v.messages.join("\n  ")}`); }
process.exit(overall === "BLOCKED" ? 1 : 0);

// lib/health.mjs：網站健康檢查（GET /api/health）。GitHub 排程（.github/workflows/site-health.yml）定時讀取，異常時由 GitHub 寄信給使用者。
// 端點公開（排程沒有帳號），所以只回「正常／異常」與版本，不回錯誤內容、筆數、帳號或任何紀錄。
import { configured } from "./auth-handler.mjs";

export const HEALTH_PATH = "/api/health";
/** 沒有帶 ?since= 時，伺服器錯誤算「最近發生」的時間。排程會帶上次檢查的時間：GitHub 常隔好幾小時才執行，固定時間會漏掉中間的錯誤 */
export const ERROR_WINDOW_MS = 2 * 3600_000;
const ERROR_KEY = "server_error";
const WRITE_GAP_MS = 60_000, CACHE_MS = 30_000;

const lastWrite = new WeakMap(); // 每個資料庫連線上次記錄錯誤的時間：連續出錯時一分鐘最多寫一次
const cached = new WeakMap(); // 公開端點：30 秒內重複呼叫不再查資料庫

/** 記下「剛剛發生伺服器錯誤」（stats 只有一列，累計次數與最後時間）。寫不進去不影響回應：資料庫壞了由健康檢查自己查出來 */
export async function markServerError(db, now = Date.now()) {
  if (!db || now - (lastWrite.get(db) ?? -Infinity) < WRITE_GAP_MS) return;
  lastWrite.set(db, now);
  try {
    await db.prepare(`INSERT INTO stats (key, value, updated) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET value = value + 1, updated = excluded.updated`).bind(ERROR_KEY, now).run();
  } catch (e) {
    console.error(`伺服器錯誤時間寫入失敗：${String(e?.message || e).slice(0, 120)}`);
  }
}

async function check(env) {
  const [errors, files] = await Promise.allSettled([
    (async () => env.DB.prepare(`SELECT updated FROM stats WHERE key = ? LIMIT 1`).bind(ERROR_KEY).first())(),
    (async () => env.BLOBS.head("health-check"))(), // 這個檔案不存在：查得到「沒有」就代表儲存空間正常
  ]);
  for (const [name, r] of [["資料庫", errors], ["檔案儲存", files]])
    if (r.status === "rejected") console.error(`健康檢查：${name}無法讀取：${String(r.reason?.message || r.reason).slice(0, 120)}`);
  const last = errors.status === "fulfilled" ? Number(errors.value?.updated) || 0 : 0;
  return { database: errors.status === "fulfilled", files: files.status === "fulfilled", last };
}

export async function handleHealth(req, env, version, now = Date.now()) {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  let hit = cached.get(env.DB);
  if (!hit || now - hit.at >= CACHE_MS) cached.set(env.DB, (hit = { at: now, checks: check(env) }));
  const { last, ...storage } = await hit.checks;
  const asked = new URL(req.url).searchParams.get("since") || "";
  const since = /^\d{13}$/.test(asked) ? Math.min(Number(asked), now) : now - ERROR_WINDOW_MS;
  const checks = { login: configured(env), ...storage, noRecentErrors: last < since };
  const ok = Object.values(checks).every(Boolean);
  return Response.json({ ok, version, checks }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}

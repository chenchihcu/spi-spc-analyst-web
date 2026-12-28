// lib/share-core.mjs: 分享 API 核心邏輯 (D1 shares + R2)
// 實作規範：A-6, D-04, 9.1
import { randomBytes } from "node:crypto";
import { crossOrigin, CROSS_ORIGIN_ERROR } from "./auth-handler.mjs";
import { readBodyLimited } from "./body-limit.mjs";
import { shareTokenHash } from "./repo.mjs";

export const MAX_SHARE_BYTES = 4 * 1024 * 1024;
export const MAX_SHARES_PER_USER = 100;
export const MAX_SHARE_BYTES_PER_USER = 200 * 1024 * 1024;

const json = (obj, status = 200) => Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });

export async function handleShare(req, repo, user) {
  const url = new URL(req.url);

  if (req.method === "GET") {
    if (url.searchParams.get("mine") === "1" || url.searchParams.get("all") === "1") {
      const all = url.searchParams.get("all") === "1";
      if (all && !(await repo.isAdmin(user))) return json({ error: "需要管理員權限" }, 403);
      // C14：分頁游標 created:id；多取一筆判斷有無更舊頁，舊分享不因只列最新 50 筆而無法撤銷
      const raw = url.searchParams.get("cursor") || "";
      const m = /^(\d+):([A-Za-z0-9_-]{1,64})$/.exec(raw);
      const cursor = m ? { created: Number(m[1]), id: m[2] } : null;
      const pageSize = all ? 100 : 50;
      const rows = await repo.listShares({ user, all, limit: pageSize + 1, cursor });
      const shares = rows.slice(0, pageSize);
      const last = shares[shares.length - 1];
      const nextCursor = rows.length > pageSize && last ? `${last.created}:${last.id}` : null;
      return json({ shares, nextCursor });
    }

    const id = url.searchParams.get("id") || "";
    const share = await repo.getShare(id);
    if (!share) return json({ error: "找不到這個分享連結（可能已被刪除）" }, 404);
    if (share.revoked_at || share.exp < Date.now()) {
      return json({ error: "找不到這個分享連結（已被撤銷或已過期）" }, 404);
    }
    const file = await repo.getShareFile(share.id); // 以 handle 取檔，token 不進 R2 key
    if (!file) return json({ error: "分享資料不存在" }, 404);
    return new Response(file.body, {
      headers: {
        "Content-Type": "application/gzip",
        "Cache-Control": "no-store",
        "X-Share-Expires": String(share.exp),
      },
    });
  }

  if (req.method === "POST") {
    if (crossOrigin(req)) return json({ error: CROSS_ORIGIN_ERROR }, 403);
    const buf = await readBodyLimited(req, MAX_SHARE_BYTES);
    if (!buf) return json({ error: "分享資料超過上限 4 MB" }, 413);
    if (buf.length < 20 || buf[0] !== 0x1f || buf[1] !== 0x8b) return json({ error: "資料格式不正確（需為 gzip 壓縮）" }, 400);

    let shareName = "試產回合分享";
    try {
      const h = req.headers.get("x-share-name");
      if (h) shareName = decodeURIComponent(h);
    } catch {
      shareName = req.headers.get("x-share-name") || "試產回合分享";
    }
    // 每人有效分享的數量與總量上限（健檢 Low：沒有每人儲存上限）
    const used = await repo.activeShareUsage(user);
    if (used.n >= MAX_SHARES_PER_USER || used.bytes + buf.length > MAX_SHARE_BYTES_PER_USER) {
      return json({ error: `有效分享已達上限（${MAX_SHARES_PER_USER} 筆或 ${MAX_SHARE_BYTES_PER_USER / 1048576} MB），請先在「我的分享」撤銷不用的分享` }, 429);
    }
    // handle（非秘密，存 D1／R2／audit）與 token（秘密，只出現在連結）分開產生；
    // D1 只存 SHA-256(token)。回應 id 維持 token，前端連結格式不變（v10.142.0）。
    const handle = randomBytes(16).toString("base64url");
    const token = randomBytes(16).toString("base64url");
    const exp = Date.now() + 30 * 86400_000;
    // 上面的用量檢查只是快速擋下；配額以建立當下的原子判定為準，併發不得繞過
    const made = await repo.createShare(handle, shareTokenHash(token), shareName, user, buf, exp, Date.now(),
      { maxN: MAX_SHARES_PER_USER, maxBytes: MAX_SHARE_BYTES_PER_USER });
    if (made?.error) {
      return json({ error: `有效分享已達上限（${MAX_SHARES_PER_USER} 筆或 ${MAX_SHARE_BYTES_PER_USER / 1048576} MB），請先在「我的分享」撤銷不用的分享` }, 429);
    }
    return json({ id: token, handle, expires: exp }, 201);
  }

  if (req.method === "DELETE") {
    if (crossOrigin(req)) return json({ error: CROSS_ORIGIN_ERROR }, 403);
    const id = url.searchParams.get("id") || "";
    if (!id) return json({ error: "缺少 id 參數" }, 400);
    // 管理者一律以 D1 的 admin_roles 為準（與其他路由的 repo.isAdmin 相同）；以前讀環境變數 ADMIN_USERS，
    // 名單為空時管理者撤銷他人分享永遠 403（健檢 M4）
    const res = await repo.revokeShare(id, user, await repo.isAdmin(user));
    if (res.error) return json(res, res.status || 500);
    return json({ revoked: res.handle || id }); // 回 handle，不回送 token
  }

  return json({ error: "只接受 GET, POST 或 DELETE" }, 405);
}

/* 展示層：帳號權限（系統與 AI 設定裡的一區，只有管理者看得到）。
   2026-12-22 使用者：帳號權限屬於「設定」，不放記錄庫。是否為管理者由伺服器判定：/api/admin/users 只回應管理者，
   其他人得到 403，這一區就不出現；授予或撤銷與現行版同一組函式（adminUsersList、setAdminRole）。 */
import { useEffect, useState } from "react";
import type { AdminUser } from "./engine.mjs";
import { adminUsersList, recordsDb, setAdminRole } from "./engine.mjs";
import { errText } from "../app/format.mts";

const statusOf = (e: unknown) => (e && typeof e === "object" && "status" in e ? Number((e as { status: unknown }).status) : 0);

/** 設定裡的「帳號權限」區：雲端登入且為管理者才顯示；其他人（含未登入、本機）完全不顯示 */
export function AdminUsersSection() {
  const db = recordsDb();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");

  async function load() {
    try {
      const list = await adminUsersList();
      setUsers(list);
      setAllowed(true);
      setErr("");
    } catch (ex) {
      // 403：不是管理者，整區不顯示；其他錯誤（伺服器／網路／格式）要顯示，不能吞掉假裝非管理者
      if (statusOf(ex) === 403) setAllowed(false);
      else { setAllowed(true); setErr("無法讀取角色：" + errText(ex)); }
    }
  }

  useEffect(() => {
    let live = true;
    if (typeof fetch !== "function") return;
    (async () => {
      try {
        await db.ready;
      } catch {
        return;
      }
      if (!live || db.mode !== "cloud") return;
      await load();
    })();
    return () => {
      live = false;
    };
  }, []);

  async function toggle(u: AdminUser) {
    if (u.isAdmin && u.user === db.me && !window.confirm("確定撤銷自己的管理者權限？撤銷後無法再管理帳號與記錄。")) return;
    setBusy(u.user);
    try {
      await setAdminRole(u.user, !u.isAdmin);
      await load();
    } catch (ex) {
      setErr(errText(ex));
    } finally {
      setBusy("");
    }
  }

  if (!allowed) return null;
  return (
    <section className="set-sec" aria-labelledby="h-set-users" data-testid="admin-users">
      <h3 id="h-set-users">帳號權限</h3>
      <p className="mute small">清單是網站設定的登入帳號。管理者可以改名、封存座標檔、判定待審紀錄、查看與刪除稽核紀錄、管理帳號。授予或撤銷立即生效，不必按「儲存設定」。</p>
      {err && <p className="err" role="alert">{err}</p>}
      {users === null ? (
        err ? null : <p className="mute small">讀取中…</p>
      ) : (
        <div className="scroll">
          <table aria-label="帳號權限">
            <thead>
              <tr><th>登入帳號</th><th>角色</th><th>操作</th></tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.user}>
                  <td>{u.user}{u.user === db.me ? "（你）" : ""}</td>
                  <td>{u.isAdmin ? "管理者" : "一般使用者"}</td>
                  <td>
                    <button type="button" className={"btn" + (u.isAdmin ? " danger" : "")} disabled={!!busy} onClick={() => toggle(u)}>
                      {busy === u.user ? "處理中…" : u.isAdmin ? "撤銷管理者" : "授予管理者"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

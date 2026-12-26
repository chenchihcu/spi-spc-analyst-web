/* 展示層：以 Email 轉寄報告。先產生 PDF，再用裝置的分享功能附上，或下載後用郵件軟體開新郵件自己附。
   瀏覽器規定分享要在按下按鈕的當下執行，所以「產生」和「分享」分成兩步。 */
import { useMemo, useState } from "react";
import type { MailFacts } from "../app/mail.mts";
import { badEmail, mailBody, mailSubject, mailtoUrl } from "../app/mail.mts";
import { errText } from "../app/format.mts";

export interface Prepared { filename: string; data: string | Uint8Array | Blob }

export function MailCard(props: { facts: MailFacts; shareUrl: string; prepare: () => Promise<Prepared | null>; deliver: (p: Prepared) => Promise<string>; openUrl?: (u: string) => void }) {
  const { facts, shareUrl } = props;
  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  // 沒改過就跟著目前的分析結果；改過就留著使用者寫的
  const [subject, setSubject] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const sub = subject ?? mailSubject(facts), text = body ?? mailBody(facts, shareUrl);
  const bad = badEmail(to) || badEmail(cc);
  const mail = useMemo(() => mailtoUrl(to, cc, sub, text), [to, cc, sub, text]);
  const canShare = !!file && typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });

  async function make() {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const p = await props.prepare();
      if (!p) return;
      const f = new File([p.data as BlobPart], p.filename, { type: "application/pdf" });
      setFile(f);
      const mb = f.size / 1048576;
      setMsg(`PDF 已產生（${mb.toFixed(1)} MB）${mb > 5 ? "，超過 5 MB，有些信箱可能收不到" : ""}`);
    } catch (e) {
      setErr("無法產生 PDF：" + errText(e));
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    if (!file) return;
    setErr("");
    try {
      await navigator.share({ files: [file], title: sub, text });
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) setErr("無法分享：" + errText(e) + "。可以改用「下載 PDF」再開啟郵件。");
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setErr("");
      setMsg("內文已複製");
    } catch {
      setErr("這個瀏覽器不能自動複製，請在內文框全選後複製");
    }
  }

  return (
    <div className="card" data-testid="mail">
      <div className="card-head">
        <h2>以 Email 轉寄報告</h2>
        <span className="mute small">隨分析範圍</span>
      </div>
      <p className="mute small">郵件由您自己的郵件軟體寄出；這裡不寄信，也不保存收件人。</p>
      <div className="form">
        <label className="field"><span>收件人（可留空，多人用逗號分隔）</span><input type="text" inputMode="email" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} data-testid="mail-to" /></label>
        <label className="field"><span>副本（可留空）</span><input type="text" inputMode="email" autoComplete="off" value={cc} onChange={(e) => setCc(e.target.value)} data-testid="mail-cc" /></label>
      </div>
      <label className="field"><span>主旨</span><input type="text" value={sub} onChange={(e) => setSubject(e.target.value)} data-testid="mail-subject" /></label>
      <label className="field"><span>內文</span><textarea rows={9} value={text} onChange={(e) => setBody(e.target.value)} data-testid="mail-body" /></label>
      {(subject !== null || body !== null) && (
        <button type="button" className="link small" onClick={() => { setSubject(null); setBody(null); }}>改回系統產生的主旨與內文</button>
      )}
      {bad && <p className="err" data-testid="mail-bad">「{bad}」不像 Email 地址，請修正</p>}
      <div className="charts">
        {!file ? (
          <button type="button" className="btn" onClick={make} disabled={busy} data-testid="mail-make">{busy ? "產生中…" : "① 產生 PDF"}</button>
        ) : (
          <>
            {canShare && <button type="button" className="btn" onClick={share} data-testid="mail-share">② 分享 PDF 到郵件…</button>}
            <button type="button" className="btn" onClick={async () => { try { setErr(""); setMsg(await props.deliver({ filename: file.name, data: file })); } catch (e) { setErr("下載失敗：" + errText(e)); } }} data-testid="mail-download">下載 PDF</button>
          </>
        )}
        <button type="button" className="btn" disabled={!!bad} onClick={() => { (props.openUrl || ((u: string) => { location.href = u; }))(mail.url); }} data-testid="mail-open">開啟郵件軟體</button>
        <button type="button" className="btn ghost" onClick={copy}>複製內文</button>
      </div>
      <p className="mute small">「開啟郵件軟體」會帶入收件人、主旨與內文，附件要自己加上下載的 PDF。{mail.cut ? "內文較長，郵件軟體會帶入截短的版本；要完整內文請用「複製內文」。" : ""}</p>
      {err && <p className="err" role="alert">{err}</p>}
      {msg && !err && <p className="note" role="status" data-testid="mail-msg">{msg}</p>}
    </div>
  );
}

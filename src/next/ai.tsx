/* 展示層：「比較與報告」頁的「AI 診斷」。送出內容、請求、串流與去識別化都沿用現行版 ui/ai.mjs；服務商、模型與金鑰的設定存在瀏覽器，與舊版畫面共用。 */
import { useEffect, useRef, useState } from "react";
import { aiPreview, aiPromptOf, aiServerInfo, aiSetup, mdLite, runAi } from "./engine.mjs";
import type { Run, Scope } from "./engine.mjs";

type Sample = (prompt: string, o: { modelTier: string; signal: AbortSignal; onText: (x: { text: string }) => void }) => Promise<{ text: string; truncated?: boolean }>;
type ClaudeUse = { use?: (n: string) => Promise<unknown> };

const errText = (e: unknown) => (e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e));
const codeOf = (e: unknown) => (e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "");

export function AiPanel(props: { run: Run; scope: Scope; metric: string; ready: boolean; text: string; setText: (t: string) => void; onSite: boolean }) {
  const [state, setState] = useState("");
  const [live, setLive] = useState("");
  const [busy, setBusy] = useState(false);
  const [anon, setAnon] = useState(false);
  const [srvErr, setSrvErr] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const setup = aiSetup();

  // 讀網站的 AI 服務狀態（是否有伺服器金鑰等），與舊版畫面開啟 AI 頁時相同
  useEffect(() => {
    if (typeof fetch !== "function") return;
    aiServerInfo()
      .then((j) => setSrvErr(j && j.ok === false && j.error ? j.error : ""))
      .catch(() => {});
  }, []);
  useEffect(() => () => abort.current?.abort(), []);

  async function start() {
    if (busy) return;
    setBusy(true);
    setLive("");
    const ac = new AbortController();
    abort.current = ac;
    try {
      // 在 claude.ai 頁面內：直接請 Claude 分析（與舊版畫面相同的提示詞）；否則經網站的 AI 服務
      let sample: Sample | null = null;
      const c = (globalThis as { claude?: ClaudeUse }).claude;
      try {
        sample = c && c.use ? ((await c.use("sample")) as Sample | null) : null;
      } catch {
        sample = null;
      }
      if (sample) {
        setState("分析中…");
        try {
          const res = await sample(aiPromptOf(props.run, props.scope, props.metric), { modelTier: "complex", signal: ac.signal, onText: ({ text }) => setLive(text) });
          props.setText(res.text);
          setLive("");
          setState(res.truncated ? "回覆因長度上限被截斷" : "完成 · 可到「匯出與分享」下載含 AI 段落的報告");
        } catch (e) {
          const code = codeOf(e);
          setState(e && (e as { name?: string }).name === "AbortError" ? "已停止" : code === "rate_limited" ? "請求過於頻繁，請稍後再試" : code === "not_granted" ? "未授權呼叫 Claude" : "分析失敗：" + errText(e));
          const t = e && typeof e === "object" && "text" in e ? String((e as { text: unknown }).text || "") : "";
          if (t) props.setText(t);
          setLive("");
        }
        return;
      }
      const r = await runAi(props.run, props.scope, { metric: props.metric, anon, signal: ac.signal, onStatus: setState, onText: setLive });
      props.setText(r.text);
      setLive("");
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  const shown = busy ? live : props.text;
  return (
    <>
      <div className="card" data-testid="ai">
        <div className="card-head">
          <h2>AI 品質工程分析</h2>
          <span className="mute small">隨分析範圍</span>
        </div>
        <p className="small">
          使用 {setup.label} · 模型 {setup.model}。服務商、模型、金鑰與用量上限在
          {props.onSite ? (
            <a href="/classic" target="_blank" rel="noopener">
              舊版畫面「設定 → AI」
            </a>
          ) : (
            "舊版畫面「設定 → AI」"
          )}
          修改，與新版面共用。
        </p>
        <p className="small mute">送出的是統計摘要（試產回合名稱、量測項目與規格、各板統計與製程能力、判異與問題清單，含板號與焊墊名稱），不含原始量測值。</p>
        <label className="small">
          <input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} /> 送出前匿名化板號與焊墊（板號轉為 B01…、焊墊轉為 P001…，回覆後自動還原）
        </label>
        <details className="small" onToggle={(e) => setPreview((e.target as HTMLDetailsElement).open ? aiPreview(props.run, props.scope, props.metric, anon) : null)}>
          <summary>預覽送出內容</summary>
          {preview && <pre className="ai-pre">{preview}</pre>}
        </details>
        {srvErr && <p className="err">{srvErr}</p>}
        <div className="charts">
          <button type="button" className="btn primary" onClick={start} disabled={busy || !props.ready || Boolean(srvErr)} data-testid="ai-run">
            {busy ? "分析中…" : props.text ? "重新產生診斷" : "產生診斷"}
          </button>
          {busy && (
            <button type="button" className="btn" onClick={() => abort.current?.abort()}>
              停止
            </button>
          )}
          <span className="small mute" role="status" aria-live="polite" data-testid="ai-state">
            {!props.ready ? "此回合尚未套用料號規格，沒有分析結果可送出" : state}
          </span>
        </div>
      </div>
      {shown && (
        <div className="card ai-out" data-testid="ai-out">
          {/* mdLite 先把 & < > 轉成字元參照，再加上標題與清單標記 */}
          <div dangerouslySetInnerHTML={{ __html: mdLite(shown) }} />
        </div>
      )}
    </>
  );
}

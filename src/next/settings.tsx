/* 展示層：分析台設定抽屜（AI 服務商／模型／金鑰，以及回合擦拭間隔等製程參數；與現行版 localStorage 共用） */
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { AI_EFFORT_OPTION_TEXT, AI_PROVIDERS_META, aiEffortApplies, aiServerInfo, effectiveModelOf, loadAiCfg, saveAiCfg } from "./engine.mjs";

export function SettingsModal(props: {
  wipe: number;
  onWipeChange?: (w: number) => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [cfg, setCfg] = useState(() => loadAiCfg());
  const act = cfg.activeProvider || "openai";
  const prov = cfg.providers[act] || {};
  const meta = AI_PROVIDERS_META[act] || AI_PROVIDERS_META.openai;
  const model = effectiveModelOf(prov, act);
  const [srv, setSrv] = useState<{ hasKey?: boolean; error?: string }>({});
  const [wipe, setWipe] = useState(String(props.wipe || 5));
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let live = true;
    aiServerInfo(act)
      .then((j) => live && setSrv(j))
      .catch(() => live && setSrv({}));
    return () => {
      live = false;
    };
  }, [act]);

  function setProvField(k: string, v: unknown) {
    setCfg((c) => ({
      ...c,
      providers: {
        ...c.providers,
        [act]: { ...(c.providers[act] || {}), [k]: v },
      },
    }));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    saveAiCfg(cfg);
    const w = Math.max(1, Math.min(100, Math.round(Number(wipe) || 5)));
    if (props.onWipeChange) props.onWipeChange(w);
    setMsg("設定已儲存");
    props.onSaved();
  }

  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="h-settings-modal">
      <div className="modal">
        <div className="modal-head">
          <h2 id="h-settings-modal">系統與 AI 設定</h2>
          <button type="button" className="btn ghost" onClick={props.onClose} aria-label="關閉">關閉</button>
        </div>
        <form onSubmit={submit} className="modal-body">
          <div className="form">
            <label className="field">
              <span>AI 服務商</span>
              <select value={act} onChange={(e) => setCfg({ ...cfg, activeProvider: e.target.value })}>
                {Object.entries(AI_PROVIDERS_META).map(([k, m]) => (
                  <option key={k} value={k}>{m.label}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>模型</span>
              <select value={String(prov.model || meta.defaultModel || "")} onChange={(e) => setProvField("model", e.target.value)}>
                {(meta.models || []).map((m) => (
                  <option key={m.id} value={m.id}>{m.label || m.id}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>自訂模型名稱（選填）</span>
              <input value={String(prov.customModel || "")} onChange={(e) => setProvField("customModel", e.target.value)} placeholder={meta.defaultModel} />
            </label>
            {aiEffortApplies(act, model) && (
              <label className="field">
                <span>推理強度</span>
                <select value={String(prov.effort || "high")} onChange={(e) => setProvField("effort", e.target.value)}>
                  {Object.entries(AI_EFFORT_OPTION_TEXT).map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="field">
              <span>API 金鑰（{srv.hasKey ? "伺服器已設預設金鑰，可留空" : "請填寫金鑰"}）</span>
              <input type="password" value={String(prov.apiKey || "")} onChange={(e) => setProvField("apiKey", e.target.value)} autoComplete="off" />
            </label>
            <label className="field">
              <span>擦拭間隔（每幾片擦拭一次）</span>
              <input type="number" min="1" max="100" value={wipe} onChange={(e) => setWipe(e.target.value)} />
            </label>
          </div>
          {msg && <p className="note">{msg}</p>}
          <div className="charts">
            <button type="submit" className="btn primary">儲存設定</button>
            <button type="button" className="btn" onClick={props.onClose}>關閉</button>
          </div>
          <p className="mute small">
            即時更新模型清單與用量上限請至 <a href="/classic" target="_blank" rel="noopener">舊版畫面「設定 → AI」</a>。
          </p>
        </form>
      </div>
    </div>
  );
}

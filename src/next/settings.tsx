/* 展示層：分析台設定抽屜（AI 服務商／模型／金鑰／使用量上限，以及回合擦拭間隔等製程參數；與現行版 localStorage 共用）。
   模型選單、模型檢查、使用量摘要與上限存檔都呼叫現行版同一份函式（src/ui/ai.mjs）。 */
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { AI_EFFORT_OPTION_TEXT, AI_PROVIDERS_META, aiEffortApplies, aiModelOptions, aiServerInfo, aiUsageSummary, checkAiModels, effectiveModelOf, loadAiCfg, saveAiCfg, saveAiLimitsToServer } from "./engine.mjs";

/** 上限範圍與現行版 snapshotAiInputsToCfg 相同 */
const LIMITS = {
  dailyReqLimit: { label: "每日請求上限（次）", min: 1, max: 500, def: 20, step: 1 },
  monthlyTokenLimit: { label: "每月 token 上限", min: 1000, max: 10000000, def: 500000, step: 1000 },
  monthlyUsdLimit: { label: "每月費用上限（USD）", min: 0.5, max: 500, def: 5, step: 0.5 },
} as const;
type LimitKey = keyof typeof LIMITS;

function clampLimit(k: LimitKey, raw: unknown): number {
  const L = LIMITS[k];
  const n = Number(raw);
  const v = Number.isFinite(n) && n !== 0 ? n : L.def;
  const r = k === "monthlyUsdLimit" ? Math.round(v * 100) / 100 : Math.round(v);
  return Math.min(Math.max(r, L.min), L.max);
}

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
  const [srv, setSrv] = useState<{ hasServerKey?: boolean; usage?: unknown; error?: string }>({});
  const [wipe, setWipe] = useState(String(props.wipe || 5));
  const [msg, setMsg] = useState("");
  const [checking, setChecking] = useState(false);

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

  /** 存檔前把上限夾在現行版相同的範圍內 */
  function normalized() {
    const p = { ...(cfg.providers[act] || {}) };
    for (const k of Object.keys(LIMITS) as LimitKey[]) p[k] = clampLimit(k, p[k]);
    return { ...cfg, providers: { ...cfg.providers, [act]: p } };
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next = normalized();
    setCfg(next);
    saveAiCfg(next);
    const w = Math.max(1, Math.min(100, Math.round(Number(wipe) || 5)));
    if (props.onWipeChange) props.onWipeChange(w);
    setMsg("設定已儲存");
    props.onSaved();
    const j = await saveAiLimitsToServer(next);
    if (j && j.usage) setSrv((s) => ({ ...s, usage: j.usage }));
  }

  async function check() {
    // 先存下抽屜裡尚未儲存的金鑰與模型；模型檢查讀的是存檔
    saveAiCfg(normalized());
    setChecking(true);
    setMsg("檢查中…");
    try {
      setMsg(await checkAiModels((n) => setMsg(n)));
    } finally {
      setCfg(loadAiCfg());
      setChecking(false);
    }
  }

  const options = aiModelOptions(act);
  const usageLine = srv.usage ? aiUsageSummary(srv.usage, prov as { dailyReqLimit?: number; monthlyUsdLimit?: number }, act) : "";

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
              <select value={String(prov.model || meta.defaultModel || "")} onChange={(e) => setProvField("model", e.target.value)} data-testid="ai-model">
                {options.map(([id, label]) => (
                  <option key={id} value={id}>{label || id}</option>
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
              <span>API 金鑰（{srv.hasServerKey ? "伺服器已設預設金鑰，可留空" : "請填寫金鑰"}）</span>
              <input type="password" value={String(prov.apiKey || "")} onChange={(e) => setProvField("apiKey", e.target.value)} autoComplete="off" />
            </label>
            {(Object.keys(LIMITS) as LimitKey[]).map((k) => (
              <label className="field" key={k}>
                <span>{LIMITS[k].label}</span>
                <input
                  type="number"
                  min={LIMITS[k].min}
                  max={LIMITS[k].max}
                  step={LIMITS[k].step}
                  value={prov[k] == null ? String(LIMITS[k].def) : String(prov[k])}
                  onChange={(e) => setProvField(k, e.target.value)}
                  data-testid={"ai-" + k}
                />
              </label>
            ))}
            <label className="field">
              <span>擦拭間隔（每幾片擦拭一次）</span>
              <input type="number" min="1" max="100" value={wipe} onChange={(e) => setWipe(e.target.value)} />
            </label>
          </div>
          {usageLine && (
            <p className="mute small" data-testid="ai-usage">
              {meta.label}：{usageLine}
            </p>
          )}
          {msg && (
            <p className="note" role="status" data-testid="ai-msg">
              {msg}
            </p>
          )}
          <div className="charts">
            <button type="submit" className="btn primary">儲存設定</button>
            <button type="button" className="btn" onClick={check} disabled={checking} data-testid="ai-check">
              {checking ? "檢查中…" : "檢查並更新模型清單"}
            </button>
            <button type="button" className="btn" onClick={props.onClose}>關閉</button>
          </div>
        </form>
      </div>
    </div>
  );
}

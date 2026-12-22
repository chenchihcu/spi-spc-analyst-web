/* 展示層：系統與 AI 設定（介面主題、AI 服務商與各家金鑰、模型、推理強度、自訂端點、使用量上限與用量、擦拭間隔，以及管理者才看得到的帳號權限）。
   與現行版「介面與 AI 服務」設定同一份 localStorage 與同一組函式（src/ui/ai.mjs）：模型選單、模型檢查、計價基準、
   用量上限存到伺服器都呼叫現行版函式；金鑰狀態與用量進度條的判斷在 src/app/ai-settings.mts，與現行版 updateAiKeyBadge、renderAiUsageUI 相同。 */
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  AI_CHECK_MODELS_BTN,
  AI_EFFORT_OPTION_TEXT,
  AI_PROVIDERS_META,
  AI_SERVER_META,
  aiEffortApplies,
  aiModelOptions,
  aiModelSig,
  aiPricingLabel,
  aiServerInfo,
  checkAiModels,
  effectiveModelOf,
  fmtAiListTime,
  loadAiCfg,
  loadAiLiveModels,
  loadAiVerified,
  saveAiCfg,
  saveAiLimitsToServer,
} from "./engine.mjs";
import { AdminUsersSection } from "./admin-users.tsx";
import { THEME_KEY, keyBadge, keyStatus, themeOf, usageBars } from "../app/ai-settings.mts";
import type { Bar, Theme, Usage } from "../app/ai-settings.mts";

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

/** 套用主題：跟隨系統時拿掉 data-theme，讓 light-dark() 依系統設定 */
export function applyTheme(t: Theme) {
  const root = typeof document !== "undefined" ? document.documentElement : null;
  if (!root) return;
  if (t === "auto") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", t);
}
export function savedTheme(): Theme {
  try {
    return themeOf(localStorage.getItem(THEME_KEY));
  } catch {
    return "auto";
  }
}

const THEMES: [Theme, string][] = [
  ["auto", "跟隨系統"],
  ["light", "明亮"],
  ["dark", "深色"],
];

function UsageBar(props: { bar: Bar; label: string; testid: string }) {
  const b = props.bar;
  return (
    <div className="ubar" data-testid={props.testid}>
      <div className="ubar-head">
        <b>
          {props.label} {b.title}
        </b>
        <span className="mono">{b.text}</span>
      </div>
      <div className="ubar-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={b.pct} aria-label={props.label + " " + b.title}>
        <i className={"ubar-fill " + b.tone} style={{ width: b.pct + "%" }} />
      </div>
    </div>
  );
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
  // 伺服器狀態（各服務商是否有伺服器金鑰、用量）：aiServerInfo 把結果寫進 AI_SERVER_META，這裡只觸發重繪
  const [, setSrvGen] = useState(0);
  const [srvErr, setSrvErr] = useState("");
  // 伺服器回報的目前服務商：是否有伺服器金鑰、最新用量（存檔後以伺服器回傳的用量為準，與現行版相同）
  const [srv, setSrv] = useState<{ prov: string; hasKey: boolean; usage: Usage | null }>({ prov: "", hasKey: false, usage: null });
  const [wipe, setWipe] = useState(String(props.wipe || 5));
  const [theme, setTheme] = useState<Theme>(() => savedTheme());
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState(() => String((cfg as { migrationNotice?: string }).migrationNotice || ""));
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let live = true;
    if (typeof fetch !== "function") return;
    aiServerInfo(act)
      .then((j) => {
        if (!live) return;
        setSrvErr(j && j.ok === false && j.error ? String(j.error) : "");
        setSrv({ prov: act, hasKey: Boolean(j && j.hasServerKey), usage: (j && (j.usage as Usage)) || null });
        setSrvGen((g) => g + 1);
      })
      .catch(() => {
        if (live) setSrvErr("");
      });
    return () => {
      live = false;
    };
  }, [act]);

  function setProvField(k: string, v: unknown, provId = act) {
    setCfg((c) => ({
      ...c,
      providers: {
        ...c.providers,
        [provId]: { ...(c.providers[provId] || {}), [k]: v },
      },
    }));
  }

  /** 存檔前把上限夾在現行版相同的範圍內，金鑰、端點與自訂模型去掉前後空白 */
  function normalized() {
    const providers = { ...cfg.providers };
    for (const id of Object.keys(providers)) {
      const p = { ...(providers[id] || {}) };
      for (const f of ["apiKey", "endpoint", "customModel"]) if (typeof p[f] === "string") p[f] = (p[f] as string).trim();
      if (id === act) for (const k of Object.keys(LIMITS) as LimitKey[]) p[k] = clampLimit(k, p[k]);
      providers[id] = p;
    }
    return { ...cfg, providers };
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
    const j = (await saveAiLimitsToServer(next)) as { usage?: Usage } | null;
    if (j && j.usage) setSrv((v) => ({ ...v, prov: next.activeProvider, usage: j.usage || null }));
    setSrvGen((g) => g + 1);
  }

  async function check() {
    // 先存下尚未儲存的金鑰與模型；模型檢查讀的是存檔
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

  /** 清除目前服務商的金鑰並立即存檔（與現行版「清除當前金鑰」相同） */
  function clearKey() {
    const next = normalized();
    next.providers[act] = { ...(next.providers[act] || {}), apiKey: "" };
    setCfg(next);
    saveAiCfg(next);
    setMsg(`已清除 ${meta.label} API 金鑰`);
  }

  function pickTheme(t: Theme) {
    setTheme(t);
    applyTheme(t);
    try {
      if (t === "auto") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, t);
    } catch {
      /* 無法存檔時只套用到這次 */
    }
  }

  const provIds = Object.keys(AI_PROVIDERS_META);
  const keys: Record<string, string> = Object.fromEntries(provIds.map((p) => [p, String((cfg.providers[p] || {}).apiKey || "")]));
  const srvKeys: Record<string, boolean> = Object.fromEntries(provIds.map((p) => [p, Boolean(AI_SERVER_META[p] && AI_SERVER_META[p].hasServerKey) || (srv.prov === p && srv.hasKey)]));
  const badge = keyBadge(act, meta.label, keys, srvKeys);

  // 模型選單：此金鑰查過可用清單時，不可用的模型標示並停用（與現行版相同）
  const av = AI_SERVER_META[act] && AI_SERVER_META[act].availableModels;
  const avail = av && av.sig === aiModelSig(act, prov) ? av.models : null;
  const options = aiModelOptions(act);
  const modelVal = options.some(([id]) => id === prov.model) ? String(prov.model) : meta.defaultModel;
  const effOn = aiEffortApplies(act, model);
  const recEff = String(meta.defaultEffort || "high");

  const lv = meta.liveModels ? loadAiLiveModels(act) : null;
  let listNote: string;
  if (lv) {
    const ver = loadAiVerified(act);
    listNote = `模型清單更新於 ${fmtAiListTime(lv.at)} · ${lv.models.length} 個模型` + (ver ? ` · 驗證可用 ${ver.models.length} 個` : " · 尚未驗證");
  } else {
    const presets = meta.models.map((x) => x[0]).filter((v) => v !== "custom");
    const n = avail ? presets.filter((v) => avail.includes(v)).length : null;
    listNote = `推薦型錄 ${presets.length} 個模型` + (n == null ? " · 尚未檢查" : ` · 此金鑰可用 ${n} 個`);
  }

  const usage = (srv.prov === act && srv.usage) || (AI_SERVER_META[act] && (AI_SERVER_META[act].usage as Usage | null)) || null;
  const lim = { dailyReqLimit: Number(prov.dailyReqLimit) || undefined, monthlyTokenLimit: Number(prov.monthlyTokenLimit) || undefined, monthlyUsdLimit: Number(prov.monthlyUsdLimit) || undefined };
  const bars = usageBars(usage, lim, Boolean(meta.free));

  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="h-settings-modal">
      <div className="modal wide">
        <div className="modal-head">
          <h2 id="h-settings-modal">系統與 AI 設定</h2>
          <button type="button" className="btn ghost" onClick={props.onClose} aria-label="關閉">關閉</button>
        </div>
        <form onSubmit={submit} className="modal-body">
          <section className="set-sec" aria-labelledby="h-set-ui">
            <h3 id="h-set-ui">介面</h3>
            <div className="seg3" role="group" aria-label="主題">
              {THEMES.map(([t, label]) => (
                <button key={t} type="button" aria-pressed={theme === t} className={theme === t ? "on" : ""} onClick={() => pickTheme(t)} data-testid={"theme-" + t}>
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="set-sec" aria-labelledby="h-set-ai">
            <h3 id="h-set-ai">
              AI 服務與配額{" "}
              <span className={"pill " + badge.tone} data-testid="ai-key-badge">
                {badge.text}
              </span>
            </h3>
            {srvErr && <p className="err small">{srvErr}</p>}
            <div className="form">
              <label className="field">
                <span>啟用服務商</span>
                <select value={act} onChange={(e) => setCfg({ ...cfg, activeProvider: e.target.value })} data-testid="ai-provider">
                  {Object.entries(AI_PROVIDERS_META).map(([k, m]) => (
                    <option key={k} value={k}>{m.label}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>模型（{meta.label}）</span>
                <select value={modelVal} onChange={(e) => setProvField("model", e.target.value)} data-testid="ai-model">
                  {options.map(([id, label]) => {
                    const ok = id === "custom" || !avail || avail.includes(id);
                    return (
                      <option key={id} value={id} disabled={!ok}>
                        {(label || id) + (ok ? "" : "（此金鑰不可用）")}
                      </option>
                    );
                  })}
                </select>
              </label>
              {prov.model === "custom" && (
                <label className="field">
                  <span>自訂模型名稱</span>
                  <input value={String(prov.customModel || "")} onChange={(e) => setProvField("customModel", e.target.value)} placeholder={meta.defaultModel} spellCheck={false} data-testid="ai-custom-model" />
                </label>
              )}
              <label className="field">
                <span>推理強度</span>
                <select value={String(prov.effort || recEff)} onChange={(e) => setProvField("effort", e.target.value)} disabled={!effOn} title={effOn ? undefined : "此模型不接受推理強度設定，依模型預設"} data-testid="ai-effort">
                  {(["high", "medium", "low"] as const).map((k) => (
                    <option key={k} value={k}>
                      {AI_EFFORT_OPTION_TEXT[k] + (k === recEff ? "（推薦）" : "")}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>自訂 API 端點（選填）</span>
                <input value={String(prov.endpoint || "")} onChange={(e) => setProvField("endpoint", e.target.value)} placeholder={"預設：" + String(meta.defaultEndpoint || "")} spellCheck={false} data-testid="ai-endpoint" />
              </label>
            </div>
            {!effOn && <p className="mute small">此模型不接受推理強度設定，依模型預設。</p>}

            <h4 className="set-h4">各服務商 API 金鑰</h4>
            <div className="form">
              {provIds.map((p) => {
                const m = AI_PROVIDERS_META[p];
                const st = keyStatus(keys[p], srvKeys[p]);
                return (
                  <div className="field" key={p} data-testid={"ai-key-" + p}>
                    <span>
                      {m.label} API Key <span className={"pill " + st.tone}>{st.text}</span>
                    </span>
                    <div className="keyrow">
                      <input
                        type={shown[p] ? "text" : "password"}
                        value={keys[p]}
                        onChange={(e) => setProvField("apiKey", e.target.value, p)}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={String(m.keyPlaceholder || "")}
                        aria-label={m.label + " API Key"}
                      />
                      <button type="button" className="btn ghost" onClick={() => setShown((s) => ({ ...s, [p]: !s[p] }))} aria-label={(shown[p] ? "隱藏 " : "顯示 ") + m.label + " API Key"}>
                        {shown[p] ? "隱藏" : "顯示"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <h4 className="set-h4">{meta.label} 配額上限</h4>
            <div className="form">
              {(Object.keys(LIMITS) as LimitKey[]).map((k) => {
                const off = k === "monthlyUsdLimit" && Boolean(meta.free);
                return (
                  <label className="field" key={k}>
                    <span>{LIMITS[k].label}</span>
                    <input
                      type="number"
                      min={LIMITS[k].min}
                      max={LIMITS[k].max}
                      step={LIMITS[k].step}
                      value={prov[k] == null ? String(LIMITS[k].def) : String(prov[k])}
                      onChange={(e) => setProvField(k, e.target.value)}
                      disabled={off}
                      title={off ? "免費服務商不計費" : undefined}
                      data-testid={"ai-" + k}
                    />
                  </label>
                );
              })}
            </div>
            <div className="chips">
              <span className="chip" data-testid="ai-price">計價基準：{aiPricingLabel(act, model)}</span>
              <span className="chip" data-testid="ai-list-note">{listNote}</span>
            </div>
            <div className="ubars">
              <UsageBar bar={bars.daily} label={meta.label} testid="ai-bar-daily" />
              <UsageBar bar={bars.monthly} label={meta.label} testid="ai-bar-monthly" />
            </div>
            <div className="chips" data-testid="ai-all-usage" aria-label="各服務商今日呼叫次數">
              {provIds.map((p) => {
                const u = (p === act ? usage : null) || (AI_SERVER_META[p] && (AI_SERVER_META[p].usage as Usage | null)) || null;
                const dl = Number((cfg.providers[p] || {}).dailyReqLimit) || 20;
                return (
                  <span key={p} className={"chip" + (p === act ? " on" : "")}>
                    {AI_PROVIDERS_META[p].label}：<b className="mono">{(u && u.dailyRequests) || 0}/{dl}</b> 次／日
                  </span>
                );
              })}
            </div>
          </section>

          <section className="set-sec" aria-labelledby="h-set-proc">
            <h3 id="h-set-proc">製程參數</h3>
            <div className="form">
              <label className="field">
                <span>擦拭間隔（每幾片擦拭一次）</span>
                <input type="number" min="1" max="100" value={wipe} onChange={(e) => setWipe(e.target.value)} />
              </label>
            </div>
          </section>

          <AdminUsersSection />

          {msg && (
            <p className="note" role="status" data-testid="ai-msg">
              {msg}
            </p>
          )}
          <div className="charts">
            <button type="submit" className="btn primary">儲存設定</button>
            <button type="button" className="btn" onClick={check} disabled={checking} data-testid="ai-check">
              {checking ? "檢查中…" : AI_CHECK_MODELS_BTN}
            </button>
            <button type="button" className="btn" onClick={clearKey} data-testid="ai-clear-key">清除當前金鑰</button>
            <button type="button" className="btn" onClick={props.onClose}>關閉</button>
          </div>
        </form>
      </div>
    </div>
  );
}

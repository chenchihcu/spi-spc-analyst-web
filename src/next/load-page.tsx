/* 展示層：第 0 層「載入」——本機檔案、雲端紀錄、座標檔、回合清單與料號規格 */
import { useState, useEffect, useRef } from "react";
import type { ChangeEvent } from "react";
import type { TraceInfo } from "../app/trace.mts";
import { checkTrace, TRACE_FIELDS } from "../app/trace.mts";
import { placeLight } from "../app/place-match.mts";
import type { LegacyRecord, Run } from "./engine.mjs";
import { waitLonger, legacyRecords, legacyFile, runFacts, placeFromRecord } from "./engine.mjs";
import type { SavedSpec, Opened, CloudRecord } from "./cloud.mts";
import { listPlaces, fetchBytes, pageMeasurements, openRecord } from "./cloud.mts";
import { errText } from "../app/format.mts";
import { downloadBlob } from "./download.mts";
import { ON_SITE, MAX_RUNS, SAMPLE_TRACE, fileNeed, missingOf } from "./run-state.ts";
import type { FileAsk, FileOpt, SwitchSpec, LocalPlace, FileNeed, MissingAperture } from "./run-state.ts";

const LEGACY_KIND: Record<string, string> = { spi: "量測", place: "座標檔", spec: "料號規格", layout: "板面圖檔" };

/** 這台瀏覽器的舊資料（只讀）：v10.3.0 前存在瀏覽器裡的紀錄，可下載原始檔，量測檔也可直接開啟分析；沒有舊資料時不顯示 */
function LegacyPanel(props: { onOpen: (name: string, bytes: Uint8Array, stencil: number | null) => void }) {
  const [recs, setRecs] = useState<LegacyRecord[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    legacyRecords().then((l) => live && setRecs(l));
    return () => {
      live = false;
    };
  }, []);
  if (!recs.length) return null;
  async function get(r: LegacyRecord, open: boolean) {
    setErr("");
    try {
      const bytes = await legacyFile(r);
      if (open) {
        props.onOpen(r.name, bytes, r.stencil);
        return;
      }
      downloadBlob(r.name || r.id, new Blob([bytes as BlobPart]));
    } catch (e) {
      setErr(`${r.name}：${errText(e)}`);
    }
  }
  return (
    <details className="drop dim" data-testid="legacy">
      <summary>
        <b>這台瀏覽器的舊資料 {recs.length} 筆</b> <span className="mute small">（唯讀；可下載原始檔或開啟量測檔分析）</span>
      </summary>
      <ul className="recs">
        {recs.map((r) => (
          <li key={r.id}>
            <div className="rec-main">
              <b>{[r.part, r.rev, r.side].filter(Boolean).join(" ") || r.name}</b> <span className="pill">{LEGACY_KIND[r.kind] || r.kind}</span>
              <div className="mute small">{[r.lot && `批號 ${r.lot}`, r.name, r.created ? new Date(r.created).toLocaleDateString("zh-Hant") : ""].filter(Boolean).join(" · ")}</div>
            </div>
            <button type="button" className="btn" onClick={() => get(r, false)}>
              下載原始檔
            </button>
            {r.kind === "spi" && (
              <button type="button" className="btn" onClick={() => get(r, true)}>
                開啟分析
              </button>
            )}
          </li>
        ))}
      </ul>
      {err && <p className="err">{err}</p>}
    </details>
  );
}

/** 回合清單一列：名稱（點選切換）、板數與筆數、鋼板厚度、改名、移除；改名規則與現行版「回合管理」相同（safeId） */
/** 座標檔 × 量測紀錄自動比對的燈號：對得上綠燈、對不上紅燈，加一行簡短說明；沒套用座標檔則不顯示 */
function PlaceLamp(props: { run: Run }) {
  const l = placeLight(props.run.placeCheck);
  if (!l) return null;
  return (
    <span className={"lamp " + (l.ok ? "ok" : "ng")} role="status" data-testid="place-lamp" title={l.detail || undefined}>
      <i aria-hidden="true" />
      <span className="sr">{l.ok ? "綠燈：" : "紅燈："}</span>
      {l.text}
    </span>
  );
}

function RunItem(props: { run: Run; current: boolean; onPick: () => void; onRemove: () => void; onRename: (name: string) => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  const f = runFacts(props.run);
  const done = () => {
    if (edit !== null && edit.trim() && edit !== props.run.name) props.onRename(edit);
    setEdit(null);
  };
  return (
    <li className={props.current ? "on" : ""}>
      {edit === null ? (
        <button type="button" className="link" onClick={props.onPick} aria-current={props.current ? "true" : undefined}>
          {props.run.name}
        </button>
      ) : (
        <input
          type="text"
          value={edit}
          autoFocus
          aria-label={"回合名稱：" + props.run.name}
          onChange={(e) => setEdit(e.target.value)}
          onBlur={done}
          onKeyDown={(e) => {
            if (e.key === "Enter") done();
            if (e.key === "Escape") setEdit(null);
          }}
        />
      )}
      {props.run.cfg.specSrc === "none" && <span className="pill ng">沒有規格</span>}
      <PlaceLamp run={props.run} />
      <span className="mute small">
        {f.boards.length} 片板 · {f.pads.toLocaleString("zh-Hant")} 筆 · 鋼板 {String(props.run.cfg.stencil)} µm
      </span>
      {edit === null && (
        <button type="button" className="btn ghost" onClick={() => setEdit(props.run.name)} aria-label={"改名 " + props.run.name}>
          改名
        </button>
      )}
      <button type="button" className="btn ghost" onClick={props.onRemove} aria-label={"移除 " + props.run.name}>
        移除
      </button>
    </li>
  );
}

/** 讀檔時要使用者決定的事。背景讀檔逾時可以再等；缺資料時請使用者補填：加工廠橫排要鋼板厚度、高度欄沒標單位要選 µm／mm */
function FileAskBox(props: { ask: FileAsk; onAnswer: (more: FileOpt) => void; onCancel: () => void }) {
  const [thk, setThk] = useState("");
  const [aps, setAps] = useState<Record<string, { L: string; W: string }>>({});
  const n = Number(thk);
  const ok = thk.trim() !== "" && Number.isFinite(n) && n >= 30 && n <= 300;
  if (props.ask.need === "slow")
    return (
      <div className="ask" role="group" aria-label="讀檔時間較長" data-testid="file-ask">
        <p>
          {props.ask.name}：{props.ask.msg}
        </p>
        <button type="button" className="btn" onClick={() => { waitLonger(false); props.onAnswer({}); }}>
          重試
        </button>
        <button type="button" className="btn" onClick={() => { waitLonger(true); props.onAnswer({}); }} data-testid="calc-anyway">
          仍要計算
        </button>
        <button type="button" className="btn ghost" onClick={props.onCancel}>
          取消
        </button>
      </div>
    );
  if (props.ask.need === "decimal_sep")
    return (
      <div className="ask" role="group" aria-label="數值的逗號" data-testid="file-ask">
        <p>
          {props.ask.name}：{props.ask.msg || "數值裡的逗號可能是小數點也可能是千分位"}
        </p>
        <button type="button" className="btn" onClick={() => props.onAnswer({ decimalSep: "comma" })}>
          逗號是小數點
        </button>
        <button type="button" className="btn" onClick={() => props.onAnswer({ decimalSep: "dot" })}>
          逗號是千分位
        </button>
        <button type="button" className="btn ghost" onClick={props.onCancel}>
          取消
        </button>
      </div>
    );
  if (props.ask.need === "date_order")
    return (
      <div className="ask" role="group" aria-label="日期順序" data-testid="file-ask">
        <p>
          {props.ask.name}：{props.ask.msg}
        </p>
        <button type="button" className="btn" onClick={() => props.onAnswer({ dateOrder: "DMY" })}>
          日／月／年
        </button>
        <button type="button" className="btn" onClick={() => props.onAnswer({ dateOrder: "MDY" })}>
          月／日／年
        </button>
        <button type="button" className="btn ghost" onClick={props.onCancel}>
          取消
        </button>
      </div>
    );
  if (props.ask.need === "height_unit")
    return (
      <div className="ask" role="group" aria-label="高度單位" data-testid="file-ask">
        <p>{props.ask.name} 的高度欄沒有標單位，請選：</p>
        <button type="button" className="btn" onClick={() => props.onAnswer({ heightUnit: "um" })}>
          µm
        </button>
        <button type="button" className="btn" onClick={() => props.onAnswer({ heightUnit: "mm" })}>
          mm
        </button>
        <button type="button" className="btn ghost" onClick={props.onCancel}>
          取消
        </button>
      </div>
    );
  if (props.ask.need === "aperture") {
    const list = props.ask.missing && props.ask.missing.length ? props.ask.missing : [];
    const val = (k: string, f: "L" | "W") => Number((aps[k] || { L: "", W: "" })[f]);
    const allOk = list.length > 0 && list.every((m) => val(m.key, "L") > 0 && val(m.key, "L") <= 50 && val(m.key, "W") > 0 && val(m.key, "W") <= 50);
    return (
      <form
        className="ask"
        aria-label="開孔尺寸"
        data-testid="file-ask"
        onSubmit={(e) => {
          e.preventDefault();
          if (allOk) props.onAnswer({ apertures: Object.fromEntries(list.map((m) => [m.key, { L: val(m.key, "L"), W: val(m.key, "W") }])) });
        }}
      >
        <p>{props.ask.name} 是振順豐格式，換算體積／面積 % 要開孔尺寸，請提供：</p>
        {list.map((m) => (
          <span key={m.key}>
            <label className="field">
              <span>{m.pkg ? `${m.pkg}（${m.ref}）` : m.ref} 開孔長（mm）</span>
              <input type="number" inputMode="decimal" min={0} step="any" value={(aps[m.key] || { L: "", W: "" }).L} onChange={(e) => setAps((s) => ({ ...s, [m.key]: { ...(s[m.key] || { L: "", W: "" }), L: e.target.value } }))} />
            </label>
            <label className="field">
              <span>{m.pkg ? `${m.pkg}（${m.ref}）` : m.ref} 開孔寬（mm）</span>
              <input type="number" inputMode="decimal" min={0} step="any" value={(aps[m.key] || { L: "", W: "" }).W} onChange={(e) => setAps((s) => ({ ...s, [m.key]: { ...(s[m.key] || { L: "", W: "" }), W: e.target.value } }))} />
            </label>
          </span>
        ))}
        <button type="submit" className="btn" disabled={!allOk}>
          換算並載入
        </button>
        <button type="button" className="btn ghost" onClick={props.onCancel}>
          取消
        </button>
      </form>
    );
  }
  return (
    <form
      className="ask"
      aria-label="鋼板厚度"
      data-testid="file-ask"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) props.onAnswer({ stencil: n });
      }}
    >
      <p>{props.ask.name} 是加工廠橫排格式，換算要鋼板厚度：</p>
      <label className="field">
        <span>鋼板厚度（µm，30–300）</span>
        <input type="number" inputMode="decimal" min={30} max={300} value={thk} onChange={(e) => setThk(e.target.value)} />
      </label>
      <button type="submit" className="btn" disabled={!ok}>
        換算並載入
      </button>
      <button type="button" className="btn ghost" onClick={props.onCancel}>
        取消
      </button>
    </form>
  );
}

export function LoadPage(props: {
  run: Run | null;
  facts: ReturnType<typeof runFacts> | null;
  trace: TraceInfo;
  setTrace: (t: TraceInfo) => void;
  check: ReturnType<typeof checkTrace>;
  loadError: string;
  /** 正在讀取的本機檔名 */
  reading: string;
  fileAsk: FileAsk | null;
  onFileAnswer: (more: FileOpt) => void;
  onFileCancel: () => void;
  /** 本機檔案開的回合才有：指定檔案裡哪一欄是什麼 */
  onColumns?: () => void;
  locked: (keyof TraceInfo)[];
  notes: string[];
  saved: SavedSpec | null;
  onSwitchSpec: SwitchSpec;
  runs: Run[];
  onPick: (id: number) => void;
  onRemove: (id: number) => void;
  onRename: (id: number, name: string) => void;
  onOpenLegacy: (name: string, bytes: Uint8Array, stencil: number | null) => void;
  onOpened: (o: Opened) => void;
  onSample: () => void;
  onFile: (e: ChangeEvent<HTMLInputElement>) => void;
  onOpenUpload?: () => void;
  onOpenSpec?: () => void;
  onOpenStencil?: () => void;
  localPlace: LocalPlace | null;
  onPickPlace: (p: LocalPlace | null) => void;
  onRegisterPlace: () => void;
  cloudGen?: number;
  /** 鋼板厚度欄填完（離開欄位）：套到計算 */
  onStencilDone: () => void;
  onStart: () => void;
}) {
  const { run, facts, trace, setTrace, check } = props;
  const noSpec = !!run && run.cfg.specSrc === "none";
  return (
    <section className="page load" aria-labelledby="h-load">
      <h1 id="h-load">載入資料</h1>
      <p className="flow">① 載入檔案 ── ② 製程資料 ── ③ 開始分析</p>
      <div className="cols">
        <div>
          <h2>① 載入檔案</h2>
          <div className="drop">
            <b>SPI 量測紀錄（CSV、Excel）</b>
            <label className="btn">
              選擇檔案
              <input type="file" accept=".csv,.txt,.tsv,.xlsx" onChange={props.onFile} className="sr" aria-label="選擇 SPI 量測檔" />
            </label>
            <button type="button" className="btn" onClick={props.onSample}>
              載入範例資料（2 個回合）
            </button>
          </div>
          {ON_SITE && <LocalPlacePanel value={props.localPlace} onPick={props.onPickPlace} onRegister={props.onRegisterPlace} cloudGen={props.cloudGen} />}
          {ON_SITE ? (
            <CloudPanel onOpened={props.onOpened} onOpenUpload={props.onOpenUpload} onOpenSpec={props.onOpenSpec} cloudGen={props.cloudGen} />
          ) : (
            <div className="drop dim">
              <b>雲端紀錄與受控座標檔</b>
              <span className="mute">登入正式站後才能從雲端開啟；預覽頁先用量測檔內的座標。</span>
            </div>
          )}
          <LegacyPanel onOpen={props.onOpenLegacy} />
          {props.fileAsk && <FileAskBox ask={props.fileAsk} onAnswer={props.onFileAnswer} onCancel={props.onFileCancel} />}
          {props.reading && <p className="mute" role="status" aria-live="polite">讀取中：{props.reading}…</p>}
          {props.loadError && <p className="err">{props.loadError}</p>}
          {props.runs.length > 0 && (
            <div className="runs" data-testid="runs">
              <b>已載入 {props.runs.length} 個回合</b>
              <span className="mute small">最多 {MAX_RUNS} 個；「比較與報告」可以挑兩個比較</span>
              <ul>
                {props.runs.map((r) => (
                  <RunItem key={r.id} run={r} current={r.id === props.run?.id} onPick={() => props.onPick(r.id)} onRemove={() => props.onRemove(r.id)} onRename={(n) => props.onRename(r.id, n)} />
                ))}
              </ul>
            </div>
          )}
          {run && facts && (
            <ul className="readout" aria-label="讀取結果">
              <li>✓ 讀到 {facts.boards.length} 片板、{facts.pads.toLocaleString("zh-Hant")} 筆焊墊量測</li>
              <li>✓ {facts.groups.length} 個元件群組、{facts.comps} 個元件</li>
              {props.notes.length > 0 ? (
                props.notes.map((n) => <li key={n}>{(/無法|沒有|不套用|要等/.test(n) ? "△ " : "✓ ") + n}</li>)
              ) : (
                <li>{run.sample ? "✓ 規格：內建示範規格" : run.cfg.specSrc === "part" ? "✓ 規格：料號規格" : "△ 規格：分享連結與本機檔案先用示範規格；要用料號規格請從雲端紀錄開啟"}</li>
              )}
              {(run.readNotes || []).map((n) => <li key={n}>△ {n}</li>)}
            </ul>
          )}
          {run && props.saved && <SpecSwitch key={run.id} run={run} saved={props.saved} onSwitch={props.onSwitchSpec} />}
          {run && props.onOpenStencil && (
            <div className="charts">
              {props.onColumns && (
                <button type="button" className="btn" onClick={props.onColumns} data-testid="open-columns">
                  欄位對應
                </button>
              )}
              <button type="button" className="btn" onClick={props.onOpenStencil} data-testid="open-stencil">
                鋼板設定（{String(run.cfg.stencil)} µm）
              </button>
            </div>
          )}
        </div>
        <div>
          <h2>
            ② 製程資料 <span className="mute small">＊必填</span>
          </h2>
          <div className="form">
            {TRACE_FIELDS.map((f) => (
              <label key={f.key} className={"field" + (run && f.required && !trace[f.key].trim() ? " need" : "") + (!run || props.locked.includes(f.key) || f.auto ? " lock" : "")}>
                <span>
                  {f.label}
                  {f.required ? "＊" : ""}
                </span>
                <input
                  type={f.type}
                  value={trace[f.key]}
                  onChange={f.auto ? undefined : (e) => setTrace({ ...trace, [f.key]: e.target.value })}
                  onBlur={f.key === "stencil" ? props.onStencilDone : undefined}
                  aria-required={f.required}
                  disabled={!run}
                  readOnly={f.auto || props.locked.includes(f.key)}
                  placeholder={f.auto ? "載入量測資料後自動算出" : undefined}
                  title={f.auto ? "依量測資料的板數自動算出，不能手動填寫" : undefined}
                />
              </label>
            ))}
          </div>
          {run && run.sample && (
            <button type="button" className="btn ghost" onClick={() => setTrace({ ...SAMPLE_TRACE, stencil: String(run.cfg.stencil) })}>
              填入範例值
            </button>
          )}
          {props.locked.length > 0 && <p className="mute small">灰色欄位由雲端紀錄帶入，不能改</p>}
          {check.qtyNote && <p className="note">{check.qtyNote}</p>}
          <p className="complete">
            追溯性完整度：必填 {check.filled}／{check.required} 已填
          </p>
          {check.invalid.map((x) => <p key={x} className="err" role="alert">{x}</p>)}
          {check.missing.length > 0 && <p className="mute small">還沒填：{check.missing.join("、")}</p>}
          <button type="button" className="btn primary" disabled={!check.ready || noSpec} onClick={props.onStart}>
            ③ 開始分析 →
          </button>
          {noSpec ? (
            <div className="err" data-testid="no-spec">
              <p>這個料號還沒有預設規格，不能分析；請先定義料號預設規格後再重新開啟雲端紀錄。</p>
              {ON_SITE && props.onOpenSpec && (
                <button type="button" className="btn" onClick={props.onOpenSpec}>
                  定義料號規格
                </button>
              )}
            </div>
          ) : (
            !check.ready && <p className="mute small">{run ? "必填沒填完時，開始分析的按鈕不能按" : "先載入量測檔"}</p>
          )}
        </div>
      </div>
    </section>
  );
}

const LIFE: Record<string, { text: string; tone: "ok" | "warn" | "ng" }> = {
  active: { text: "受控", tone: "ok" },
  legacy: { text: "舊資料", tone: "warn" },
  superseded: { text: "修正前版本", tone: "warn" },
  pending_review: { text: "待判定", tone: "ng" },
};
const fmtWhen = (t: number) => (t ? new Date(t).toLocaleString("zh-TW", { hour12: false }) : "—");

/**
 * 本機量測檔用的受控座標檔：依料號、版次、面別列出雲端已驗證的座標檔（與現行版匯入的「受控座標檔」同一份清單），
 * 取回時核對指紋並解析。座標檔只能由管理者在「記錄庫 → 座標檔」登錄。
 */
function LocalPlacePanel(props: { value: LocalPlace | null; onPick: (p: LocalPlace | null) => void; onRegister: () => void; cloudGen?: number }) {
  const [part, setPart] = useState("");
  const [rev, setRev] = useState("");
  const [side, setSide] = useState<"TOP" | "BOT">("TOP");
  const [list, setList] = useState<CloudRecord[] | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    const f = typeof fetch === "function" ? fetch.bind(globalThis) : null;
    if (!f || !part.trim()) { setList(null); return; }
    let live = true;
    const t = setTimeout(() => {
      listPlaces(f, part, side, rev)
        .then((l) => live && (setList(l), setErr("")))
        .catch((e) => live && (setList([]), setErr(errText(e))));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [part, rev, side, props.cloudGen]);

  async function use(rec: CloudRecord) {
    setBusy(rec.id);
    setErr("");
    try {
      const parsed = await placeFromRecord(rec, await fetchBytes(fetch.bind(globalThis), rec, "座標檔"));
      props.onPick({ rec, parsed, side: rec.side === "BOT" ? "BOT" : rec.side === "TOP" ? "TOP" : side });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy("");
    }
  }

  const v = props.value;
  return (
    <div className="drop" data-testid="local-place">
      <b>受控座標檔（本機量測檔用）</b>
      <span className="mute small">選了之後，本機量測檔依位號套用實際位置與封裝群組；目前已載入的本機回合會用它重新讀取。雲端紀錄沿用上傳時連結的座標檔。</span>
      {v ? (
        <p className="note" role="status">
          使用中：{v.rec.part} {v.rec.rev} {v.side}（{v.rec.name}）{" "}
          <button type="button" className="btn ghost" onClick={() => props.onPick(null)}>不用座標檔</button>
        </p>
      ) : null}
      <div className="cloud-bar">
        <input aria-label="座標檔料號" placeholder="產品料號" value={part} onChange={(e) => setPart(e.target.value)} />
        <input aria-label="座標檔版次" placeholder="版次（選填）" value={rev} onChange={(e) => setRev(e.target.value)} />
        <select aria-label="座標檔面別" value={side} onChange={(e) => setSide(e.target.value === "BOT" ? "BOT" : "TOP")}>
          <option value="TOP">TOP</option>
          <option value="BOT">BOT</option>
        </select>
      </div>
      {list && list.length > 0 && (
        <ul className="recs" aria-label="符合的座標檔">
          {list.map((p) => (
            <li key={p.id}>
              <div className="rec-main">
                <b>{p.part} {p.rev} {p.side === "BOTH" ? "TOP＋BOT" : p.side}</b>
                {p.isDefault && <span className="pill ok">預設</span>}
                <span className="mute small"> · {p.name}</span>
              </div>
              {(() => {
                // 雙面座標檔選了 TOP 後切到 BOT，同一份檔案還能再選一次換面別，不能擋
                const inUse = Boolean(v && v.rec.id === p.id && (p.side !== "BOTH" || v.side === side));
                return (
                  <button type="button" className="btn" disabled={!!busy || inUse} onClick={() => use(p)}>
                    {busy === p.id ? "取回中…" : inUse ? "使用中" : "使用"}
                  </button>
                );
              })()}
            </li>
          ))}
        </ul>
      )}
      {list && list.length === 0 && !err && <p className="mute small">沒有符合 {part.trim()} {side} 的有效座標檔。</p>}
      {err && <p className="err">{err}</p>}
      <span className="mute small">
        還沒有座標檔？管理者可在「記錄庫 → 座標檔」登錄。{" "}
        <button type="button" className="btn ghost" onClick={props.onRegister}>登錄座標檔</button>
      </span>
    </div>
  );
}
/** 有保存存檔時規格的紀錄：這次分析改看目前預設規格，或改回存檔時的規格 */
function SpecSwitch(props: { run: Run; saved: SavedSpec; onSwitch: SwitchSpec }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const onToday = (props.run.cfg.partSpec as { basis?: string } | null | undefined)?.basis === "today";
  if (onToday && !props.saved.pick) return null;
  // 清單外高 #13：存檔規格驗證失敗（pick=null）時不提供一鍵改用目前預設——切過去就回不來，
  // 容易誤以為判定界限沒變。只明示狀態，要用目前預設請重新開啟紀錄並確認。
  if (!onToday && !props.saved.pick) {
    return (
      <div className="charts">
        <span className="mute small" role="status">存檔時保存的規格 v{props.saved.ver} 無法驗證，未套用任何規格；判定與能力指標要等規格定義。</span>
      </div>
    );
  }
  async function go() {
    setBusy(true);
    setMsg("");
    try {
      setMsg(await props.onSwitch(props.run, props.saved, onToday));
    } catch (e) {
      setMsg("無法取回目前預設規格：" + errText(e) + "；規格維持不變");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="charts">
      <button type="button" className="btn" onClick={go} disabled={busy} data-testid="spec-switch">
        {onToday ? `改回存檔時的規格 v${props.saved.ver}` : "改用目前預設規格"}
      </button>
      {msg && <span className="mute small" role="status">{msg}</span>}
    </div>
  );
}

/** 雲端量測紀錄：清單、搜尋、開啟。開啟時核對原始檔指紋，套用當時的座標檔與存檔時保存的料號規格。 */
function CloudPanel(props: { onOpened: (o: Opened) => void; onOpenUpload?: () => void; onOpenSpec?: () => void; cloudGen?: number }) {
  const [recs, setRecs] = useState<CloudRecord[] | null>(null);
  const [next, setNext] = useState("");
  const [total, setTotal] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  const [gen, setGen] = useState(0);
  /** 清單世代：搜尋／重新整理推進，進行中的載入更多舊回應丟棄，不 append 到新清單 */
  const pageGen = useRef(0);
  /** 開啟時要使用者回答的問題；已回答的留在 opt，連續問兩題時不會忘記前一題 */
  const [ask, setAsk] = useState<{ rec: CloudRecord; opt: FileOpt; need: FileNeed; msg?: string; missing?: MissingAperture[] } | null>(null);

  // 關鍵字停止輸入 300 ms 後才向伺服器查；1 個字不查
  useEffect(() => {
    const t = setTimeout(() => setQd(q.trim().length >= 2 ? q.trim() : ""), 300);
    return () => clearTimeout(t);
  }, [q]);

  // 只取最新一頁（50 筆）；要更早的按「載入更多」，不再一次下載全部量測紀錄
  useEffect(() => {
    pageGen.current++;
    let live = true;
    setRecs(null);
    setNext("");
    setTotal(null);
    setErr("");
    const f = typeof fetch === "function" ? fetch.bind(globalThis) : null;
    if (!f) {
      setErr("此瀏覽器無法連線");
      return;
    }
    pageMeasurements(f, { q: qd })
      .then((pg) => {
        if (!live) return;
        setRecs(pg.records);
        setNext(pg.next);
        setTotal(pg.total);
      })
      .catch((e) => live && setErr(errText(e)));
    return () => {
      live = false;
    };
  }, [gen, qd, props.cloudGen]);

  async function loadMore() {
    if (!next || more) return;
    const g = pageGen.current;
    setMore(true);
    try {
      const pg = await pageMeasurements(fetch.bind(globalThis), { q: qd, cursor: next });
      if (g !== pageGen.current) return;
      setRecs((old) => {
        const have = new Set((old || []).map((r) => r.id));
        return (old || []).concat(pg.records.filter((r) => !have.has(r.id)));
      });
      setNext(pg.next);
    } catch (e) {
      if (g === pageGen.current) setErr(errText(e));
    } finally {
      setMore(false);
    }
  }

  async function open(r: CloudRecord, opt: FileOpt = {}) {
    setBusy(r.id);
    setErr("");
    setAsk(null);
    try {
      props.onOpened(await openRecord(fetch.bind(globalThis), r, opt));
    } catch (e) {
      const need = fileNeed(e);
      if (need) setAsk({ rec: r, opt, need, msg: e instanceof Error ? e.message : "", missing: missingOf(e) });
      else setErr(`無法開啟 ${r.part} ${r.rev}：${errText(e)}`);
    } finally {
      setBusy(null);
    }
  }

  const hits = recs || [];
  return (
    <div className="drop cloud" data-testid="cloud-panel">
      <b>雲端量測紀錄</b>
      <div className="cloud-bar">
        <input type="search" placeholder="搜尋料號、版次、面別、批號、工單、量測日期、上傳者" value={q} onChange={(e) => setQ(e.target.value)} aria-label="搜尋雲端紀錄" />
        <button type="button" className="btn" onClick={() => setGen((g) => g + 1)} disabled={recs === null && !err}>
          重新整理
        </button>
      </div>
      <div className="charts">
        {props.onOpenUpload && (
          <button type="button" className="btn" onClick={props.onOpenUpload}>
            上傳至雲端
          </button>
        )}
        {props.onOpenSpec && (
          <button type="button" className="btn" onClick={props.onOpenSpec}>
            料號規格設定
          </button>
        )}
      </div>
      {err && <p className="err">{err}</p>}
      {ask && (
        <FileAskBox
          ask={{ name: [ask.rec.part, ask.rec.rev, ask.rec.side].filter(Boolean).join(" ") || ask.rec.name, bytes: new Uint8Array(), need: ask.need, opt: ask.opt, msg: ask.msg, missing: ask.missing }}
          onAnswer={(more) => open(ask.rec, { ...ask.opt, ...more })}
          onCancel={() => setAsk(null)}
        />
      )}
      {recs === null && !err && <p className="mute small">讀取中…</p>}
      {q.trim().length === 1 && <p className="mute small">關鍵字請輸入至少 2 個字</p>}
      {recs && recs.length === 0 && <p className="mute small">{qd ? "沒有符合的量測紀錄" : "雲端還沒有量測紀錄；可按上方「上傳至雲端」匯入並存檔"}</p>}
      {recs && recs.length > 0 && (
        <>
          <p className="mute small">
            {total == null ? `${recs.length} 筆` : qd ? `符合 ${total} 筆` : `共 ${total} 筆`}
            {total != null && total > recs.length ? `，已顯示最新 ${recs.length} 筆` : ""}
          </p>
          <ul className="recs" aria-label="雲端量測紀錄">
            {hits.map((r) => {
              const life = LIFE[r.lifecycle] || LIFE.legacy;
              return (
                <li key={r.id}>
                  <div className="rec-main">
                    <b>
                      {[r.part, r.rev, r.side].filter(Boolean).join(" ") || r.name}
                    </b>{" "}
                    <span className={"pill " + life.tone}>{life.text}</span>
                    <div className="mute small">
                      {[r.lot && `批號 ${r.lot}`, r.workOrder && `工單 ${r.workOrder}`, r.measuredDate && `量測 ${r.measuredDate}`, r.boards ? `${r.boards} 片` : ""].filter(Boolean).join(" · ") || r.name}
                    </div>
                    <div className="mute small">
                      {r.user} · {fmtWhen(r.created)}
                    </div>
                  </div>
                  <button type="button" className="btn" disabled={busy !== null || r.lifecycle === "pending_review"} onClick={() => open(r)} data-testid="cloud-open">
                    {busy === r.id ? "開啟中…" : "開啟"}
                  </button>
                </li>
              );
            })}
          </ul>
          {next && (
            <button type="button" className="btn" onClick={loadMore} disabled={more} data-testid="cloud-more">
              {more ? "載入中…" : "載入更多"}
            </button>
          )}
        </>
      )}
    </div>
  );
}

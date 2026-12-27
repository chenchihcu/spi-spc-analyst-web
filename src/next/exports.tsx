/* 展示層：「比較與報告」頁的「匯出與分享」。檔案內容全部來自 engine.exportFile（與現行版匯出中心同一組函式），
   雲端紀錄的回合每次匯出前都重新確認紀錄狀態，規則與現行版 save() 相同。分享連結格式與現行版相同（板序為新增欄位，舊版忽略），開啟仍在現行版；分享前揭露實際外流內容，雲端紀錄同匯出確認狀態。 */
import { useState } from "react";
import { useCalc } from "./use-calc.tsx";
import { MailCard } from "./mail-card.tsx";
import { LIFECYCLE_TEXT, browserDownload, exportFile, shareDisclosureOf, sharePackOf } from "./engine.mjs";
import type { AoiRow, ExportKind, Run, Scope } from "./engine.mjs";
import { createShare, myShares, recordLifecycle, revokeShare } from "./cloud.mts";
import type { ShareItem, ShareMade } from "./cloud.mts";
import { downloadBlob } from "./download.mts";

/** 分享資料大小估算：gzip 後每筆量測約 0.045 KB（實測樣本） */
const SHARE_KB_PER_ROW = 0.045;

/** 回合的雲端來源紀錄（本機檔案與範例資料沒有） */
export interface RunSource {
  id: string;
  supplierWo: string;
  outsourceWo: string;
  lot: string;
  part: string;
  side: string;
  sha256: string;
}

/** 比較用的兩個回合（與「回合比較」分頁同一組選擇） */
export interface CmpPick {
  a: Run;
  b: Run;
  metric: string;
  /** A、B 各自的來源雲端紀錄（本機或範例回合為 null） */
  srcs?: (RunSource | null)[];
}

interface Item {
  kind: ExportKind;
  title: string;
  ext: string;
  desc: string;
}

const GROUPS: readonly { title: string; note: string; items: readonly Item[] }[] = [
  {
    title: "報告與問題清單",
    note: "隨分析範圍",
    items: [
      { kind: "rep-pdf", title: "完整 SPC 分析報告", ext: ".pdf", desc: "包含圖表、製程能力與判定總結" },
      { kind: "rep-pdf-lite", title: "精簡版分析報告", ext: ".pdf", desc: "圖檔轉 JPEG 壓縮，便於 Email 寄送；實際大小依內容而定，匯出後會顯示" },
      { kind: "rep-md", title: "完整分析報告", ext: ".md", desc: "結構化純文字完整分析結論" },
      { kind: "ai-md", title: "AI 診斷報告", ext: ".md", desc: "「AI 診斷」分頁的分析結果" },
      { kind: "iss-xlsx", title: "問題偵測缺陷清單", ext: ".xlsx", desc: "完整問題統計與 Excel 試算表" },
      { kind: "iss-csv", title: "問題清單資料庫", ext: ".csv", desc: "輕量化 CSV 缺陷數據與指標" },
      { kind: "iss-md", title: "問題清單", ext: ".md", desc: "問題、證據與建議動作" },
      { kind: "stats-csv", title: "超規與離群焊墊清單", ext: ".csv", desc: "超出規格或偏離群組中位數超過 3σ 的焊墊，另含 X̄ 圖判異的板" },
      { kind: "board-csv", title: "各板統計彙總表", ext: ".csv", desc: "每塊基板之均值、標準差與合格率" },
      { kind: "def-csv", title: "不良焊墊明細表", ext: ".csv", desc: "違反規格上下限之焊墊明細數值" },
      { kind: "snap-3d", title: "3D 錫膏模擬快照", ext: ".png", desc: "最差板的 3D 錫膏模擬截圖" },
    ],
  },
  {
    title: "比較與改善",
    note: "全板分析，不隨元件範圍變動",
    items: [
      { kind: "dfm-csv", title: "DFM 鋼板開孔建議表", ext: ".csv", desc: "寬深比、面積比檢驗與開孔尺寸修正" },
      { kind: "dfm-md", title: "DFM 改善建議說明書", ext: ".md", desc: "開孔設計修正說明與 IPC 建議" },
      { kind: "cmp-md", title: "試產回合比較報告", ext: ".md", desc: "依「回合比較」分頁選的 A、B 與 Ppk 項目" },
      { kind: "correction-json", title: "印刷機補償參數", ext: ".json", desc: "錫膏印刷機自動閉環偏移修正參數" },
    ],
  },
];

const errText = (e: unknown) => (e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e));

type Claude = { use?: (n: string) => Promise<{ save: (o: { filename: string; data: unknown }) => Promise<void> } | null> };

/** 下載：claude.ai 頁面有下載介面時用它，否則用瀏覽器下載（與現行版相同） */
async function deliver(filename: string, data: string | Uint8Array | Blob): Promise<string> {
  const c = (globalThis as { claude?: Claude }).claude;
  const d = c && c.use ? await c.use("downloads") : null;
  if (!d) {
    if (data instanceof Blob) {
      // PDF 與圖片：直接下載（文字檔才加 BOM，見 browserDownload）
      downloadBlob(filename, data);
    } else browserDownload(filename, data);
    // C15：瀏覽器下載無法確認完成，只能說已開始，請使用者確認下載清單
    return "已開始下載 " + filename + "，請確認瀏覽器下載清單";
  }
  await d.save({ filename, data });
  return "已儲存 " + filename;
}

export function ExportPanel(props: {
  run: Run;
  scope: Scope;
  metric: string;
  ready: boolean;
  src: RunSource | null;
  place: { part: string; rev: string } | null;
  aoi: AoiRow[] | null;
  cmp: CmpPick | null;
  canShare: boolean;
  ai: import("./engine.mjs").AiEntry | null;
  trace: { part: string; lot: string };
}) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const part = props.src?.part || props.trace.part, lot = props.src?.lot || props.trace.lot;
  const { value: facts } = useCalc("mailFacts", [props.run], props.ready ? [props.scope, { part, lot }] : null);
  // 換回合、範圍或設定後，先前產生的 PDF 就不是目前的結果，重新來過
  const mailKey = `${props.run.id}|${JSON.stringify(props.scope)}|${JSON.stringify(props.run.cfg)}`;

  /** 產生檔案並確認來源紀錄狀態；不能匯出或使用者取消時寫出原因並回 null */
  async function prepare(kind: ExportKind): Promise<{ filename: string; data: string | Uint8Array | Blob; note?: string } | null> {
    const file = await exportFile(props.run, props.scope, kind, { metric: props.metric, src: props.src, place: props.place, runName: props.run.name, cmp: props.cmp, ai: props.ai });
    if (!file) {
      setMsg(kind === "cmp-md" ? "需要至少兩個有規格的回合才能匯出比較報告" : kind === "ai-md" ? "尚未執行 AI 診斷，請到「AI 診斷」分頁產生" : "資料不足，無法匯出印刷機補償參數");
      return null;
    }
    let filename = file.filename;
    // 比較報告的資料來自 A、B 兩回合，兩邊都要確認；其他檔案只看目前回合
    const who = kind === "cmp-md" ? "比較的回合" : "此回合";
    const srcs = (kind === "cmp-md" ? props.cmp?.srcs || [] : [props.src]).filter((s): s is RunSource => Boolean(s));
    const seen = new Set<string>();
    for (const src of srcs) {
      if (seen.has(src.id)) continue;
      seen.add(src.id);
      let lc: string;
      try {
        lc = await recordLifecycle((u, i) => fetch(u, i), src.id);
      } catch (e) {
        setMsg("無法確認來源紀錄目前狀態，已停止匯出：" + errText(e));
        return null;
      }
      // 非有效紀錄不納入預設匯出：須逐次確認，檔名加註紀錄狀態以免與有效紀錄混用
      if (lc !== "active") {
        const t = LIFECYCLE_TEXT[lc] || "非有效紀錄";
        if (!window.confirm(`${who}是「${t}」紀錄，不在預設匯出範圍。\n\n仍要匯出？檔名會加註「${t}」。`)) {
          setMsg(`${who}是「${t}」紀錄，已取消匯出`);
          return null;
        }
        if (!filename.includes(`-${t}`)) filename = filename.replace(/(\.[^.]+)$/, `-${t}$1`);
      }
    }
    return { filename, data: file.data, note: file.note };
  }

  async function run(it: Item) {
    if (busy) return;
    setMsg("");
    setBusy(it.kind);
    try {
      const p = await prepare(it.kind);
      if (p) setMsg((await deliver(p.filename, p.data)) + (p.note ? `（${p.note}）` : ""));
    } catch (e) {
      const code = e && typeof e === "object" && "code" in e ? (e as { code: unknown }).code : null;
      setMsg(code === "declined" ? "已取消" : "下載失敗：" + errText(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      {!props.ready ? (
        <div className="card" data-testid="exp-none">
          <h2>此回合尚未套用料號規格</h2>
          <p className="mute">沒有分析結果可匯出。到「載入」補上規格後再回來。</p>
        </div>
      ) : (
        <>
          {props.src && (
            <p className="mute small" data-testid="exp-src">
              此回合來自雲端紀錄，每次匯出前都會重新確認紀錄狀態；不是有效紀錄時要再確認一次，檔名會加註紀錄狀態。
            </p>
          )}
          {props.ai?.text && (
            <p className="mute small" data-testid="ai-stamp">
              AI 診斷產生時範圍：{props.ai.scopeLabel}；項目：{props.ai.metric}；模型：{props.ai.model}；產生時間：{new Date(props.ai.at).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false })}。匯出帶此產生時戳記，與目前範圍不同時不代表目前範圍的診斷。
            </p>
          )}
          {GROUPS.map((g) => (
            <div className="card" key={g.title}>
              <div className="card-head">
                <h2>{g.title}</h2>
                <span className="mute small">{g.note}</span>
              </div>
              <ul className="exp-list">
                {g.items.map((it) => {
                  const off = (it.kind === "cmp-md" && !props.cmp) || (it.kind === "ai-md" && !props.ai?.text);
                  return (
                    <li key={it.kind}>
                      <span className="exp-info">
                        <b>
                          {it.title} <span className="pill na">{it.ext}</span>
                        </b>
                        <span className="mute small">{off ? (it.kind === "ai-md" ? "到「AI 診斷」分頁分析後才能匯出" : "需要至少兩個有規格的回合") : it.desc}</span>
                      </span>
                      <button type="button" className="btn" disabled={off || Boolean(busy)} onClick={() => run(it)} data-testid={"exp-" + it.kind} aria-label={"匯出" + it.title + it.ext}>
                        {busy === it.kind ? "匯出中…" : "匯出"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <p className="small" role="status" aria-live="polite" data-testid="exp-msg">
            {msg}
          </p>
          {facts && <MailCard key={mailKey} facts={facts} shareUrl={shareUrl} prepare={() => { setMsg(""); return prepare("rep-pdf-lite"); }} deliver={(p) => deliver(p.filename, p.data)} />}
        </>
      )}
      <SharePanel key={props.run.id} run={props.run} scope={props.scope} metric={props.metric} aoi={props.aoi} src={props.src} ready={props.ready} canShare={props.canShare} onUrl={setShareUrl} />
    </>
  );
}

function fmtDate(t: number) {
  return t ? new Date(t).toLocaleString("zh-TW", { hour12: false }) : "—";
}

function SharePanel(props: { run: Run; scope: Scope; metric: string; aoi: AoiRow[] | null; src: RunSource | null; ready: boolean; canShare: boolean; onUrl: (u: string) => void }) {
  const [made, setMade] = useState<ShareMade | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<ShareItem[] | null>(null);
  const [mineCursor, setMineCursor] = useState<string | null>(null);
  const [mineErr, setMineErr] = useState("");
  const f = (u: string, i?: RequestInit) => fetch(u, i);
  const kb = Math.max(1, Math.round(props.run.rows.length * SHARE_KB_PER_ROW));
  // 揭露實際隨連結出去的內容（與 sharePackOf 同一份判斷），不低估外流面
  const disclosure = shareDisclosureOf(props.run, props.aoi, props.scope);

  async function make() {
    setBusy(true);
    setMsg("");
    try {
      // 與檔案匯出同一道確認：雲端紀錄每次分享前重新確認狀態，非有效紀錄逐次確認，確認不了就停止
      if (props.src) {
        let lc: string;
        try {
          lc = await recordLifecycle(f, props.src.id);
        } catch (e) {
          setMsg("無法確認來源紀錄目前狀態，已停止建立分享連結：" + errText(e));
          return;
        }
        if (lc !== "active") {
          const t = LIFECYCLE_TEXT[lc] || "非有效紀錄";
          if (!window.confirm(`此回合是「${t}」紀錄，不在預設分享範圍。\n\n連結將含：${disclosure.join("；")}。\n\n仍要建立分享連結？`)) {
            setMsg(`此回合是「${t}」紀錄，已取消建立分享連結`);
            return;
          }
        }
      }
      const pack = sharePackOf(props.run, props.aoi, { metric: props.metric, group: props.scope.group, comp: props.scope.comp, from: props.scope.from, to: props.scope.to });
      const s = await createShare(f, pack, props.run.name, location.origin);
      setMade(s);
      props.onUrl(s.url);
      setMsg(`連結已建立（${s.kb} KB），${new Date(s.expires).toLocaleDateString("zh-TW")} 前有效。`);
    } catch (e) {
      setMsg("無法建立分享連結：" + errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setBusy(true);
    try {
      await revokeShare(f, id);
      if (made && made.id === id) {
        setMade(null);
        props.onUrl("");
      }
      setMsg("此分享連結已撤銷失效。");
      if (mine) await loadMine();
    } catch (e) {
      setMsg("撤銷失敗：" + errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function loadMine(more = false) {
    setMineErr("");
    try {
      const page = await myShares(f, more ? mineCursor : null);
      setMine(more && mine ? [...mine, ...page.items] : page.items);
      setMineCursor(page.nextCursor);
    } catch (e) {
      if (!more) setMine(null);
      setMineErr("無法載入分享清單：" + errText(e));
    }
  }

  return (
    <div className="card" data-testid="share">
      <div className="card-head">
        <h2>分享連結</h2>
        <span className="mute small">連結 30 天內有效，可隨時撤銷</span>
      </div>
      {!props.canShare ? (
        <p className="mute small" data-testid="share-off">
          分享連結要在正式站登入後使用。
        </p>
      ) : (
        <>
          <p className="small" data-testid="share-desc">
            分享「{props.run.name}」（約 {kb} KB），連結將含：{disclosure.join("；")}。任何取得連結者免登入可讀（持連結即可開啟），請只傳給需要的人；30 天內有效，可隨時在「我的分享連結」撤銷。
          </p>
          <div className="charts">
            <button type="button" className="btn" onClick={make} disabled={busy || !props.ready || props.run.rows.length === 0} data-testid="share-make">
              {busy ? "處理中…" : "建立分享連結"}
            </button>
            <button type="button" className="btn" onClick={() => loadMine()} disabled={busy} data-testid="share-mine">
              我的分享連結
            </button>
          </div>
          {made && (
            <div className="charts">
              <input readOnly value={made.url} aria-label="分享連結" onFocus={(e) => e.target.select()} data-testid="share-url" />
              <button type="button" className="btn" onClick={() => { if (!navigator.clipboard) { setMsg("這個瀏覽器不能自動複製，請點連結欄全選後複製"); return; } navigator.clipboard.writeText(made.url).then(() => setMsg("已複製連結")).catch(() => setMsg("複製失敗，請點連結欄全選後複製")); }}>
                複製
              </button>
              <button type="button" className="btn" onClick={() => revoke(made.id)} disabled={busy} data-testid="share-revoke">
                撤銷此連結
              </button>
            </div>
          )}
          <p className="small" role="status" aria-live="polite" data-testid="share-msg">
            {msg}
          </p>
          {mineErr && <p className="err">{mineErr}</p>}
          {mine &&
            (mine.length === 0 ? (
              <p className="mute small">目前沒有分享紀錄。</p>
            ) : (
              <div className="scroll">
                <table aria-label="我的分享連結" data-testid="share-list">
                  <thead>
                    <tr>
                      <th>建立時間</th>
                      <th>回合</th>
                      <th className="num">大小</th>
                      <th>到期</th>
                      <th>狀態</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {mine.map((s) => {
                      const live = !s.revoked && s.exp >= Date.now();
                      return (
                        <tr key={s.id}>
                          <td>{fmtDate(s.created)}</td>
                          <td>{s.name}{s.legacy ? <span className="pill warn">舊格式連結</span> : null}</td>
                          <td className="num">{(s.bytes / 1024).toFixed(0)} KB</td>
                          <td>{fmtDate(s.exp)}</td>
                          <td>{s.revoked ? <span className="pill ng">已撤銷</span> : live ? <span className="pill ok">有效</span> : <span className="pill warn">已過期</span>}</td>
                          <td>
                            {live ? (
                              <button type="button" className="btn" onClick={() => revoke(s.id)} disabled={busy}>
                                撤銷
                              </button>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {mineCursor && (
                  <button type="button" className="btn" onClick={() => loadMine(true)} disabled={busy} data-testid="share-more">
                    載入更舊的分享（清單每頁 50 筆，更舊的仍可撤銷）
                  </button>
                )}
                {mine.some((s) => s.legacy) && <p className="mute small">「舊格式連結」是舊版建立的分享，仍有效至到期或撤銷；撤銷後即失效。</p>}
              </div>
            ))}
        </>
      )}
    </div>
  );
}

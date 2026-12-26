/* 展示層：非常態製程能力。預設不使用；選了方法才計算，只在這張卡對照，不影響其他數字與判定。
   計算是統計核心的 calcNonNormalCapability（Box-Cox、Johnson、ISO 21747 百分位數法）。 */
import type { NonNormalMode, NonNormalView } from "./engine.mjs";
import { fmt, fmtPEq } from "../app/format.mts";

const MODES: [NonNormalMode, string][] = [
  ["", "不使用（只看常態）"],
  ["auto", "自動選擇"],
  ["johnson", "Johnson 轉換"],
  ["boxcox", "Box-Cox 轉換"],
  ["iso", "百分位數法（ISO 21747）"],
];
const METHOD: Record<string, string> = { Johnson: "Johnson 轉換", "Box-Cox": "Box-Cox 轉換", "ISO-Percentile": "百分位數法（ISO 21747）" };
const level = (v: number | null) => (v == null ? "" : v < 1 ? " bad" : v < 1.33 ? " warn" : " ok");
const ppm = (v: number | null) => (v == null ? "—" : v >= 1 ? Math.round(v).toLocaleString("zh-Hant") : fmt(v, 2));

function Tile(props: { label: string; tone?: string; testid?: string; children: string }) {
  return (
    <div className={"tile" + (props.tone || "")} data-testid={props.testid}>
      <span className="tlabel">{props.label}</span>
      <span className="tval">{props.children}</span>
    </div>
  );
}

/** 兩種估算差在哪裡：先講結論，再講原因 */
function reading(r: NonNormalView): string {
  if (r.ppk == null || r.normalPpk == null) return "";
  const d = r.ppk - r.normalPpk;
  if (Math.abs(d) < 0.05) return "和常態估算幾乎相同，這批資料用常態 Ppk 即可。";
  return d < 0
    ? `比常態估算低 ${fmt(-d, 2)}：常態估算偏樂觀，資料在靠近規格界限的一側拖得比較長。`
    : `比常態估算高 ${fmt(d, 2)}：常態估算偏保守，資料在靠近規格界限的一側收得比較短。`;
}

export function NonNormalCard(props: { r: NonNormalView | null; mode: NonNormalMode; setMode: (m: NonNormalMode) => void; mixed: boolean; adP: number }) {
  const { r, mode } = props;
  const off = Number.isFinite(props.adP) && props.adP < 0.05;
  return (
    <div className="card" data-testid="nonnormal">
      <div className="card-head">
        <h2>非常態製程能力</h2>
        <span className="charts">
          <label>
            方法
            <select value={mode} onChange={(e) => props.setMode(e.target.value as NonNormalMode)} data-testid="nonnormal-mode" aria-label="非常態製程能力的計算方法">
              {MODES.map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </select>
          </label>
        </span>
      </div>
      {mode && !r ? (
        <p className="mute" role="status">計算中…</p>
      ) : !r ? (
        <p className="small" data-testid="nonnormal-off">
          {props.mixed
            ? "目前範圍混合了多個元件群組，非常態能力不適用；請先選單一元件群組。"
            : off
              ? `這個範圍的資料偏離常態（p ${fmtPEq(props.adP)}），常態 Ppk 可能失真。可以選「自動選擇」另外算一個對照值，其他數字不會改變。`
              : "資料偏離常態時，可以選一種方法另外算 Ppk 對照；其他數字不會改變。"}
        </p>
      ) : !r.valid ? (
        <p className="mute" data-testid="nonnormal-na">無法計算：{r.reason}</p>
      ) : (
        <>
          <div className="tiles">
            <Tile label="非常態 Ppk" tone={level(r.ppk)} testid="nonnormal-ppk">{r.ppk == null ? "—" : (r.capped ? "≥ " : "") + fmt(r.ppk, 2)}</Tile>
            <Tile label="常態 Ppk">{r.normalPpk == null ? "—" : fmt(r.normalPpk, 2)}</Tile>
            <Tile label="預估超規 PPM">{ppm(r.ppmExp)}</Tile>
            <Tile label="實際超規 PPM">{ppm(r.ppmObs)}</Tile>
          </div>
          <p className="small" data-testid="nonnormal-reading">{reading(r)}</p>
          <p className="mute small" data-testid="nonnormal-how">
            {METHOD[r.method] || r.method}
            {r.method === "ISO-Percentile"
              ? `：第 0.135、50、99.865 百分位數為 ${fmt(r.x00135, 1)}、${fmt(r.x50, 1)}、${fmt(r.x99865, 1)} ${r.unit}；直接看資料本身，不假設分布形狀，所以沒有預估 PPM。`
              : `${r.method === "Johnson" ? `（${r.family}）` : `（λ = ${fmt(r.lambda, 2)}）`}：轉換後常態檢定 p ${fmtPEq(r.adP)}。`}
          </p>
          {r.notes.map((t) => (
            <p key={t} className="note" data-testid="nonnormal-note">{t}</p>
          ))}
        </>
      )}
    </div>
  );
}

/* 展示層：分析計算的取得方式。所有回合總列數 2 萬筆以下在畫面重繪時直接計算（與以前相同）；
   超過時送背景執行緒，等結果期間按鈕、捲動與換頁都能用（健檢 M10）。
   兩條路徑執行同一份 engine-calc.mjs，數字相同。 */
import { Children, startTransition, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import * as E from "./engine.mjs";
import type { Run } from "./engine.mjs";

/** 可以送背景的計算：第一個參數是回合（回合比較是兩個），其餘原樣傳入 */
type Fns = Pick<typeof E, "computeView" | "mailFacts" | "computeItem" | "computeControlExt" | "computeIssueExt" | "computeCapExt" | "computeNonNormal" | "computeDetail" | "computeDeepExt" | "computeStatsList" | "computeRelations" | "computeBinRows" | "computeCompare" | "computeDfm" | "computeAoi" | "computeDoe" | "boardVsAll">;
export type CalcName = keyof Fns;
type Tail<P> = P extends [Run, Run, ...infer R] ? R : P extends [Run, ...infer R] ? R : never;
type Jobs<K extends CalcName> = { [N in K]: Tail<Parameters<Fns[N]>> | null };
type Values<K extends CalcName> = { [N in K]: ReturnType<Fns[N]> | null };
interface Entry { runs: readonly Run[]; key: string; retry: number; value: unknown; err: unknown }

function runSync(name: CalcName, runs: readonly Run[], args: readonly unknown[]): Pick<Entry, "value" | "err"> {
  try {
    return { value: (E[name] as (...a: unknown[]) => unknown)(...runs, ...args), err: null };
  } catch (e) {
    console.error("分析計算失敗", e);
    return { value: null, err: e ?? new Error("未知錯誤") };
  }
}
/** 物件的識別碼：回合改設定會換新物件，換了就要重算；整份清單（AOI 結果）也以識別碼代表，不必每次重繪都轉成文字 */
const IDS = new WeakMap<object, number>();
let lastId = 0;
function idOf(o: object) {
  let n = IDS.get(o);
  if (!n) { n = ++lastId; IDS.set(o, n); }
  return n;
}
const sameRuns = (a: readonly Run[], b: readonly Run[]) => a.length === b.length && a.every((r, i) => r === b[i]);

/**
 * 一頁要用的幾個計算。jobs 的值是參數，null 表示現在不需要；換參數、換回合或 retry 改變時重算，丟錯放在 err、不往外丟。
 * 背景計算時整組算完才一起換上，同一頁不會混用新舊數字；期間 pending 為 true，
 * holdKey 沒變就先留著上一次的結果（畫面要標示計算中），變了就是 null。
 */
export function useCalcs<K extends CalcName>(runs: readonly Run[], jobs: Jobs<K>, retry: number, holdKey: string): { values: Values<K>; err: unknown; pending: boolean } {
  const cache = useRef(new Map<CalcName, Entry>());
  const shown = useRef<{ runs: readonly Run[]; holdKey: string; values: Values<K> } | null>(null);
  const [, setDone] = useState(0);
  const big = E.isBigRuns(runs);
  const names = Object.keys(jobs) as K[];
  const values = {} as Values<K>;
  const missing: { name: K; key: string; args: readonly unknown[] }[] = [];
  let err: unknown = null;
  for (const name of names) {
    const args = jobs[name] as readonly unknown[] | null;
    values[name] = null as Values<K>[K];
    if (!args || !runs.length) continue;
    const key = E.calcKeyOf(args, idOf);
    let hit = cache.current.get(name);
    if (!hit || hit.key !== key || hit.retry !== retry || !sameRuns(hit.runs, runs)) {
      if (big) { missing.push({ name, key, args }); continue; }
      hit = { runs, key, retry, ...runSync(name, runs, args) };
      cache.current.set(name, hit);
    }
    values[name] = hit.value as Values<K>[K];
    err ||= hit.err;
  }
  const want = missing.length ? [runs.map(idOf).join(","), ...missing.map((m) => m.name + m.key)].join("\n") : "";
  useEffect(() => {
    if (!missing.length) return;
    let alive = true;
    const stored = new Set<CalcName>();
    const calls = missing.map((m) => {
      const c = E.calcInBackground(m.name, runs, m.args);
      const done = c.promise.then((r) => {
        if (!alive || r.via === "stale") return;
        // B18：逾時不自動同步（大資料同步會凍結畫面），改由使用者選「重試」或「仍要計算」；其餘 fallback 才同步。
        // 一件逾時，同一頁其餘的也不再等，否則要一件一件各等到逾時才看得到說明
        if (r.via === "timeout") {
          const err = E.slowError("背景計算");
          for (const x of missing) if (!stored.has(x.name)) { stored.add(x.name); cache.current.set(x.name, { runs, key: x.key, retry, value: null, err }); }
          for (const x of calls) x.cancel();
          return;
        }
        if (stored.has(m.name)) return;
        stored.add(m.name);
        cache.current.set(m.name, { runs, key: m.key, retry, ...(r.via === "worker" ? { value: r.out, err: null } : runSync(m.name, runs, m.args)) });
      });
      return { cancel: c.cancel, done };
    });
    // 換上結果時分段重繪：一頁有上萬個圖形節點，一次畫完會卡住輸入
    Promise.all(calls.map((c) => c.done)).then(() => { if (alive) startTransition(() => setDone((n) => n + 1)); });
    return () => {
      alive = false;
      // 由後往前取消：先移掉排隊中的，最後才是正在算的那一件，不會一件一件接著開始又取消
      for (const c of [...calls].reverse()) c.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, retry]);
  if (!missing.length) {
    shown.current = { runs, holdKey, values };
    return { values, err, pending: false };
  }
  const s = shown.current;
  const held = s && s.holdKey === holdKey && sameRuns(s.runs, runs) ? s.values : null;
  return { values: held ?? (Object.fromEntries(names.map((n) => [n, null])) as Values<K>), err: null, pending: true };
}

/** 單一計算；丟錯時往外丟，由所在頁面的錯誤保護顯示原因 */
export function useCalc<N extends CalcName>(name: N, runs: readonly Run[], args: Jobs<N>[N], holdKey = ""): { value: Values<N>[N]; pending: boolean } {
  const c = useCalcs<N>(runs, { [name]: args } as Jobs<N>, 0, holdKey);
  if (c.err) throw c.err;
  return { value: c.values[name], pending: c.pending };
}

/** 還沒有結果可看時的說明 */
export function CalcCard(props: { rows: number; what?: string }) {
  return (
    <div className="card" role="status" aria-live="polite">
      <p>{props.what || "計算中"}（{props.rows.toLocaleString("zh-Hant")} 筆，背景計算），其他操作可以繼續…</p>
    </div>
  );
}

/** 先留著上一次結果時的說明：浮在畫面下緣，不推動版面 */
export function CalcNote() {
  return <p className="calc-note no-print" role="status" aria-live="polite">計算中，畫面上還是上一次的結果…</p>;
}

/** 大量資料時一張一張畫：圖形節點很多的頁面，整頁一次畫完會有一段時間沒反應 */
export function Stagger(props: { on: boolean; children: ReactNode }) {
  const all = Children.toArray(props.children);
  const [n, setN] = useState(props.on ? 1 : Infinity);
  const more = n < all.length;
  useEffect(() => {
    if (!more) return;
    const t = setTimeout(() => startTransition(() => setN((k) => k + 1)), 0);
    return () => clearTimeout(t);
  }, [more, n]);
  return (
    <>
      {all.slice(0, n)}
      {more && <p className="mute small" role="status">畫圖中，還有 {all.length - n} 區…</p>}
    </>
  );
}

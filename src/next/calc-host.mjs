/* 背景執行緒的訊息處理（與執行環境無關）：calc-worker.mjs 與測試共用同一份。
   訊息：
     rows  { gen, part }                     量測列分批送來，之後都留在背景
     drop  { gen }                           不再使用的量測列
     call  { seq, fn, base, runs, args }     計算；runs 是 { gen, meta }（量測列以世代編號代表）
     read  { seq, gen, bytes, opt, size }    讀量測檔；讀出的量測列留在背景（世代 gen），同時分批送回
   回覆：stage（問題偵測 11 階段進度）、part（讀檔的一批量測列）、result、err。 */
import { S } from "../core/core.mjs";
import * as CALC from "./engine-calc.mjs";
import { readRows } from "./engine-read.mjs";

export function createCalcHost(post) {
  const data = new Map(); // gen → { rows, slices }；slices 是板序範圍切出的列，跟著量測列共用，統計核心的快取才認得
  const run = ({ gen, meta }) => {
    const d = data.get(gen);
    if (!d) throw new Error("背景沒有這份量測列");
    return { ...meta, rows: d.rows, _slices: d.slices };
  };
  return (d) => {
    if (d.op === "rows") {
      const cur = data.get(d.gen);
      if (!cur) data.set(d.gen, { rows: d.part, slices: new Map() });
      else for (const r of d.part) cur.rows.push(r);
      return;
    }
    if (d.op === "drop") { data.delete(d.gen); return; }
    if (d.op === "read") {
      readRows(d.bytes, d.opt).then(({ rows, ...out }) => {
        // 背景留複製過的列：剛從文字切出來的列，計算要多花三到五成時間；內容相同
        const kept = [];
        for (let i = 0; i < rows.length; i += d.size) {
          const part = structuredClone(rows.slice(i, i + d.size));
          post({ op: "part", seq: d.seq, part });
          for (const r of part) kept.push(r);
        }
        data.set(d.gen, { rows: kept, slices: new Map() });
        post({ op: "result", seq: d.seq, out: { ...out, boardInferred: S.boardInferred } });
      }).catch((e) => post({ op: "err", seq: d.seq, err: String((e && e.message) || e), code: e && e.code, asked: true }));
      return;
    }
    if (d.op !== "call") return;
    try {
      Object.assign(S, d.base);
      const runs = d.runs.map(run), detect = d.fn === "detectForTransfer";
      const out = CALC[d.fn](...runs, ...d.args, ...(detect ? [(i, n, t) => post({ op: "stage", seq: d.seq, i, n, t })] : []));
      post({ op: "result", seq: d.seq, out }, detect ? [out.hpct.buffer] : []);
    } catch (e) {
      post({ op: "err", seq: d.seq, err: String((e && e.message) || e) });
    }
  };
}

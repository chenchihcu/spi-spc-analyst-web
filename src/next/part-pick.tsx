/* 展示層：料號與版次從資料庫已登錄的清單挑（量測紀錄與座標檔的上傳、登錄表單共用）。
   料號、版次以文字比對：大小寫或空白不同就是另一組座標範圍，量測會找不到座標檔。輸入與既有值只差大小寫或空白時提示改用既有值。 */
import { useEffect, useMemo, useState } from "react";
import { partCatalog } from "./engine.mjs";
import type { PartEntry } from "./engine.mjs";
import { createPartCatalogCache } from "./part-catalog-cache.mjs";

const catalogCache = createPartCatalogCache(partCatalog);

/** 已登錄的料號、版次、面別；同一頁面只查一次（失敗不快取、下次重查），
    存入新紀錄後呼叫 refreshPartCatalog()，已掛載的元件也會重查 */
export function usePartCatalog(): PartEntry[] {
  const [list, setList] = useState<PartEntry[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => catalogCache.subscribe(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    let live = true;
    catalogCache.get().then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, [tick]);
  return list;
}
export function refreshPartCatalog() {
  catalogCache.refresh();
}

const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/** 輸入值與既有值只差大小寫或空白時，回傳既有值；完全相同或沒有相近值時回傳空字串 */
export function nearMatch(value: string, options: string[]): string {
  const v = value.trim();
  if (!v || options.includes(v)) return "";
  const n = norm(v);
  return options.find((o) => norm(o) === n) || "";
}

/** 料號與版次的選單（datalist）與「改用既有值」提示 */
export function PartPick(props: { idPrefix: string; part: string; rev: string; setPart: (v: string) => void; setRev: (v: string) => void; catalog: PartEntry[] }) {
  const { catalog, part, rev } = props;
  const parts = useMemo(() => [...new Set(catalog.map((c) => c.part))], [catalog]);
  const revs = useMemo(() => [...new Set(catalog.filter((c) => c.part === part.trim()).map((c) => c.rev).filter(Boolean))], [catalog, part]);
  const nearPart = nearMatch(part, parts);
  const nearRev = nearPart ? "" : nearMatch(rev, revs);
  return (
    <>
      <datalist id={props.idPrefix + "-parts"}>
        {parts.map((p) => <option key={p} value={p} />)}
      </datalist>
      <datalist id={props.idPrefix + "-revs"}>
        {revs.map((r) => <option key={r} value={r} />)}
      </datalist>
      {nearPart && (
        <p className="warnbox small" data-testid="near-part">
          資料庫已有料號「{nearPart}」，只差大小寫或空白；不同寫法會被當成另一個料號。{" "}
          <button type="button" className="btn" onClick={() => props.setPart(nearPart)}>改用 {nearPart}</button>
        </p>
      )}
      {nearRev && (
        <p className="warnbox small" data-testid="near-rev">
          料號 {part.trim()} 已有版次「{nearRev}」，只差大小寫或空白。{" "}
          <button type="button" className="btn" onClick={() => props.setRev(nearRev)}>改用 {nearRev}</button>
        </p>
      )}
    </>
  );
}

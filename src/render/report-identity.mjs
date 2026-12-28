/* render/report-identity.mjs：PDF 封面與檔名共用的料號／批號識別解析。
   以前封面缺值顯示「—」、檔名卻 fallback 到 S.part／S.lot／SAMPLE／LOT，兩邊對不上；
   現在同一條 fallback 鏈解析一次，缺值一律 null，封面顯示「—」、檔名以 NA 表示缺值。 */
const clean = (v) => {
  const s = v == null ? "" : String(v).trim();
  return s || null;
};

/**
 * src：來源紀錄（part／lot）；fallback：共用狀態 S（part／lot／source）。
 * 回傳 { part, lot }，缺值為 null（空白字串也算缺值）。
 */
function resolveReportIdentity(src, fallback) {
  const f = fallback || {};
  return {
    part: clean(src && src.part) || clean(f.part),
    lot: clean(src && src.lot) || clean(f.lot) || clean(f.source),
  };
}

/**
 * 封面「資料指紋」欄：超過 24 碼只顯示前 24 碼並在欄名標明；剛好或少於 24 碼顯示全文；
 * 缺值（空、空白、「—」）顯示「—」，不加省略號。
 */
function shaCover(sha) {
  const s = clean(sha);
  if (!s || s === "—") return { label: "資料指紋", text: "—" };
  if (s.length > 24) return { label: "資料指紋（前 24 碼）", text: s.slice(0, 24) + "…" };
  return { label: "資料指紋", text: s };
}

export { resolveReportIdentity, shaCover };

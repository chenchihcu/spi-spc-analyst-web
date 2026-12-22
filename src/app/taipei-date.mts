/* 台北（UTC+8）日期：全站日期一律 UTC+8，量測日期預設值也用台北當天，
   不可用 toISOString() 的 UTC 日期（台北凌晨 0–8 時會預設成昨日）。 */
import { formatUtc8Date } from "../core/analyze.mjs";

export function taipeiToday(now: Date = new Date()): string {
  return formatUtc8Date(now, "YYYY-MM-DD");
}

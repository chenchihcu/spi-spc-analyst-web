/* 展示層：hash 路由（F02）。目前頁面、項目與分析範圍寫進網址 hash，
   瀏覽器返回/前進可還原頁面；重新整理後資料需重載，但開始分析時回到原頁與原範圍。
   只存檢視狀態，不存量測資料；非法值整組拒絕（fail-closed），不部分套用。 */

export type Layer = "load" | "l1" | "l2" | "l3" | "l4" | "sim3d" | "report";

export interface RouteState {
  layer: Layer;
  metric: string;
  group: string;
  comp: string | null;
  from: number;
  to: number;
}

const LAYERS: readonly Layer[] = ["load", "l1", "l2", "l3", "l4", "sim3d", "report"];
const METRICS: readonly string[] = ["volume", "height", "hpct", "area", "offx", "offy"];
export const ROUTE_DEFAULT: RouteState = { layer: "load", metric: "volume", group: "ALL", comp: null, from: 1, to: 0 };

/** 解析 location.hash（"#/l2?m=height&g=U2%20BGA&from=2&to=5"）；不合法回 null */
export function parseRoute(hash: string): RouteState | null {
  if (!hash || hash === "#") return null;
  const m = /^#\/([a-z0-9]+)(?:\?(.*))?$/.exec(hash);
  if (!m || !(LAYERS as readonly string[]).includes(m[1])) return null;
  const q = new URLSearchParams(m[2] || "");
  const metric = q.get("m") || "volume";
  if (!METRICS.includes(metric)) return null;
  const group = q.get("g") || "ALL";
  const comp = q.get("c");
  if (group.length > 200 || (comp != null && comp.length > 500)) return null;
  const fromS = q.get("from"), toS = q.get("to");
  const from = fromS == null ? 1 : Number(fromS);
  const to = toS == null ? 0 : Number(toS);
  if (!Number.isInteger(from) || from < 1 || !Number.isInteger(to) || to < 0) return null;
  if (to > 0 && to < from) return null;
  return { layer: m[1] as Layer, metric, group, comp: comp || null, from, to };
}

/** 檢視狀態 → hash；預設值省略，網址保持短 */
export function formatRoute(s: RouteState): string {
  const q = new URLSearchParams();
  if (s.metric && s.metric !== "volume") q.set("m", s.metric);
  if (s.group && s.group !== "ALL") q.set("g", s.group);
  if (s.comp) q.set("c", s.comp);
  if (s.from > 1) q.set("from", String(s.from));
  if (s.to > 0) q.set("to", String(s.to));
  const qs = q.toString();
  return "#/" + s.layer + (qs ? "?" + qs : "");
}

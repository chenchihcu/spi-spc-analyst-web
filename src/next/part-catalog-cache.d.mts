import type { PartEntry } from "./engine.mjs";

/** 料號清單快取：成功才快取、失敗下次重查；refresh 通知訂閱者重查 */
export function createPartCatalogCache(fetchFn: () => Promise<PartEntry[]>): {
  get(): Promise<PartEntry[]>;
  refresh(): void;
  subscribe(l: () => void): () => void;
};

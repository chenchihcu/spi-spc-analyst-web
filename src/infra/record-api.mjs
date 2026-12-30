/* infra/record-api.mjs — 前端與雲端紀錄伺服器之間唯一的傳輸層：JSON 請求與錯誤格式、gzip 壓縮／解壓縮、SHA-256 指紋、上傳與取回原始檔。
   記錄庫（ui/records-db.mjs）與分析頁的雲端接口（next/cloud.mts）都用這一份。不讀寫畫面，也不記住登入狀態。 */

/** 單一紀錄的原始檔上限（解壓後）；伺服器端另有同樣的檢查 */
export const MAX_RAW = 100 * 1048576;
/** 上傳上限（壓縮後），與伺服器 MAX_GZ 相同 */
export const UPLOAD_MAX_GZ = 4 * 1048576;

/** 登入失效事件（F03）：401 時發到 window，畫面據此顯示「重新登入」出路，不讓使用者卡在錯誤文字 */
export const AUTH_EXPIRED_EVENT = "spi:auth-expired";

/** 重新登入網址：登入後回到原頁（path+search+hash）；只准站內路徑，站外或 /__ 內部路徑退回首頁 */
export function loginUrlFor(pathname, search, hash) {
  const next = String(pathname || "/") + String(search || "") + String(hash || "");
  const safe = /^\/(?!\/)[^\s\\]*$/.test(next) && !next.startsWith("/__") ? next : "/";
  return "/__login?next=" + encodeURIComponent(safe);
}

function notifyAuthExpired() {
  try {
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof Event === "function") window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  } catch { /* 通知失敗不掩蓋原本的 401 錯誤 */ }
}

/* 失敗的回應 → 錯誤：訊息用伺服器的說明，其餘欄位照帶（重複的紀錄、對不上的位號等，畫面要用） */
function apiError(res, j) {
  if (res.status === 401) notifyAuthExpired();
  const e = new Error(res.status === 401 ? "尚未登入" : j.error ? String(j.error) : "HTTP " + res.status);
  e.status = res.status;
  if (j.code) e.code = String(j.code);
  if (j.existing) e.existing = j.existing;
  if (Array.isArray(j.missing)) e.missing = j.missing.map(String);
  if (Array.isArray(j.wrongSide)) e.wrongSide = j.wrongSide.map(String);
  if (j.detail !== undefined) e.detail = j.detail;
  return e;
}
const bodyOf = (res) => res.json().catch(() => ({})); // 伺服器或中間的閘道回了不是 JSON 的內容：用狀態碼說明

/** 直接讀回應的請求（AI 服務）：回應原樣交回，登入過期（401）時同樣通知畫面顯示「重新登入」 */
export async function authFetch(url, init) {
  const res = await fetch(url, init);
  if (res.status === 401) notifyAuthExpired();
  return res;
}

/** 送出請求並取回 JSON；失敗時拋出帶有 status／code 等欄位的錯誤 */
export async function apiJson(fetchFn, url, init) {
  const res = await fetchFn(url, { cache: "no-store", ...init });
  const j = (await bodyOf(res)) || {};
  if (!res.ok) throw apiError(res, j);
  return j;
}
/** PATCH／POST 的 JSON 內容 */
export const jsonBody = (method, data) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

/** 送出請求並取回位元組（伺服器回 gzip 內容）；失敗時同 apiJson */
export async function apiGunzip(fetchFn, url, limits) {
  const res = await fetchFn(url, { cache: "no-store" });
  if (!res.ok) throw apiError(res, (await bodyOf(res)) || {});
  return gunzipBytes(await res.arrayBuffer(), limits);
}

const owned = (u8) => (u8.buffer instanceof ArrayBuffer ? u8 : new Uint8Array(u8)); // SharedArrayBuffer 不能直接當請求內容

export async function gzipBytes(u8) {
  if (typeof CompressionStream === "undefined") throw new Error("此瀏覽器不支援壓縮，請更新瀏覽器");
  return new Uint8Array(await new Response(new Response(owned(u8)).body.pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
}

/** 解壓縮；expected＝紀錄上的原始大小，超過就停止（避免異常檔案耗盡記憶體） */
export async function gunzipBytes(buf, { expected = 0, max = MAX_RAW } = {}) {
  if (typeof DecompressionStream === "undefined") throw new Error("此瀏覽器不支援解壓縮，請更新瀏覽器");
  const known = expected > 0 && expected <= max, limit = known ? expected : max;
  const rd = new Response(buf).body.pipeThrough(new DecompressionStream("gzip")).getReader();
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.length;
    if (n > limit) {
      await rd.cancel().catch(() => {}); // 已決定停止，取消失敗不影響結果
      throw new Error(known ? "原始檔解壓後大小與紀錄不符，已停止開啟" : "檔案解壓後超過上限，可能已損毀");
    }
    parts.push(value);
  }
  const all = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  return all;
}

const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, "0")).join("");
export async function sha256Hex(u8) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  return subtle ? hex(new Uint8Array(await subtle.digest("SHA-256", owned(u8)))) : sha256js(u8);
}
/* 瀏覽器不支援內建 SHA-256 時（例如非安全連線）使用的 JS 版本，結果相同 */
function sha256js(d){const K=[],H=[];let n=2,c=0;const fr=x=>(x-Math.floor(x))*4294967296|0;
  while(c<64){let p=true;for(let i=2;i*i<=n;i++)if(n%i===0){p=false;break}if(p){if(c<8)H[c]=fr(Math.pow(n,1/2));K[c]=fr(Math.pow(n,1/3));c++}n++}
  const l=d.length,bl=((l+9+63)>>6)<<6,b=new Uint8Array(bl);b.set(d);b[l]=0x80;const dv=new DataView(b.buffer);dv.setUint32(bl-4,(l*8)>>>0);dv.setUint32(bl-8,Math.floor(l/536870912));const w=new Int32Array(64);
  for(let o=0;o<bl;o+=64){for(let i=0;i<16;i++)w[i]=dv.getInt32(o+i*4);
    for(let i=16;i<64;i++){const a=w[i-15],e=w[i-2],s0=(a>>>7|a<<25)^(a>>>18|a<<14)^(a>>>3),s1=(e>>>17|e<<15)^(e>>>19|e<<13)^(e>>>10);w[i]=w[i-16]+s0+w[i-7]+s1|0}
    let[A,B,C,D,E,F,G,J]=H;
    for(let i=0;i<64;i++){const S1=(E>>>6|E<<26)^(E>>>11|E<<21)^(E>>>25|E<<7),t1=J+S1+(E&F^~E&G)+K[i]+w[i]|0,S0=(A>>>2|A<<30)^(A>>>13|A<<19)^(A>>>22|A<<10),t2=S0+(A&B^A&C^B&C)|0;J=G;G=F;F=E;E=D+t1|0;D=C;C=B;B=A;A=t1+t2|0}
    H[0]=H[0]+A|0;H[1]=H[1]+B|0;H[2]=H[2]+C|0;H[3]=H[3]+D|0;H[4]=H[4]+E|0;H[5]=H[5]+F|0;H[6]=H[6]+G|0;H[7]=H[7]+J|0}
  return H.map(x=>(x>>>0).toString(16).padStart(8,"0")).join("")}

/** 存入一筆紀錄（量測、座標檔、板面圖檔、料號規格）：附原始大小與指紋，伺服器收到後重新核對；回傳伺服器的紀錄 */
export async function postRecord(fetchFn, meta, u8) {
  if (!u8.length) throw new Error("檔案是空的");
  const sha = await sha256Hex(u8), gz = await gzipBytes(u8);
  if (gz.length > UPLOAD_MAX_GZ) throw new Error(`壓縮後仍有 ${(gz.length / 1048576).toFixed(1)} MB，超過上限 4 MB`);
  const j = await apiJson(fetchFn, "/api/records", {
    method: "POST",
    headers: { "Content-Type": "application/gzip", "X-Rec-Meta": encodeURIComponent(JSON.stringify(meta)), "X-Raw-Bytes": String(u8.length), "X-Raw-SHA256": sha },
    body: gz,
  });
  return j.record || {};
}

/** 取回原始檔並重算指紋：{ bytes, sha, ok }（ok＝與上傳時記錄的指紋相同） */
export async function fetchRecordFile(fetchFn, rec) {
  const bytes = await apiGunzip(fetchFn, "/api/records?id=" + encodeURIComponent(rec.id), { expected: Number(rec.bytes) || 0 });
  const sha = await sha256Hex(bytes);
  return { bytes, sha, ok: sha === rec.sha256 };
}

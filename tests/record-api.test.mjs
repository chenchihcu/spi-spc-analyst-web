// 雲端紀錄唯一的傳輸層（infra/record-api.mjs）：記錄庫與分析頁共用，錯誤格式、壓縮上限與指紋都在這裡核對
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { apiGunzip, apiJson, fetchRecordFile, gunzipBytes, gzipBytes, postRecord, sha256Hex } from "../src/infra/record-api.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");
const reply = (body, status = 200) => async () => new Response(typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body), { status });

test("錯誤：帶伺服器說明與欄位；401 一律寫尚未登入；不是 JSON 時寫狀態碼", async () => {
  await assert.rejects(apiJson(reply({ error: "已經存過", existing: "id1", code: "dup", missing: [1], wrongSide: ["U2"] }, 409), "/x"), (e) => {
    assert.deepEqual([e.message, e.status, e.existing, e.code, e.missing, e.wrongSide], ["已經存過", 409, "id1", "dup", ["1"], ["U2"]]);
    return true;
  });
  await assert.rejects(apiJson(reply({ error: "請先登入" }, 401), "/x"), /^Error: 尚未登入$/);
  await assert.rejects(apiJson(reply("<html>", 502), "/x"), /^Error: HTTP 502$/);
  await assert.rejects(apiGunzip(reply({ error: "找不到" }, 404), "/x"), /找不到/);
});

test("讀取一律不用瀏覽器快取，呼叫端給的設定照帶", async () => {
  let got;
  await apiJson(async (u, i) => ((got = i), new Response("{}")), "/x", { method: "DELETE" });
  assert.deepEqual([got.cache, got.method], ["no-store", "DELETE"]);
});

test("壓縮與解壓縮：內容不變；超過紀錄大小或上限就停止", async () => {
  const raw = new Uint8Array(randomBytes(300000));
  assert.deepEqual(new Uint8Array(gunzipSync(await gzipBytes(raw))), raw);
  const gz = new Uint8Array(gzipSync(raw)).buffer;
  assert.deepEqual(await gunzipBytes(gz, { expected: raw.length }), raw);
  await assert.rejects(gunzipBytes(gz, { expected: raw.length - 1 }), /大小與紀錄不符/);
  await assert.rejects(gunzipBytes(gz, { max: 1000 }), /超過上限/);
});

test("指紋：內建與備用算法都和 Node 相同", async () => {
  const cases = [0, 1, 55, 56, 63, 64, 65, 1000].map((n) => new Uint8Array(randomBytes(n)));
  for (const c of cases) assert.equal(await sha256Hex(c), sha(c));
  const own = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
  try {
    for (const c of cases) assert.equal(await sha256Hex(c), sha(c), `備用算法 ${c.length} 位元組`);
  } finally {
    Object.defineProperty(globalThis, "crypto", own);
  }
});

test("上傳：標頭附原始大小與指紋，本文是 gzip；空檔與壓縮後超過 4 MB 不送出", async () => {
  let sent = 0, got;
  const f = async (u, i) => (sent++, (got = i), new Response(JSON.stringify({ record: { id: "r1" } })));
  const raw = new TextEncoder().encode("a,b\n1,2\n");
  assert.deepEqual(await postRecord(f, { kind: "place", name: "座標" }, raw), { id: "r1" });
  assert.deepEqual([got.headers["X-Raw-Bytes"], got.headers["X-Raw-SHA256"], JSON.parse(decodeURIComponent(got.headers["X-Rec-Meta"])).name], [String(raw.length), sha(raw), "座標"]);
  assert.deepEqual(new Uint8Array(gunzipSync(got.body)), raw);
  await assert.rejects(postRecord(f, {}, new Uint8Array()), /空的/);
  await assert.rejects(postRecord(f, {}, new Uint8Array(randomBytes(4.5 * 1048576))), /超過上限 4 MB/);
  assert.equal(sent, 1);
});

test("取回：重算指紋，內容不同時 ok 為 false", async () => {
  const raw = new TextEncoder().encode("x"), rec = { id: "a", bytes: 1, sha256: sha(raw) };
  const f = reply(new Uint8Array(gzipSync(raw)));
  assert.equal((await fetchRecordFile(f, rec)).ok, true);
  assert.equal((await fetchRecordFile(f, { ...rec, sha256: "0" })).ok, false);
});

test("只有這一份傳輸層：其他檔案不自己解壓、算指紋或直接呼叫 /api/records、/api/share", () => {
  const files = ["src/ui", "src/next", "src/app", "src/render", "src/domain", "src/core"].flatMap((d) => readdirSync(new URL("../" + d, import.meta.url)).filter((n) => /\.(mjs|mts|tsx)$/.test(n) && !n.endsWith(".d.mts")).map((n) => `${d}/${n}`));
  for (const p of files) {
    const s = readFileSync(new URL("../" + p, import.meta.url), "utf8");
    assert.doesNotMatch(s, /(?<!j)fetch(Fn)?\(\s*["`]\/api\/(records|share)/, p);
    assert.doesNotMatch(s, /new CompressionStream|new DecompressionStream\("gzip"\)|subtle\.digest/, p);
  }
});

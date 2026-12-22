// 健檢 M12：統計核心（src/core）與 domain 不做網路讀取、不讀畫面；規則下載在基礎設施層 src/infra，
// 版本與建置時間由畫面層傳入。
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { loadSpiKbRules } from "../src/infra/kb-rules.mjs";
import * as SB from "../src/core/stats-base.mjs";

test("src/core 與 src/domain 不呼叫 fetch、不讀 document", () => {
  for (const d of ["src/core", "src/domain"]) {
    for (const f of readdirSync(new URL(`../${d}/`, import.meta.url)).filter((x) => x.endsWith(".mjs"))) {
      const src = readFileSync(new URL(`../${d}/${f}`, import.meta.url), "utf8");
      assert.doesNotMatch(src, /\bfetch\s*\(/, `${d}/${f} 不做網路讀取`);
      assert.doesNotMatch(src, /document\.(querySelector|getElementById)/, `${d}/${f} 不讀畫面`);
    }
  }
});

test("基礎設施層載入規則：成功套用；失敗保留內建規則並記錄原因", async () => {
  const payload = JSON.parse(readFileSync(new URL("../vendor/spi-process-kb-rules.json", import.meta.url), "utf8"));
  const builtIn = SB.SPI_PROCESS_KB_RULES.length;
  const bad = await loadSpiKbRules({ inline: null, fetchFn: async () => ({ ok: false, status: 404 }) });
  assert.equal(bad, false);
  assert.match(SB.SPI_KB_RULES_LOAD_ERROR, /HTTP 404/);
  assert.equal(SB.SPI_PROCESS_KB_RULES.length, builtIn, "下載失敗沿用內建規則");
  let loaded = 0;
  const ok = await loadSpiKbRules({ inline: null, fetchFn: async (url) => { assert.equal(url, "vendor/spi-process-kb-rules.json"); return { ok: true, json: async () => payload }; }, onLoaded: () => loaded++ });
  assert.equal(ok, true);
  assert.equal(SB.SPI_KB_RULES_LOAD_ERROR, null);
  assert.equal(loaded, 1);
  assert.deepEqual(SB.SPI_PROCESS_KB_RULES.map((r) => r.id), payload.rules.map((r) => r.id));
});

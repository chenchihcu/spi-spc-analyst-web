// 清單外高嚴重度第二批（前端正確性包）迴歸守衛：#9–#13 的關鍵行為不可退回。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("#9 SpecModal refresh 有序號＋料號 guard，dirty 不覆寫", () => {
  const s = read("src/next/records-manage.tsx");
  assert.match(s, /refreshSeq/);
  assert.match(s, /partRef\.current\.trim\(\) !== p\.trim\(\)/);
  assert.match(s, /!keepDraft && !dirtyRef\.current/);
});

test("#10 舊版開啟紀錄套用 specProof 快照並驗證指紋", () => {
  const s = read("src/ui/data-import.mjs");
  assert.match(s, /async function savedSpecFor\(rec\)/);
  assert.match(s, /partSpecCanon\(proof\.snapshot/);
  assert.match(s, /sha256Hex\(bytes\)\)!==String\(proof\.sha256/);
  assert.match(read("src/ui/records-db.mjs"), /specProof:meta\.specProof/);
  assert.match(read("src/ui/boot.mjs"), /await savedSpecFor\(IMP\.rec\)/);
});

test("#11 BYOK 清除失敗不宣稱已清除，損壞 JSON 直接刪", () => {
  const s = read("src/ui/ai.mjs");
  assert.match(s, /localStorage\.removeItem\(AI_CFG_KEY\)/);
  assert.match(s, /清除失敗，請清除瀏覽器網站資料/);
  assert.match(s, /回讀驗證/);
});

test("#12 AI 配額儲存檢查 r.ok，失敗明示不假成功", () => {
  assert.match(read("src/ui/ai.mjs"), /if\(!r\.ok\|\|j\.error\)return\{error:/);
  assert.match(read("src/next/settings.tsx"), /配額上限儲存失敗/);
  assert.match(read("src/ui/boot.mjs"), /配額上限儲存失敗/);
});

test("#13 規格驗證失敗不顯示一鍵改用目前預設", () => {
  const s = read("src/next/App.tsx");
  assert.match(s, /!onToday && !props\.saved\.pick/);
  assert.match(s, /無法驗證，未套用任何規格/);
});

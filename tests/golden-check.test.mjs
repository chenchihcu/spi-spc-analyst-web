// 固定驗證資料核對工具本身的測試：只用自編資料，不需要私人 repo。真正的核對是 CI 的「Verify against golden data」。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { comparer, loadGolden, report } from "../tools/golden-check.mjs";

const root = path.resolve(import.meta.dirname, "..");
const sha = (s) => createHash("sha256").update(s).digest("hex");

test("比對：浮點誤差容許、可見差異與缺值都算不符", () => {
  const c = comparer();
  c.eq("a", "x", 1.5 + 1e-12, 1.5);
  c.eq("a", "x", 1.5001, 1.5);
  c.eq("a", "x", NaN, 1.5);
  c.eq("a", "x", undefined, 3);
  c.eq("a", "x", 4, 3);
  c.list("b", "y", [1, 2], [1, 2, 3]);
  assert.deepEqual([c.items.get("a").checked, c.items.get("a").fails.length], [5, 4]);
  assert.equal(c.items.get("b").fails.length, 2, "筆數不同與缺少的那一筆");
});

test("報告：公開模式只列項目，不含位置、程式值與核對值；沒比對到就是未驗證", () => {
  const c = comparer();
  c.eq("能力指標", "SECRET-REF cpk", 12.345, 67.891);
  const pub = report(c.items, true), loc = report(c.items, false);
  assert.equal(pub.ok, false);
  assert.match(pub.text, /能力指標：1／1 處不符/);
  assert.doesNotMatch(pub.text, /SECRET-REF|12\.345|67\.891|55\.5/);
  assert.match(loc.text, /SECRET-REF cpk：程式 12\.345，核對值 67\.891，差 -55\.5/);
  assert.equal(report(new Map(), true).ok, false);
});

test("已知不符：仍不符時列出但不擋；修好或沒核對到就失敗，逼著從鎖檔移除；其他項目照樣擋", () => {
  const c = comparer();
  c.eq("常態判定", "x", false, true);
  c.eq("平均", "x", 1, 1);
  const r = report(c.items, true, ["常態判定"]);
  assert.equal(r.ok, true);
  assert.match(r.text, /相符：1 個項目、1 個數值[\s\S]*已知不符[^\n]*常態判定/);
  assert.equal(report(c.items, true).ok, false, "沒列入已知就擋");
  c.eq("平均", "x", 2, 1);
  assert.equal(report(c.items, true, ["常態判定"]).ok, false);
  const fixed = comparer();
  fixed.eq("常態判定", "x", true, true);
  assert.match(report(fixed.items, true, ["常態判定"]).text, /knownMismatch 移除：常態判定/);
  assert.equal(report(fixed.items, true, ["常態判定"]).ok, false);
  assert.equal(report(fixed.items, true, ["不存在"]).ok, false);
});

test("資料：缺檔或任何一個檔案被改動都拒絕，訊息不含檔名", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "golden-"));
  try {
    const manifest = JSON.stringify({ files: { measure: { name: "SECRET-m.csv", sha256: sha("m") }, place: { name: "SECRET-p.csv", sha256: sha("p") } } });
    const lock = { files: { manifest: { name: "manifest.json", sha256: sha(manifest) }, baseline: { name: "baseline.json", sha256: sha("{}") } } };
    const put = (n, s) => fs.writeFileSync(path.join(dir, n), s);
    put("manifest.json", manifest); put("baseline.json", "{}"); put("SECRET-m.csv", "m");
    const msg = (re) => (e) => re.test(e.message) && !/SECRET/.test(e.message);
    assert.throws(() => loadGolden(dir, lock), msg(/未驗證：找不到固定驗證資料「place」/));
    put("SECRET-p.csv", "p");
    assert.equal(loadGolden(dir, lock).measure.toString(), "m");
    const with3d = { files: { ...lock.files, sim3d: { name: "sim3d.json", sha256: sha("[]") } } };
    assert.throws(() => loadGolden(dir, with3d), msg(/未驗證：找不到固定驗證資料「sim3d」/));
    put("sim3d.json", "[]"); assert.equal(loadGolden(dir, with3d).sim3d.toString(), "[]");
    put("SECRET-m.csv", "m2");
    assert.throws(() => loadGolden(dir, lock), msg(/未驗證：固定驗證資料「measure」的雜湊/));
    put("SECRET-m.csv", "m"); put("baseline.json", "{ }");
    assert.throws(() => loadGolden(dir, lock), msg(/未驗證：固定驗證資料「baseline」的雜湊/));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("指令：找不到資料時以非零碼結束並寫明未驗證", () => {
  const r = spawnSync(process.execPath, ["tools/golden-check.mjs", "--dir", path.join(os.tmpdir(), "no-such-golden-dir")], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /未驗證/);
});

test("CI：缺金鑰就失敗、公開模式核對一次、不留憑證；資料夾不會被提交", () => {
  const y = fs.readFileSync(path.join(root, ".github/workflows/test.yml"), "utf8");
  const steps = y.split(/^ {6}- name: /m).slice(1), find = (n) => steps.filter((s) => s.startsWith(n));
  const [key] = find("Require read key"), [co] = find("Checkout golden data"), [run] = find("Verify against golden data");
  assert.match(key, /exit 1/);
  assert.match(co, /token: \$\{\{ secrets\.GOLDEN_DATA_TOKEN \}\}[\s\S]*persist-credentials: false/);
  assert.match(run, /run: npm run golden:check -- --dir \.golden-data --public/);
  for (const s of [key, co, run]) assert.doesNotMatch(s, /continue-on-error|\n\s+if:/, "不得略過");
  for (const s of steps.filter((x) => /upload-artifact/.test(x))) assert.doesNotMatch(s, /golden/);
  assert.match(fs.readFileSync(path.join(root, ".gitignore"), "utf8"), /^\.golden-data\/$/m);
});

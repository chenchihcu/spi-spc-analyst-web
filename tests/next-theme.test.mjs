// 新版面配色：文字色對底色與面板色的對比須達 WCAG AA（4.5）；判定色不可與強調色相同。
// 2026-12-22 使用者：「移除深色的介面設定項目, 限定僅有一種」→ 只有明亮配色，不跟隨系統深色模式。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync(new URL("../src/next/index.html", import.meta.url), "utf8");
const root = css.match(/:root\{color-scheme:light;([^}]*)\}/)[1];
const vars = {};
for (const m of root.matchAll(/--([a-z]+):(#[0-9a-f]{6})/gi)) vars[m[1]] = [m[2]];
const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("新版面配色：文字對比達 4.5", () => {
  for (const name of ["bg", "panel", "ink", "mute", "acc", "acct", "bad", "warn", "ok"]) assert.ok(vars[name], "缺少 --" + name);
  for (const [mode, i] of [["亮色", 0]]) {
    for (const fg of ["ink", "mute", "acc", "bad", "warn", "ok"]) {
      for (const bg of ["bg", "panel"]) {
        const r = ratio(vars[fg][i], vars[bg][i]);
        assert.ok(r >= 4.5, `${mode} --${fg} 對 --${bg} 對比 ${r.toFixed(2)} 不足 4.5`);
      }
    }
    assert.ok(ratio(vars.ink[i], vars.acct[i]) >= 4.5, `${mode} 選取底色上的文字對比不足`);
    assert.ok(ratio(vars.bg[i], vars.acc[i]) >= 4.5, `${mode} 主要按鈕（底色字在強調色上）對比不足`);
    for (const v of ["bad", "warn", "ok"]) assert.notEqual(vars[v][i], vars.acc[i], `${mode} 判定色 --${v} 不可與強調色相同`);
  }
});

test("新版面只有一種配色：沒有深色主題、不跟隨系統深色模式", () => {
  assert.doesNotMatch(css, /light-dark\(/, "不應再有 light-dark 雙色值");
  assert.doesNotMatch(css, /prefers-color-scheme/, "不應跟隨系統深色模式");
  assert.doesNotMatch(css, /data-theme=dark|color-scheme:light dark/);
  assert.match(css, /<html lang="zh-Hant" data-theme="light">/);
});

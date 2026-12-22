// 健檢 AI 冗餘碼：不完全 Beta 與 lgamma 只留一份（lib/special-fns.mjs），舊的三份各自實作不再存在
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { betaInc, lgamma } from "../lib/special-fns.mjs";

const close = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

test("lgamma 與 betaInc 對已知值", () => {
  close(lgamma(0.5), Math.log(Math.sqrt(Math.PI)));
  close(lgamma(10), Math.log(362880));
  close(lgamma(1), 0);
  close(betaInc(0.5, 2, 2), 0.5);
  close(betaInc(0.3, 2, 5) + betaInc(0.7, 5, 2), 1, 1e-12);
  // t 分布雙尾 p：df=2、t=4.302653 → 0.05
  const df = 2, t = 4.302653;
  close(betaInc(df / (df + t * t), df / 2, 0.5), 0.05, 1e-6);
  assert.equal(betaInc(0, 2, 3), 0);
  assert.equal(betaInc(1, 2, 3), 1);
});

test("src/core 與 lib 不再各自定義 lgamma 或連分式 Beta", () => {
  const files = [...readdirSync(new URL("../src/core/", import.meta.url)).map((f) => "src/core/" + f), ...readdirSync(new URL("../lib/", import.meta.url)).map((f) => "lib/" + f)].filter((f) => f.endsWith(".mjs") && f !== "lib/special-fns.mjs");
  for (const f of files) {
    const src = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.doesNotMatch(src, /function\s+(lgamma|_extLgamma|_extLogGamma|betacf|_extBetacf|betaInc|_extIbeta)\s*\(/, `${f} 不再自訂特殊函數`);
  }
});

// 登入頁的版本行：版本號變長（v10.100.0 起多一位）時不可換行。手機窄版（320 px）換行會讓頁面高度改變，
// UI gate 的登入頁截圖比對（G4 login@narrow）就會失敗；版本號本身已被遮罩，版面不能因字數改變。
import test from "node:test";
import assert from "node:assert/strict";
import { loginPage } from "../lib/auth-handler.mjs";

test("登入頁 .ver 維持一行（nowrap＋省略號），不因版本號變長而換行", async () => {
  const html = await loginPage("/").text();
  const rule = (html.match(/\.ver\{[^}]*\}/) || [])[0] || "";
  assert.match(rule, /white-space:nowrap/);
  assert.match(rule, /text-overflow:ellipsis/);
  assert.match(rule, /overflow:hidden/);
  // .brand 在手機版是有高度上限的直向 flex；overflow:hidden 會讓這行可以被壓扁，版面就跟基準圖不同（login@mobile、login@phone）
  assert.match(rule, /flex-shrink:0/);
});

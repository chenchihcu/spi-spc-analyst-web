// Email 轉寄：網址解碼後要和輸入的收件人、主旨、內文完全相同；過長時截短但不壞字；地址格式檢查。
import test from "node:test";
import assert from "node:assert/strict";
import { MAILTO_LIMIT, badEmail, mailBody, mailSubject, mailtoUrl } from "../src/app/mail.mts";

const F = { part: "P-1", lot: "L&2", run: "試產 1", scope: "", verdict: "需要處理", level: "ng", issues: [1, 2, 3, 4].map((i) => ({ cat: "體積", title: `問題 ${i} ＝50%?&#`, level: i === 1 ? "ng" : "warn" })), none: "沒有問題", at: "2026-12-25 12:00:00 UTC+8" };
const parse = (url) => { const u = new URL(url); return { to: decodeURIComponent(u.pathname), cc: u.searchParams.get("cc"), subject: u.searchParams.get("subject"), body: u.searchParams.get("body") }; };

test("主旨與內文：料號、判定、前 3 項問題；沒有問題時寫明；有分享連結才列出", () => {
  assert.equal(mailSubject(F), "SPI·SPC 分析報告｜P-1 L&2｜需要處理");
  const b = mailBody(F);
  assert.match(b, /前 3 項，共 4 項/);
  assert.match(b, /1\. \[體積\] 問題 1 .*（嚴重）/);
  assert.ok(!b.includes("問題 4") && !b.includes("分享連結"));
  assert.match(mailBody({ ...F, issues: [] }), /• 沒有問題/);
  assert.match(mailBody(F, "https://x.test/?share=a"), /https:\/\/x\.test\/\?share=a（30 天有效，需登入）/);
});

test("mailto 解碼後等於輸入；特殊字元不會變成其他參數", () => {
  const { url, cut } = mailtoUrl("a@x.test; b@y.test", "c@z.test", "主旨 & ?bcc=evil@x.test", "第一行\n第二行 & 50%");
  assert.equal(cut, false);
  assert.deepEqual(parse(url), { to: "a@x.test,b@y.test", cc: "c@z.test", subject: "主旨 & ?bcc=evil@x.test", body: "第一行\r\n第二行 & 50%" });
  assert.equal(new URL(url).searchParams.get("bcc"), null);
  // 收件人欄夾帶參數時，問號與 & 也要編碼
  assert.equal(new URL(mailtoUrl("a@x.test?bcc=e@x.test", "", "s", "b").url).searchParams.get("bcc"), null);
});

test("過長：不超過上限、寫明已截短、可以正常解碼（含一整行很長與表情符號）", () => {
  for (const body of [Array.from({ length: 80 }, (_, i) => `第 ${i} 行說明`).join("\n"), "😀字".repeat(900)]) {
    const { url, cut } = mailtoUrl("a@x.test", "", "主旨", body);
    assert.ok(cut && url.length <= MAILTO_LIMIT, String(url.length));
    assert.match(parse(url).body, /已截短/);
  }
});

test("地址檢查：可留空；指出第一個錯的", () => {
  for (const ok of ["", "a@x.test", "a@x.test，b@y.test；c@z.test"]) assert.equal(badEmail(ok), "");
  assert.equal(badEmail("a@x.test, bad"), "bad");
  assert.equal(badEmail("a@x"), "a@x");
});

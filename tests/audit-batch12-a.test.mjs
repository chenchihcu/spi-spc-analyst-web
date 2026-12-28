// 稽核批次12-A（分頁競態／鋼板輸入驗證／備註吞錯／座標清單誤報）：
// 1. 載入更多進行中切換條件（分頁／搜尋／篩選／重新整理），舊回應不得 append 到新清單或覆寫游標。
// 2. 鋼板開孔／階梯區域數值超出宣告範圍（red -30–60、L/W ≥0.05mm、區域厚度 30–300µm）
//    或未知欄位，一律拋錯（fail-closed），不得靜默寫入負開孔／負厚度後假成功。
// 3. 新批次備註儲存失敗不得吞錯假成功：要揭露「已標記但備註失敗」。
// 4. 上傳表單座標清單讀取失敗不得誤報「找不到有效座標檔」，且不得保留舊料號的 placeId 送出。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadEngine } from "./_engine-bundle.mjs";

const src = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("1 分頁競態：三處載入更多都有世代守衛，舊回應丟棄", () => {
  const records = src("src/next/records.tsx");
  const loadPage = src("src/next/load-page.tsx");
  // 記錄庫清單 loadMore：捕捉世代、回應後核對
  const recMore = records.slice(records.indexOf("async function loadMore()"), records.indexOf("const shown = all"));
  assert.match(recMore, /pageGen/, "記錄庫 loadMore 須有世代守衛");
  assert.match(records, /pageGen\.current\+\+/, "條件切換（effect cleanup）須推進世代");
  // 雲端量測清單 loadMore
  const cloudMore = loadPage.slice(loadPage.indexOf("async function loadMore()"), loadPage.indexOf("async function open("));
  assert.match(cloudMore, /pageGen/, "雲端清單 loadMore 須有世代守衛");
  assert.match(loadPage, /pageGen\.current\+\+/, "搜尋／重新整理須推進世代");
  // 稽核紀錄 load（載入更多＋重新整理共用）
  const audit = records.slice(records.indexOf("function AuditPane"));
  assert.match(audit, /loadGen/, "稽核 load 須有世代守衛");
  assert.match(audit, /disabled=\{loading\}/, "稽核載入更多進行中須停用，避免重複 append");
});

test("2 鋼板輸入驗證：開孔 red/L/W 超出宣告範圍或未知欄位拋錯，合法值與清除照舊", async () => {
  const E = await loadEngine();
  const run = E.sampleRuns()[0];
  const g = run.rows[0].group;
  assert.throws(() => E.withAperture(run, g, "red", "200"), /線性縮減|範圍|-30/, "red 200% 會做出負開孔");
  assert.throws(() => E.withAperture(run, g, "red", "-31"), /線性縮減|範圍|-30/);
  assert.throws(() => E.withAperture(run, g, "L", "-0.5"), /開孔|範圍|0\.05/);
  assert.throws(() => E.withAperture(run, g, "W", "0"), /開孔|範圍|0\.05/);
  assert.throws(() => E.withAperture(run, g, "bogus", "1"), /欄位|不支援/, "未知欄位不得寫進 cfg");
  assert.equal(E.withAperture(run, g, "red", "10").cfg.aperture.groups[g].red, 10);
  assert.equal(E.withAperture(run, g, "red", "-30").cfg.aperture.groups[g].red, -30);
  assert.equal(E.withAperture(run, g, "L", "0.05").cfg.aperture.groups[g].L, 0.05);
  const cleared = E.withAperture(E.withAperture(run, g, "red", "10"), g, "red", "");
  assert.equal(cleared.cfg.aperture.groups[g].red, undefined, "空白清除照舊");
});

test("2 鋼板輸入驗證：階梯區域厚度 30–300、座標不可空白、未知欄位拋錯", async () => {
  const E = await loadEngine();
  const run = E.sampleRuns()[0];
  assert.ok(run.cfg.step.zones.length >= 1);
  assert.throws(() => E.withZoneEdit(run, 0, "t", "0"), /厚度|30/, "厚度 0 會讓 padThk 失效");
  assert.throws(() => E.withZoneEdit(run, 0, "t", "-50"), /厚度|30/);
  assert.throws(() => E.withZoneEdit(run, 0, "t", "9999"), /厚度|300/);
  assert.throws(() => E.withZoneEdit(run, 0, "t", ""), /厚度|空白|數值/, "空白不得假成功保留舊值");
  assert.throws(() => E.withZoneEdit(run, 0, "x0", ""), /座標|空白|數值/);
  assert.throws(() => E.withZoneEdit(run, 0, "bogus", "1"), /欄位|不支援/);
  assert.throws(() => E.withZoneEdit(run, 0, "mode", "bogus"), /範圍方式|mode/);
  assert.equal(E.withZoneEdit(run, 0, "t", "90").cfg.step.zones[0].t, 90);
  assert.equal(E.withZoneEdit(run, 0, "t", "30").cfg.step.zones[0].t, 30);
  assert.equal(E.withZoneEdit(run, 0, "x0", "1.5").cfg.step.zones[0].x0, 1.5);
  // 畫面層：拋錯要顯示錯誤，不得顯示「已更新」
  const stencil = src("src/next/stencil.tsx");
  assert.match(stencil, /tryApply|catch/, "鋼板設定套用失敗須顯示錯誤");
});

test("3 備註吞錯：新批次備註儲存失敗揭露，不假成功", () => {
  const records = src("src/next/records.tsx");
  const seg = records.slice(records.indexOf('props.mode === "new-batch"'), records.indexOf('else if (pick)'));
  assert.doesNotMatch(seg, /catch\(\(\) => \{\}\)/, "備註 updateMeta 不得吞錯");
  assert.match(seg, /備註.*失敗|失敗.*備註/, "須揭露已標記但備註儲存失敗");
});

test("4 座標清單誤報：上傳表單讀取失敗顯示錯誤並清掉舊 placeId，不誤報找不到", () => {
  const manage = src("src/next/records-manage.tsx");
  const seg = manage.slice(manage.indexOf("listPlaces(f, part, side, rev)"), manage.indexOf("function onFile"));
  assert.match(seg, /setErr\(/, "讀取失敗須顯示錯誤");
  assert.match(seg, /座標檔清單|讀取.*座標|無法.*座標/, "錯誤訊息須區分讀取失敗與找不到");
  assert.match(seg, /setPlaceId\(""\)/, "讀取失敗須清掉舊料號的 placeId，不得送出");
  // 誤報文案只在「讀取成功且空清單」時出現：以 placesErr 狀態區分
  assert.match(manage, /placesErr/, "須有清單錯誤狀態區分空清單與讀取失敗");
});

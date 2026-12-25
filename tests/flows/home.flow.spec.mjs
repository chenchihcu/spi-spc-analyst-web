import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../ui-gate/gate-fixture.mjs';
import { loginViaForm } from '../ui-gate/helpers.mjs';

const SAMPLE = path.join(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/stable-25.csv');

async function closeDialog(page, name) {
  const dialog = page.getByRole('dialog', { name });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '關閉' }).first().click();
  await expect(dialog).toBeHidden();
}

test('[AC-12] 首頁可查受控座標檔，並從「登錄座標檔」開啟記錄庫', async ({ page }) => {
  await loginViaForm(page);
  const panel = page.getByTestId('local-place');
  await panel.getByLabel('座標檔料號').fill('GATE-NONE');
  await expect(panel).toContainText('沒有符合 GATE-NONE TOP 的有效座標檔');
  await panel.getByLabel('座標檔版次').fill('A1');
  await panel.getByLabel('座標檔面別').selectOption('BOT');
  await expect(panel).toContainText('沒有符合 GATE-NONE BOT 的有效座標檔');
  await expect(panel.getByLabel('座標檔版次')).toHaveValue('A1');
  await panel.getByRole('button', { name: '登錄座標檔' }).click();
  await closeDialog(page, '記錄庫');
});

test('[AC-13] 首頁可搜尋與重新整理雲端紀錄，並開關上傳與規格視窗', async ({ page }) => {
  await loginViaForm(page);
  const panel = page.getByTestId('cloud-panel');
  await expect(panel).toContainText('雲端還沒有量測紀錄');
  await panel.getByLabel('搜尋雲端紀錄').fill('GATE-NONE');
  await expect(panel).toContainText('沒有符合的量測紀錄');
  await panel.getByLabel('搜尋雲端紀錄').fill('');
  await expect(panel).toContainText('雲端還沒有量測紀錄');
  const reload = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/records');
  await panel.getByRole('button', { name: '重新整理' }).click();
  expect((await reload).status()).toBe(200);
  await expect(panel).toContainText('雲端還沒有量測紀錄');
  await panel.getByRole('button', { name: '上傳至雲端' }).click();
  await closeDialog(page, '上傳量測紀錄至雲端');
  await panel.getByRole('button', { name: '料號規格設定' }).click();
  await closeDialog(page, '料號規格設定');
});

test('[AC-14] 首頁可讀取本機量測檔並填寫製程資料', async ({ page }) => {
  await loginViaForm(page);
  const form = page.locator('.form');
  const qty = form.getByLabel(/^數量/);
  // 還沒有量測資料時填了也存不住，所以欄位要停用
  await expect(form.getByLabel(/^產品料號/)).toBeDisabled();
  await page.getByLabel('選擇 SPI 量測檔').setInputFiles(SAMPLE);
  // 樣本的高度欄沒標單位：先問，不當成 µm
  await page.getByRole('group', { name: '高度單位' }).getByRole('button', { name: 'µm', exact: true }).click();
  await expect(page.getByRole('list', { name: '讀取結果' })).toContainText('讀到 25 片板');
  const complete = page.locator('.complete');
  await expect(complete).toContainText('必填 0／5 已填');
  const values = [
    [/^產品料號/, 'GATE-PART'], [/^版次/, 'A1'], [/^面別/, 'TOP'], [/^鋼板厚度/, '120'], [/^自訂工單號碼/, 'W-1'],
    [/^批號/, 'L-1'], [/^量測日期/, '2026-12-01'], [/^量測時間/, '08:30'],
  ];
  for (const [label, value] of values) {
    await form.getByLabel(label).fill(value);
    await expect(form.getByLabel(label)).toHaveValue(value);
  }
  await expect(complete).toContainText('必填 5／5 已填');
  // 數量依量測資料算出，不能手動輸入
  await qty.click();
  await page.keyboard.type('9');
  await expect(qty).toHaveValue('25');
  await expect(page.getByRole('button', { name: /開始分析/ })).toBeEnabled();
});

// E2E-1：一張工單從建立到關閉，三種角色輪流操作（對應 D2 活動圖、D4 狀態圖）。
import { expect, test } from '@playwright/test';
import { login, logout, nav } from './helpers.js';

test('E2E-1 回報者建單 → 管理者指派 → 處理者處理到關閉 → 回報者看到已關閉', async ({ page }) => {
  const title = `E2E 冷氣不冷 ${Date.now()}`;

  // 1. 回報者小美建立工單
  await login(page, 'mei');
  await nav(page, '建立工單').click();
  await page.getByLabel('標題').fill(title);
  await page.getByLabel('問題描述').fill('辦公室冷氣開到 20 度還是很熱。');
  await page.getByLabel('分類').selectOption({ label: '硬體問題' });
  await page.getByRole('button', { name: '建立工單' }).click();
  await expect(page.getByText(/已建立工單 #\d+/)).toBeVisible();
  await expect(page.getByRole('heading', { name: new RegExp(title) })).toBeVisible();
  const ticketUrl = page.url();
  await logout(page);

  // 2. 管理者在儀表板看到未指派數字變成 4，進清單指派給小華
  await login(page, 'admin');
  await expect(page).toHaveURL(/\/admin\/dashboard/);
  await expect(page.getByRole('link', { name: /未指派\s*4/ })).toBeVisible();
  await page.goto(ticketUrl);
  await page.getByRole('button', { name: '指派' }).click();
  const assignee = page.getByLabel('處理者');
  const hua = await assignee.locator('option', { hasText: '小華' }).getAttribute('value');
  await assignee.selectOption(hua);
  await page.getByRole('button', { name: '確認' }).click();
  await expect(page.locator('.meta')).toContainText('小華');
  await expect(page.locator('.meta')).toContainText('已指派');
  await logout(page);

  // 3. 處理者小華：開始處理 → 完成修復 → 關閉
  await login(page, 'hua');
  await page.getByRole('link', { name: title }).click();
  for (const [button, status] of [
    ['開始處理', '處理中'],
    ['完成修復', '已解決'],
    ['關閉', '已關閉'],
  ]) {
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(page.locator('.meta')).toContainText(status);
  }
  await page.getByLabel(/新增留言/).fill('已更換冷氣濾網，溫度恢復正常。');
  await page.getByRole('button', { name: '送出留言' }).click();
  await expect(page.getByText('已更換冷氣濾網，溫度恢復正常。')).toBeVisible();
  await logout(page);

  // 4. 回報者看到已關閉和處理者的留言
  await login(page, 'mei');
  await page.goto(ticketUrl);
  await expect(page.locator('.meta')).toContainText('已關閉');
  await expect(page.getByText('已更換冷氣濾網，溫度恢復正常。')).toBeVisible();
});

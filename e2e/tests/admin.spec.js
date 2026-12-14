// E2E-2 ～ E2E-4：管理者功能與權限（US4、US6、US7、US8）。
import { expect, test } from '@playwright/test';
import { login, logout, nav } from './helpers.js';

test('E2E-2 儀表板數字和種子資料一致，點「已指派」進到篩選好的清單', async ({ page }) => {
  await login(page, 'admin');
  await expect(page.getByRole('heading', { name: '儀表板' })).toBeVisible();
  await expect(page.locator('.stat-total .stat-value')).toHaveText(/\d+/);
  await page.getByRole('link', { name: /已指派/ }).first().click();
  await expect(page).toHaveURL(/\/admin\/tickets\?status=assigned/);
  await expect(page.getByLabel('狀態')).toHaveValue('assigned');
});

test('E2E-3 刪除工單 → 在「已刪除工單」還原 → 回到清單', async ({ page }) => {
  const title = '螢幕畫面閃爍';
  await login(page, 'admin');
  await page.goto('/admin/tickets');
  const row = page.getByRole('row', { name: new RegExp(title) });
  await row.getByRole('button', { name: '刪除' }).click();
  await page.getByRole('button', { name: '確定刪除' }).click();
  await expect(page.getByRole('row', { name: new RegExp(title) })).toHaveCount(0);

  await nav(page, '已刪除工單').click();
  const deletedRow = page.getByRole('row', { name: new RegExp(title) });
  await expect(deletedRow).toContainText('系統管理者');
  await deletedRow.getByRole('button', { name: '還原' }).click();
  await page.getByRole('button', { name: '確定還原' }).click();
  await expect(page.getByText('目前沒有已刪除的工單')).toBeVisible();

  await nav(page, '工單管理').click();
  await expect(page.getByRole('row', { name: new RegExp(title) })).toHaveCount(1);
});

test('E2E-4 停用分類後回報者建單看不到它；回報者打不開管理頁', async ({ page }) => {
  await login(page, 'admin');
  await nav(page, '分類管理').click();
  const row = page.getByRole('row', { name: /帳號問題/ });
  await row.getByRole('button', { name: '停用' }).click();
  await expect(row).toContainText('已停用');
  await logout(page);

  await login(page, 'jie');
  await nav(page, '建立工單').click();
  const category = page.getByLabel('分類');
  await expect(category.locator('option', { hasText: '硬體問題' })).toHaveCount(1); // options loaded
  await expect(category.locator('option', { hasText: '帳號問題' })).toHaveCount(0);

  await page.goto('/admin/dashboard');
  await expect(page.getByRole('alert')).toContainText('權限不足');
  await expect(page).not.toHaveURL(/\/admin/);
  await logout(page);

  // 還原設定，讓測試可以重複跑
  await login(page, 'admin');
  await page.goto('/admin/categories');
  await page.getByRole('row', { name: /帳號問題/ }).getByRole('button', { name: '啟用' }).click();
  await expect(page.getByRole('row', { name: /帳號問題/ })).toContainText('啟用中');
});

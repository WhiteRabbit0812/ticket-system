import { expect } from '@playwright/test';

export const PASSWORDS = { admin: 'Admin1234', ming: 'Pass1234', hua: 'Pass1234', mei: 'Pass1234', jie: 'Pass1234' };

/** Log in through the real login form. */
export async function login(page, username) {
  await page.goto('/login');
  await page.getByLabel('帳號').fill(username);
  await page.getByLabel('密碼').fill(PASSWORDS[username]);
  await page.getByRole('button', { name: '登入' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export async function logout(page) {
  await page.getByRole('button', { name: '登出' }).click();
  await expect(page).toHaveURL(/\/login/);
}

/** A link in the top menu (pages may have a button-link with the same text). */
export const nav = (page, name) => page.getByRole('navigation', { name: '主選單' }).getByRole('link', { name, exact: true });

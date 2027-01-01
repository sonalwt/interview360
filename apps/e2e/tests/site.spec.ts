import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { check, linkFor, PASSWORD, register, resetLimits } from './helpers';

const pages = ['features', 'how-it-works', 'pricing', 'about', 'faq', 'contact', 'privacy', 'terms'];

test('public pages open in every language', async ({ page, isMobile }, info) => {
  test.setTimeout(150_000);
  await page.goto('/');
  if (isMobile) await page.getByLabel('Menu').click();
  await page.getByRole('banner').getByRole('link', { name: 'How it works' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'From setup to report' })).toBeVisible();
  for (const locale of ['en', 'hi', 'mr']) {
    await page.context().addCookies([{ name: 'locale', value: locale, url: 'http://localhost:3100' }]);
    for (const name of pages) {
      await page.goto(`/${name}`);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await check(page, info, `${name}-${locale}`);
    }
  }
});

test('a visitor sends a message', async ({ page }) => {
  await resetLimits();
  await page.goto('/contact');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Write at least 20 characters.')).toBeVisible();
  await page.getByLabel('Full name').fill('Ravi Patil');
  await page.getByLabel('Email address').fill('ravi@example.test');
  await page.getByLabel('Message').fill('Can I practise for a bank interview in Marathi?');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Your message was received')).toBeVisible();
});

test('a member changes the password, takes the data and leaves', async ({ page }, info) => {
  const email = `e2e-leave-${info.project.name}-${Date.now()}@example.test`;
  await register(page, email);
  await page.goto('/settings');
  await page.getByLabel('Current password').fill('wrong password here');
  await page.getByLabel('New password').fill('another quiet river');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('The current password is not correct.')).toBeVisible();
  await page.getByLabel('Current password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Your password has been changed.')).toBeVisible();
  await page.getByRole('button', { name: 'Agree', exact: true }).click();
  await page.getByRole('button', { name: 'Withdraw agreement' }).click();
  await expect(page.getByText('You have not agreed.')).toBeVisible();
  await check(page, info, 'settings');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download my data' }).click();
  expect(JSON.parse(await readFile(await (await download).path(), 'utf8')).account.email).toBe(email);

  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByRole('button', { name: 'Email me the link' }).click();
  await expect(page.getByText(`We sent a link to ${email}.`)).toBeVisible();
  const link = await linkFor(page, email);
  expect(link).toContain('/delete-account#');
  await page.goto(link);
  await check(page, info, 'delete-account');
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.getByText('Your account has been deleted.')).toBeVisible();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
});

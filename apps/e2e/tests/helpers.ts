import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { Redis } from 'ioredis';

const MAIL = 'http://localhost:8025/api/v1';
export const PASSWORD = 'quiet river lantern';

export async function check(page: Page, info: TestInfo, name: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`), name).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
  const header = await page.locator('header').boundingBox();
  expect(header!.height, `${name} header wraps`).toBeLessThan(80);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-${name}.png`, fullPage: true });
}

export async function linkFor(page: Page, email: string) {
  let id = '';
  await expect.poll(async () => {
    const found = await (await page.request.get(`${MAIL}/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    id = found.messages[0]?.ID ?? '';
    return id;
  }).not.toBe('');
  const { Text } = await (await page.request.get(`${MAIL}/message/${id}`)).json();
  await page.request.delete(`${MAIL}/messages`, { data: { IDs: [id] } });
  return /https?:\S+/.exec(Text)![0];
}

/** Every test shares one address, so they would trip the sign-up limit together. The API tests cover the limit itself. */
export async function resetLimits() {
  const url = new URL(process.env.REDIS_URL ?? '');
  if (url.pathname !== '/14') throw new Error('Browser tests must use their own Redis database');
  const redis = new Redis(url.href);
  try {
    const keys = await redis.keys('limit:*');
    if (keys.length > 0) await redis.del(keys);
  } finally {
    await redis.quit();
  }
}

/** Registers, confirms the emailed link and arrives at onboarding. */
export async function register(page: Page, email: string) {
  await resetLimits();
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Asha Kulkarni');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByLabel('I am 18 or older.').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();
  await page.goto(await linkFor(page, email));
  await expect(page).toHaveURL(/\/onboarding$/);
}

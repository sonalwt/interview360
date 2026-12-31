import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

const MAIL = 'http://localhost:8025/api/v1';
const PASSWORD = 'quiet river lantern';

async function check(page: Page, info: TestInfo, name: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`), name).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
  const header = await page.locator('header').boundingBox();
  expect(header!.height, `${name} header wraps`).toBeLessThan(80);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-${name}.png`, fullPage: true });
}

async function linkFor(page: Page, email: string) {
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

test('a new candidate registers, adds a custom role and returns', async ({ page }, info) => {
  const email = `e2e-${info.project.name}-${Date.now()}@example.test`;
  await page.goto('/');
  await check(page, info, 'home');
  await page.getByRole('link', { name: 'Create your account' }).click();

  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter a valid email address.')).toBeVisible();
  await check(page, info, 'register-errors');
  await page.getByLabel('Full name').fill('Asha Kulkarni');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByLabel('I am 18 or older.').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();

  await page.goto(await linkFor(page, email));
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByLabel('Industry').selectOption({ label: 'Civil Engineering' });
  await page.getByRole('button', { name: 'My role is not listed' }).click();
  await page.getByLabel('Domain').fill('Surveying');
  await page.getByLabel('Specialisation').fill('Aerial survey');
  await page.locator('#custom-roleName').fill('Drone Surveyor');
  await page.getByRole('button', { name: 'Add role' }).click();
  await expect(page.locator('#jobRoleId option:checked')).toHaveText('Drone Surveyor');

  await page.getByLabel('Years').fill('3');
  await expect(page.getByLabel('Career level')).toHaveValue('JUNIOR');
  await page.getByLabel('Career level').selectOption('FRESHER');
  await expect(page.getByText('This level does not match')).toBeVisible();
  await page.getByLabel('Career level').selectOption('MID');
  await page.getByLabel('Skills').fill('GIS, Photogrammetry');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('You must be 18 or older')).toBeVisible();
  await check(page, info, 'onboarding');
  await page.getByLabel('I confirm that I am 18 or older.').check();
  await page.getByRole('button', { name: 'Save profile' }).click();

  await expect(page.getByRole('heading', { name: 'Hello, Asha Kulkarni' })).toBeVisible();
  await expect(page.getByText('Drone Surveyor')).toBeVisible();
  await check(page, info, 'dashboard');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('That email and password do not match.')).toBeVisible();
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Drone Surveyor')).toBeVisible();
});

test('language and dark mode work and stay chosen', async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await check(page, info, 'home-dark');
  await page.getByLabel('Language').selectOption('mr');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('लक्षपूर्वक ऐकणाऱ्या मुलाखतकारासोबत सराव करा');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'mr');
  await page.getByRole('button', { name: 'फिकट किंवा गडद रंग निवडा' }).click();
  await check(page, info, 'home-marathi');
});

import { expect, test } from '@playwright/test';
import { check, register } from './helpers';

test('a fresher sets up, interrupts, resumes and finishes a chat interview', async ({ page }, info) => {
  test.setTimeout(150_000);
  await register(page, `e2e-chat-${info.project.name}-${Date.now()}@example.test`);
  await page.getByLabel('Industry').selectOption({ label: 'Nursing' });
  const roles = page.locator('#jobRoleId');
  await expect(roles).toBeEnabled();
  const role = (await roles.locator('optgroup option').first().textContent())!;
  await roles.selectOption({ label: role });
  await page.getByLabel('I confirm that I am 18 or older.').check();
  await page.getByRole('button', { name: 'Save profile' }).click();
  await page.getByRole('link', { name: 'Set up an interview' }).click();

  await expect(page.getByLabel('Interview type').getByRole('option', { name: 'Managerial' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Please agree before you continue.')).toBeVisible();
  await page.getByLabel('Duration').selectOption({ label: '10 minutes' });
  await page.getByText('Save this setup').click();
  await page.getByLabel('Name for this setup').fill('Short HR');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Setup saved.')).toBeVisible();
  await page.getByLabel(/I agree that my answers/).check();
  await check(page, info, 'setup');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByText('Development simulation.')).toBeVisible();
  await check(page, info, 'room-ready');
  await page.getByRole('button', { name: 'Begin interview' }).click();
  await expect(page.getByText('please introduce yourself')).toBeVisible();
  const answer = page.getByLabel('Your answer');
  const send = page.getByRole('button', { name: 'Send answer' });

  await answer.fill('I am a nursing graduate.');
  await page.reload();
  await expect(answer).toHaveValue('I am a nursing graduate.');
  await page.route('**/answers', (route) => route.abort());
  await send.click();
  await expect(page.getByText('Your answer was not sent.')).toBeVisible();
  await expect(answer).toHaveValue('I am a nursing graduate.');
  await page.unroute('**/answers');
  await send.click();
  await expect(page.getByRole('listitem').filter({ hasText: 'I am a nursing graduate.' })).toHaveCount(1);
  await expect(answer).toHaveValue('');

  await page.getByRole('button', { name: 'Ask to explain' }).click();
  await expect(page.getByText('Let me put it another way.')).toBeVisible();
  await expect(answer).toBeEditable();
  await answer.fill('I check:\n\n| Step | Why |\n|---|---|\n| Label | Right dose |\n\n<img src=x onerror="window.hacked=1">');
  await answer.press('Control+Enter');
  await expect(page.getByRole('cell', { name: 'Right dose' })).toBeVisible();
  await expect(answer).toHaveValue('');
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
  await expect(page.getByText('Scripted feedback').first()).toBeVisible();
  await check(page, info, 'room');

  await page.getByRole('button', { name: 'End interview' }).click();
  await check(page, info, 'room-end');
  await page.getByRole('button', { name: 'Keep going' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  const over = page.getByRole('heading', { name: 'Your report' });
  for (let turn = 0; turn < 20 && !(await over.isVisible()); turn++) {
    await answer.fill(`Answer ${turn}: ${'I would check the chart and confirm the dose with a senior nurse first. '.repeat(3)}`);
    await send.click();
    await expect(page.getByText('The interviewer is considering')).toBeHidden();
    if (await page.getByText('Your answers are being assessed.').isVisible()) break;
  }
  await expect(over).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Sample report.')).toBeVisible();
  await page.getByRole('group').filter({ hasText: 'I am a nursing graduate.' }).first().locator('summary').click();
  await page.getByText('Read the full conversation').click();
  await expect(page.getByText('Thank you for your time.')).toBeVisible();
  await check(page, info, 'room-finished');

  const download = page.waitForEvent('download', { timeout: 40_000 });
  await page.getByRole('button', { name: 'Download PDF' }).click();
  expect((await download).suggestedFilename()).toMatch(/^interview-report-.*\.pdf$/);

  await page.goto('/interviews');
  await expect(page.getByText('Completed')).toBeVisible();
  await check(page, info, 'history');
  await page.getByRole('link', { name: new RegExp(role) }).click();
  await page.getByRole('button', { name: 'Delete interview' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete interview' }).click();
  await expect(page.getByText('You have not done any interviews yet.')).toBeVisible();
});

test('interviews can be held in Hindi and Marathi', async ({ page }, info) => {
  await register(page, `e2e-lang-${info.project.name}-${Date.now()}@example.test`);
  await page.getByLabel('Industry').selectOption({ label: 'Nursing' });
  await expect(page.locator('#jobRoleId')).toBeEnabled();
  await page.locator('#jobRoleId').selectOption({ index: 1 });
  await page.getByLabel('I confirm that I am 18 or older.').check();
  await page.getByLabel('Language', { exact: true }).selectOption('mr');
  await expect(page.locator('html')).toHaveAttribute('lang', 'mr');
  await page.locator('form button[type=submit]').click();
  await page.locator('a[href="/interviews/new"]').click();
  await page.locator('#language').selectOption('HI');
  await page.locator('input[type=checkbox]').check();
  await check(page, info, 'setup-marathi');
  await page.getByRole('button', { name: 'पुढे जा' }).click();
  await page.getByRole('button', { name: 'मुलाखत सुरू करा' }).click();
  await expect(page.getByText('अपना परिचय दीजिए')).toBeVisible();
  await check(page, info, 'room-hindi');
});

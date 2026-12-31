import { expect, test } from '@playwright/test';
import { pdf } from '../../api/test/files';
import { check, register } from './helpers';

test('a candidate adds a resume and a job, checks them and practises with both', async ({ page }, info) => {
  await register(page, `e2e-docs-${info.project.name}-${Date.now()}@example.test`);
  await page.getByLabel('Industry').selectOption({ label: 'Nursing' });
  await expect(page.locator('#jobRoleId')).toBeEnabled();
  await page.locator('#jobRoleId').selectOption({ index: 1 });
  await page.getByLabel('I confirm that I am 18 or older.').check();
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('link', { name: 'Documents' }).click();

  const file = page.getByLabel('PDF or DOCX file', { exact: true });
  const add = page.getByRole('button', { name: 'Add resume' });
  await add.click();
  await expect(page.getByText('Choose a file first.')).toBeVisible();
  await file.setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf '.repeat(40)) });
  await add.click();
  await expect(page.getByText('Please agree before you continue.')).toBeVisible();
  await page.getByLabel(/I agree that my answers/).check();
  await add.click();
  await expect(page.getByText('Please use a PDF or DOCX file.')).toBeVisible();
  await file.setInputFiles({ name: 'asha.pdf', mimeType: 'application/pdf', buffer: pdf(['Asha Kulkarni', 'BSc Nursing, Pune University, 2024', 'Skills: Patient care, First aid']) });
  await add.click();
  await expect(page.getByText('Ready to check')).toBeVisible({ timeout: 20_000 });
  await check(page, info, 'documents');

  await page.getByRole('link', { name: 'asha.pdf' }).click();
  await expect(page.getByLabel('Skills', { exact: true })).toHaveValue('Patient care\nFirst aid');
  await page.getByRole('button', { name: 'Add: Education' }).click();
  await page.getByLabel('Institution').fill('Pune University');
  await page.getByRole('button', { name: 'Confirm and save' }).click();
  await expect(page.getByText('Every entry needs its first field.')).toBeVisible();
  await page.getByLabel('Qualification').fill('BSc Nursing');
  await page.getByRole('button', { name: 'Confirm and save' }).click();
  await expect(page.getByText('Interviews can now use this resume.')).toBeVisible();
  await check(page, info, 'resume-review');
  await page.getByRole('link', { name: 'All documents' }).click();

  await page.getByLabel('Job title').fill('Staff nurse');
  await page.getByLabel('Company').fill('City Hospital');
  await page.getByLabel('Job description text').fill('We need a staff nurse for a busy ward in Pune, working in rotating shifts.\nSkills: Patient care, Wound dressing');
  await page.getByRole('button', { name: 'Add job description' }).click();
  await page.getByRole('link', { name: 'Staff nurse, City Hospital' }).click({ timeout: 20_000 });
  await expect(page.getByRole('listitem').filter({ hasText: 'Wound dressing' })).toBeVisible();
  await check(page, info, 'job');

  await page.getByRole('link', { name: 'Practise for this job' }).click();
  await expect(page.locator('#job')).toHaveValue(/.{36}/);
  await page.locator('#resume').selectOption({ label: 'asha.pdf' });
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Begin interview' })).toBeVisible();
  await page.getByRole('button', { name: 'Begin interview' }).click();
  await expect(page.getByText('please introduce yourself')).toBeVisible();

  await page.goto('/documents');
  await page.getByRole('listitem').filter({ hasText: 'asha.pdf' }).getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog', { name: 'Delete this document?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No resume added yet.')).toBeVisible();
});

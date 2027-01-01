import { loadConfig } from '@interview360/config';
import { createPrismaClient, type PrismaClient } from '@interview360/db';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ModelProvider } from '@interview360/ai';
import { afterAll, beforeAll, beforeEach, expect } from 'vitest';
import { createApp } from '../src/app.js';
import type { Mail } from '../src/mailer.js';
import { startWorker } from '../src/worker.js';

export const WEB = 'http://localhost:3000';
const PASSWORD = 'correct-horse-battery';
let app: NestExpressApplication;
export let db: PrismaClient;
export let redis: Redis;
export let base: string;
export const storage = mkdtempSync(join(tmpdir(), 'i360-test-'));
export let worker: Awaited<ReturnType<typeof startWorker>>;
let mails: Mail[] = [];
export const sent = () => mails;

export async function call(path: string, options: { method?: string; body?: unknown; cookie?: string; origin?: string | null; headers?: Record<string, string> } = {}) {
  const { method = options.body === undefined ? 'GET' : 'POST', body, cookie, origin = WEB, headers } = options;
  const response = await fetch(path.startsWith('http') ? path : base + path, {
    method,
    redirect: 'manual',
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
      ...(origin ? { origin } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let json: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    json = JSON.parse(text);
  } catch {
    // Redirects and empty responses have no JSON body.
  }
  return { status: response.status, json, headers: response.headers, cookie: response.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
}

export const register = (email: string, extra: object = {}) =>
  call('/api/auth/sign-up/email', { body: { name: 'Test Person', email, password: PASSWORD, ...extra } });
export const signIn = (email: string, password = PASSWORD) => call('/api/auth/sign-in/email', { body: { email, password } });

export async function mailTo(email: string, subject: string) {
  await expect.poll(() => mails.some((m) => m.to === email && m.subject.includes(subject))).toBe(true);
  return mails.findLast((m) => m.to === email && m.subject.includes(subject))!;
}
export const linkIn = (mail: Mail) => {
  const url = new URL(/https?:\S+/.exec(mail.text)![0]);
  return base + url.pathname + url.search;
};

export async function member(role: 'CANDIDATE' | 'ADMIN' | 'CONTENT_MANAGER' | 'SUPPORT_AGENT' = 'CANDIDATE') {
  const email = `${randomUUID()}@example.test`;
  const registered = await register(email);
  if (registered.status !== 200) throw new Error(`Registration failed: ${registered.status} ${JSON.stringify(registered.json)}`);
  const user = await db.user.update({ where: { email }, data: { emailVerified: true, role } });
  return { id: user.id, email, cookie: (await signIn(email)).cookie };
}

export async function activeRole() {
  const slug = randomUUID();
  const industry = await db.industry.create({ data: { slug, name: `Industry ${slug}` } });
  const domain = await db.domain.create({ data: { industryId: industry.id, slug, name: 'Domain' } });
  const specialisation = await db.specialisation.create({ data: { domainId: domain.id, slug, name: 'Specialisation' } });
  const role = await db.jobRole.create({ data: { specialisationId: specialisation.id, slug, name: `Role ${slug}` } });
  return { industryId: industry.id, specialisationId: specialisation.id, jobRoleId: role.id };
}
export const profile = (ids: Awaited<ReturnType<typeof activeRole>>) => ({
  ageConfirmed: true, country: 'IN', uiLanguage: 'EN', interviewLanguage: 'MR', education: [], skills: ['Excel'],
  experienceMonths: 0, experienceLevel: 'FRESHER', hasLedPeople: false, ...ids,
});

const sendMail = async (mail: Mail) => {
  mails.push(mail);
};

/** Starts the API and worker for one test file. Files run in parallel, so each needs its own Redis database. */
export function useApi(redisDb: number, models?: ModelProvider[], env: Record<string, string> = {}) {
  beforeAll(async () => {
    const redisUrl = new URL(process.env.REDIS_URL ?? '');
    redisUrl.pathname = `/${redisDb}`;
    const config = loadConfig({
      NODE_ENV: 'test', WEB_URL: WEB, API_URL: 'http://localhost:4000', DATABASE_URL: process.env.TEST_DATABASE_URL,
      REDIS_URL: redisUrl.href, AUTH_SECRET: 't'.repeat(64), STORAGE_DIR: storage, ...env, SMTP_HOST: 'localhost', SMTP_PORT: '1025', MAIL_FROM: 'Test <t@example.test>',
    });
    db = createPrismaClient(config.DATABASE_URL, 3);
    redis = new Redis(config.REDIS_URL);
    app = await createApp(config, { sendMail, ...(models ? { models } : {}) });
    worker = await startWorker(config, { sendMail, ...(models ? { models } : {}) });
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
  });
  beforeEach(async () => {
    mails = [];
    const keys = await redis.keys('limit:*');
    if (keys.length > 0) await redis.del(keys);
  });
  afterAll(async () => {
    await worker?.close();
    await app?.close();
    await redis?.flushdb();
    rmSync(storage, { recursive: true, force: true });
    await db?.$disconnect();
    await redis?.quit();
  });
}

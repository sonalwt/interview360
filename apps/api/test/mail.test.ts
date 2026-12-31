import { loadConfig } from '@interview360/config';
import { Redis } from 'ioredis';
import { expect, it } from 'vitest';
import { JobQueue } from '../src/jobs/queue.js';
import type { Mail } from '../src/mailer.js';
import { startWorker } from '../src/worker.js';

it('sends queued mail again after the mail server fails', async () => {
  const url = new URL(process.env.REDIS_URL ?? '');
  url.pathname = '/12';
  const config = loadConfig({
    NODE_ENV: 'test', WEB_URL: 'http://localhost:3000', API_URL: 'http://localhost:4000', DATABASE_URL: process.env.TEST_DATABASE_URL,
    REDIS_URL: url.href, AUTH_SECRET: 't'.repeat(64), SMTP_HOST: 'localhost', SMTP_PORT: '1025', MAIL_FROM: 'Test <t@example.test>',
  });
  const redis = new Redis(url.href);
  const queue = new JobQueue(redis);
  const sent: Mail[] = [];
  let attempts = 0;
  const worker = await startWorker(config, {
    sendMail: async (mail) => {
      if (++attempts === 1) throw new Error('mail server down');
      sent.push(mail);
    },
  });
  try {
    const mail = { to: 'a@example.test', subject: 'Hello', text: 'Secret link' };
    await queue.mail(mail);
    await expect.poll(() => sent, { timeout: 15_000 }).toEqual([mail]);
    // Links in emails must not stay behind in Redis.
    await expect.poll(async () => (await redis.keys('bull:interview360:[0-9]*')).length).toBe(0);
  } finally {
    await worker.close();
    await queue.close();
    await redis.flushdb();
    await redis.quit();
  }
}, 20_000);

import { AI_POLICY_VERSION } from '@interview360/contracts';
import { createHmac, hkdfSync, randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { FileStore } from '../src/documents/file-store.js';
import { activeRole, call, db, member, profile, sent, storage, useApi } from './harness.js';

useApi(10, undefined, { SUPPORT_EMAIL: 'support@example.test' });

const mailTo = (address: string, subject: string) => vi.waitFor(() => {
  const mail = sent().find((entry) => entry.to === address && entry.subject.includes(subject));
  expect(mail).toBeDefined();
  return mail!;
});
async function linkFor(user: { email: string; cookie: string }) {
  expect((await call('/v1/me/deletion', { method: 'POST', cookie: user.cookie })).status).toBe(202);
  return /#(\S+)/.exec((await mailTo(user.email, 'Confirm deletion')).text)![1]!;
}
const confirm = (token: string) => call('/v1/account-deletion', { body: { token } });

describe('deleting an account', () => {
  it('needs the emailed link, removes everything once, and leaves others alone', async () => {
    const [user, other] = await Promise.all([member(), member()]);
    await call('/v1/profile', { method: 'PUT', cookie: user.cookie, body: profile(await activeRole()) });
    await call('/v1/consents', { cookie: user.cookie, body: { type: 'AI_PROCESSING', policyVersion: AI_POLICY_VERSION, granted: true } });
    const id = randomUUID();
    await new FileStore(storage, 't'.repeat(64)).write(id, Buffer.from('file'));
    await db.resume.create({ data: { id, userId: user.id, fileName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 1, sha256: 'x', storageKey: id, status: 'READY' } });
    const token = await linkFor(user);
    expect((await call('/v1/me', { cookie: user.cookie })).status).toBe(200);

    expect((await confirm(token)).status).toBe(204);
    expect((await call('/v1/me', { cookie: user.cookie })).status).toBe(401);
    expect(await db.user.count({ where: { id: user.id } })).toBe(0);
    expect(await db.resume.count({ where: { userId: user.id } })).toBe(0);
    expect(await readdir(storage)).not.toContain(id);
    expect(await db.auditLog.count({ where: { action: 'account.deleted', targetId: user.id } })).toBe(1);
    expect((await confirm(token)).json.code).toBe('INVALID_LINK');
    expect((await call('/v1/me', { cookie: other.cookie })).status).toBe(200);
  });

  it('rejects changed and expired links', async () => {
    const user = await member();
    const token = await linkFor(user);
    const [payload, signature] = token.split('.') as [string, string];
    const forged = Buffer.from(JSON.stringify([(await member()).id, Date.now() + 60_000])).toString('base64url');
    for (const bad of [`${forged}.${signature}`, `${payload}.${'A'.repeat(43)}`, 'x'.repeat(40)]) expect((await confirm(bad)).status).toBe(400);
    // Signed correctly, but a minute too old.
    const old = Buffer.from(JSON.stringify([user.id, Date.now() - 60_000])).toString('base64url');
    const key = Buffer.from(hkdfSync('sha256', 't'.repeat(64), '', 'interview360 account deletion', 32));
    expect((await confirm(`${old}.${createHmac('sha256', key).update(old).digest('base64url')}`)).json.code).toBe('INVALID_LINK');
    expect(await db.user.count({ where: { id: user.id } })).toBe(1);
  });

  it('keeps billing records but removes the person from them', async () => {
    const user = await member();
    await db.payment.create({ data: { userId: user.id, provider: 'RAZORPAY', idempotencyKey: randomUUID(), currency: 'INR', amountMinor: 100 } });
    expect((await confirm(await linkFor(user))).status).toBe(204);
    expect(await db.payment.count({ where: { userId: user.id } })).toBe(1);
    expect(await db.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({ name: 'Deleted user', email: `${user.id}@deleted.invalid` });
    expect(await db.account.count({ where: { userId: user.id } })).toBe(0);
    expect((await call('/v1/me', { cookie: user.cookie })).status).toBe(401);
  });

  it('never removes the last administrator', async () => {
    const admin = await member('ADMIN');
    expect((await call('/v1/me/deletion', { method: 'POST', cookie: admin.cookie })).json.code).toBe('LAST_ADMIN');
  });
});

describe('exporting data', () => {
  it('returns the person\'s own data without credentials', async () => {
    const [user, other] = await Promise.all([member(), member()]);
    await db.jobDescription.create({ data: { userId: user.id, title: 'My job', text: 'Mine' } });
    await db.jobDescription.create({ data: { userId: other.id, title: 'Other job', text: 'Theirs' } });
    const { status, json, headers } = await call('/v1/me/export', { cookie: user.cookie });
    expect(status).toBe(200);
    expect(headers.get('content-disposition')).toContain('my-data.json');
    expect(json).toMatchObject({ account: { email: user.email }, jobDescriptions: [{ title: 'My job' }] });
    expect(JSON.stringify(json)).not.toMatch(/"password"|"token"|"accessToken"|Other job/);
  });
});

describe('contact form', () => {
  const input = { name: 'Asha', email: 'asha@example.test', topic: 'QUESTION', message: 'Can I practise in Marathi as well?' };
  it('saves the message, notifies support and limits repeats', async () => {
    expect((await call('/v1/contact', { body: { ...input, message: 'short' } })).status).toBe(400);
    expect((await call('/v1/contact', { body: input })).status).toBe(202);
    expect(await mailTo('support@example.test', 'Contact form')).toMatchObject({ replyTo: 'asha@example.test', text: expect.stringContaining('Marathi') });
    expect(await db.supportTicket.findFirst({ where: { email: input.email }, include: { messages: true } })).toMatchObject({ status: 'OPEN', messages: [{ internal: false }] });
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await call('/v1/contact', { body: input })).status);
    expect(statuses.at(-1)).toBe(429);
  });
});

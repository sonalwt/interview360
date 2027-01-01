import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { activeRole, base, call, db, linkIn, mailTo, member, profile, redis, register, signIn, useApi, WEB } from './harness.js';

useApi(15);

describe('registration and sign-in', () => {
  it('requires email verification, then signs in', async () => {
    const email = `${randomUUID()}@example.test`;
    expect((await register(email)).status).toBe(200);
    expect((await signIn(email)).status).toBe(403);

    const verified = await call(linkIn(await mailTo(email, 'Verify')));
    expect(verified.cookie).toContain('i360.session_token');
    expect((await call('/v1/me', { cookie: verified.cookie })).json).toMatchObject({ email, role: 'CANDIDATE', onboarded: false });
  });

  it('cannot be used to choose a privileged role', async () => {
    const email = `${randomUUID()}@example.test`;
    await register(email, { role: 'ADMIN' });
    expect((await db.user.findUnique({ where: { email } }))?.role ?? 'CANDIDATE').toBe('CANDIDATE');
  });

  it('does not reveal existing accounts', async () => {
    const { email } = await member();
    const again = await register(email);
    const fresh = await register(`${randomUUID()}@example.test`);
    expect(again.status).toBe(fresh.status);
    expect(Object.keys(again.json.user).sort()).toEqual(Object.keys(fresh.json.user).sort());
    await mailTo(email, 'already have');
  });

  it('resets a password and ends existing sessions', async () => {
    const { email, cookie } = await member();
    await call('/api/auth/request-password-reset', { body: { email, redirectTo: `${WEB}/reset-password` } });
    const redirect = await call(linkIn(await mailTo(email, 'Reset')));
    const token = new URL(redirect.headers.get('location')!).searchParams.get('token');
    expect((await call('/api/auth/reset-password', { body: { token, newPassword: 'another-long-password' } })).status).toBe(200);
    expect((await call('/v1/me', { cookie })).status).toBe(401);
    expect((await signIn(email)).status).toBe(401);
    expect((await signIn(email, 'another-long-password')).status).toBe(200);
  });

  it('limits password guessing even when the client spoofs its address', async () => {
    const { email } = await member();
    await redis.flushdb();
    const statuses = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        call('/api/auth/sign-in/email', {
          body: { email, password: 'wrong-password-1' },
          headers: { 'x-forwarded-for': `10.0.0.${i}`, 'x-i360-client-ip': `10.0.0.${i}` },
        }).then((r) => r.status),
      ),
    );
    expect(statuses.filter((s) => s === 429)).toHaveLength(7);
  });
});

describe('access control', () => {
  it('denies every private route to anonymous callers', async () => {
    const id = randomUUID();
    const routes: [string, string][] = [
      ['GET', '/v1/me'], ['PUT', '/v1/profile'], ['GET', '/v1/consents'], ['POST', '/v1/consents'],
      ['GET', '/v1/catalog/industries'], ['GET', `/v1/catalog/industries/${id}`], ['GET', '/v1/catalog/roles?q=dev'],
      ['POST', '/v1/catalog/custom-roles'], ['GET', '/v1/admin/catalog/custom-roles'], ['POST', `/v1/admin/catalog/custom-roles/${id}/review`],
      ['GET', '/v1/interviews/options'], ['GET', '/v1/interviews'], ['POST', '/v1/interviews'], ['GET', `/v1/interviews/${id}`], ['DELETE', `/v1/interviews/${id}`],
      ['POST', `/v1/interviews/${id}/start`], ['POST', `/v1/interviews/${id}/answers`], ['POST', `/v1/interviews/${id}/heartbeat`], ['POST', `/v1/interviews/${id}/end`],
      ['POST', `/v1/interviews/${id}/report/file`], ['GET', `/v1/interviews/${id}/report/file`], ['GET', `/v1/interviews/${id}/report/file/download`],
      ['GET', `/v1/interviews/${id}/report`], ['POST', `/v1/interviews/${id}/evaluate`],
      ['GET', '/v1/me/export'], ['POST', '/v1/me/deletion'],
      ['GET', '/v1/resumes'], ['POST', '/v1/resumes'], ['GET', `/v1/resumes/${id}`], ['PUT', `/v1/resumes/${id}`], ['DELETE', `/v1/resumes/${id}`],
      ['GET', '/v1/job-descriptions'], ['POST', '/v1/job-descriptions'], ['POST', '/v1/job-descriptions/upload'], ['GET', `/v1/job-descriptions/${id}`], ['DELETE', `/v1/job-descriptions/${id}`],
      ['GET', '/v1/interview-templates'], ['POST', '/v1/interview-templates'], ['DELETE', `/v1/interview-templates/${id}`],
    ];
    for (const [method, path] of routes) expect((await call(path, { method })).status, `${method} ${path}`).toBe(401);
  });

  it('applies suspension and role changes immediately', async () => {
    const admin = await member('ADMIN');
    expect((await call('/v1/admin/catalog/custom-roles', { cookie: admin.cookie })).status).toBe(200);
    await db.user.update({ where: { id: admin.id }, data: { role: 'CANDIDATE' } });
    expect((await call('/v1/admin/catalog/custom-roles', { cookie: admin.cookie })).status).toBe(403);
    await db.user.update({ where: { id: admin.id }, data: { suspendedAt: new Date() } });
    expect((await call('/v1/me', { cookie: admin.cookie })).status).toBe(403);
  });

  it('keeps support agents out of catalogue administration', async () => {
    const agent = await member('SUPPORT_AGENT');
    expect((await call('/v1/admin/catalog/custom-roles', { cookie: agent.cookie })).status).toBe(403);
  });

  it('rejects writes from other sites', async () => {
    const { cookie } = await member();
    const body = { type: 'TERMS', policyVersion: '1', granted: true };
    expect((await call('/v1/consents', { cookie, body, origin: 'https://evil.example' })).status).toBe(403);
    expect((await call('/v1/consents', { cookie, body, origin: null })).status).toBe(403);
    expect((await call('/v1/consents', { cookie, body })).status).toBe(201);
  });
});

describe('profile', () => {
  it('saves onboarding details for the signed-in user only', async () => {
    const [a, b, ids] = await Promise.all([member(), member(), activeRole()]);
    expect((await call('/v1/profile', { method: 'PUT', cookie: a.cookie, body: { ...profile(ids), userId: b.id } })).status).toBe(200);
    expect((await call('/v1/me', { cookie: a.cookie })).json).toMatchObject({ onboarded: true, profile: { interviewLanguage: 'MR' } });
    expect((await call('/v1/me', { cookie: b.cookie })).json).toMatchObject({ onboarded: false, profile: null });
  });

  it('explains invalid input', async () => {
    const { cookie } = await member();
    const ids = await activeRole();
    const save = (change: object) => call('/v1/profile', { method: 'PUT', cookie, body: { ...profile(ids), ...change } });
    const age = await save({ ageConfirmed: false });
    expect(age.status).toBe(400);
    expect(age.json.issues[0].path).toBe('ageConfirmed');
    expect((await save({ experienceMonths: 0, experienceLevel: 'DIRECTOR' })).json.issues[0].path).toBe('experienceLevel');
    expect((await save({ industryId: (await activeRole()).industryId })).status).toBe(400);
  });

  it('rejects malformed JSON without a server error', async () => {
    const { cookie } = await member();
    const response = await fetch(`${base}/v1/consents`, { method: 'POST', headers: { cookie, origin: WEB, 'content-type': 'application/json' }, body: '{bad' });
    expect(response.status).toBe(400);
  });
});

describe('custom roles', () => {
  const custom = (name: string) => ({ industryName: name, domainName: 'Field work', specialisationName: 'Surveys', roleName: 'Drone Surveyor' });

  it('stay private until approved, then appear for everyone', async () => {
    const [owner, other, manager] = await Promise.all([member(), member(), member('CONTENT_MANAGER')]);
    const name = `Drones ${randomUUID()}`;
    const created = await call('/v1/catalog/custom-roles', { cookie: owner.cookie, body: custom(name) });
    expect(created.status).toBe(201);
    const path = `/v1/catalog/industries/${created.json.industryId}`;
    expect((await call(path, { cookie: owner.cookie })).status).toBe(200);
    expect((await call(path, { cookie: other.cookie })).status).toBe(404);

    const ids = { industryId: created.json.industryId, specialisationId: created.json.specialisationId, jobRoleId: created.json.id };
    expect((await call('/v1/profile', { method: 'PUT', cookie: other.cookie, body: profile(ids) })).status).toBe(400);

    const review = `/v1/admin/catalog/custom-roles/${created.json.id}/review`;
    expect((await call(review, { cookie: owner.cookie, body: { approve: true } })).status).toBe(403);
    expect((await call(review, { cookie: manager.cookie, body: { approve: true } })).status).toBe(201);
    expect((await call(review, { cookie: manager.cookie, body: { approve: false } })).status).toBe(409);
    expect((await call(path, { cookie: other.cookie })).json.domains[0].specialisations[0].jobRoles[0].name).toBe('Drone Surveyor');
    expect(await db.auditLog.count({ where: { targetId: created.json.id, actorId: manager.id } })).toBe(1);
  });

  it('returns the same role when submitted twice at once', async () => {
    const { cookie } = await member();
    const body = custom(`Drones ${randomUUID()}`);
    const results = await Promise.all([1, 2, 3].map(() => call('/v1/catalog/custom-roles', { cookie, body })));
    expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(new Set(results.map((r) => r.json.id)).size).toBe(1);
  });

  it('lets two people propose the same name', async () => {
    const [a, b] = await Promise.all([member(), member()]);
    const body = custom(`Drones ${randomUUID()}`);
    const [first, second] = await Promise.all([a, b].map(({ cookie }) => call('/v1/catalog/custom-roles', { cookie, body })));
    expect([first!.status, second!.status]).toEqual([201, 201]);
    expect(first!.json.id).not.toBe(second!.json.id);
  });
});

it('reports readiness', async () => {
  expect((await call('/health/ready')).json).toEqual({ status: 'ok', checks: { database: true, redis: true } });
});

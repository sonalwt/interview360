import { ModelError, type ModelProvider, type ModelRequest } from '@interview360/ai';
import { AI_POLICY_VERSION } from '@interview360/contracts';
import { SimulatorProvider } from '@interview360/interview';
import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { beforeEach, describe, expect, it } from 'vitest';
import { activeRole, base, call, db, member, storage, useApi, worker } from './harness.js';

const script = new SimulatorProvider();
let before: (request: ModelRequest) => Promise<void> | void = () => {};
let requests: ModelRequest[] = [];
const provider: ModelProvider = {
  name: 'scripted', model: 'scripted', simulated: true,
  async complete(request) {
    requests.push(request);
    await before(request);
    return script.complete(request);
  },
};
useApi(13, [provider]);
beforeEach(() => {
  before = () => {};
  requests = [];
});

type Member = Awaited<ReturnType<typeof member>>;
async function candidate(): Promise<Member> {
  const user = await member();
  await call('/v1/consents', { cookie: user.cookie, body: { type: 'AI_PROCESSING', policyVersion: AI_POLICY_VERSION, granted: true } });
  return user;
}
async function weightedRole() {
  const { jobRoleId } = await activeRole();
  for (const [name, weight] of [['Patient safety', 60], ['Teamwork', 40]] as const) {
    const slug = `${name.toLowerCase().replace(' ', '-')}-${randomUUID()}`;
    const competency = await db.competency.create({ data: { slug, name, description: 'Description' } });
    await db.roleCompetency.create({ data: { jobRoleId, competencyId: competency.id, level: 'FRESHER', weight } });
  }
  return jobRoleId;
}
const config = (jobRoleId: string, change: object = {}) => ({
  jobRoleId, experienceMonths: 0, experienceLevel: 'FRESHER', mode: 'CHAT', type: 'HR', difficulty: 'ADAPTIVE', operatingMode: 'SIMULATION',
  style: 'FORMAL', language: 'EN', durationMinutes: 10, ...change,
});
async function started(change: object = {}) {
  const user = await candidate();
  const created = await call('/v1/interviews', { cookie: user.cookie, body: config(await weightedRole(), change) });
  expect(created.status).toBe(201);
  const path = `/v1/interviews/${created.json.id}`;
  const view = await call(`${path}/start`, { cookie: user.cookie, body: {} });
  expect(view.status).toBe(200);
  return { user, path, id: created.json.id as string, view: view.json };
}
const reply = (questionId: string, text = 'I would check the chart first.', clientId = randomUUID()) => ({ questionId, text, clientId });

describe('starting an interview', () => {
  it('needs consent to AI processing, and respects its withdrawal', async () => {
    const user = await member();
    const body = config(await weightedRole());
    expect((await call('/v1/interviews', { cookie: user.cookie, body })).json.code).toBe('CONSENT_REQUIRED');
    const consent = (granted: boolean) => call('/v1/consents', { cookie: user.cookie, body: { type: 'AI_PROCESSING', policyVersion: AI_POLICY_VERSION, granted } });
    await consent(true);
    expect((await call('/v1/interviews/options', { cookie: user.cookie })).json).toMatchObject({ consented: true, simulated: true, modes: ['CHAT'] });
    expect((await call('/v1/interviews', { cookie: user.cookie, body })).status).toBe(201);
    await consent(false);
    expect((await call('/v1/interviews', { cookie: user.cookie, body })).status).toBe(403);
  });

  it('refuses formats that are not built, and impossible combinations', async () => {
    const { cookie } = await candidate();
    const role = await weightedRole();
    const create = (change: object) => call('/v1/interviews', { cookie, body: config(role, change) });
    expect((await create({ mode: 'VIDEO' })).json.code).toBe('NOT_AVAILABLE');
    expect((await create({ type: 'LEADERSHIP' })).json.issues[0].path).toBe('type');
    expect((await create({ jobRoleId: randomUUID() })).status).toBe(400);
  });

  it('introduces itself, asks one question and marks the session as simulated', async () => {
    const { view, path, user } = await started();
    expect(view).toMatchObject({ status: 'IN_PROGRESS', simulated: true, round: { position: 0, total: 1, type: 'HR' } });
    expect(view.messages).toHaveLength(1);
    expect(view.messages[0].text).toContain('introduce yourself');
    const again = await call(`${path}/start`, { cookie: user.cookie, body: {} });
    expect(again.json.messages).toEqual(view.messages);
    expect(requests.filter((r) => r.task === 'interview.plan')).toHaveLength(1);
  });

  it('can be retried after the provider fails', async () => {
    const user = await candidate();
    const { json } = await call('/v1/interviews', { cookie: user.cookie, body: config(await weightedRole()) });
    before = () => { throw new ModelError('auth', 'down'); };
    const failed = await call(`/v1/interviews/${json.id}/start`, { cookie: user.cookie, body: {} });
    expect([failed.status, failed.json.code]).toEqual([503, 'INTERVIEWER_UNAVAILABLE']);
    before = () => {};
    expect((await call(`/v1/interviews/${json.id}/start`, { cookie: user.cookie, body: {} })).json.status).toBe('IN_PROGRESS');
  });

  it('interviews for a custom role without adding scripted competencies to the catalogue', async () => {
    const user = await candidate();
    const role = await call('/v1/catalog/custom-roles', { cookie: user.cookie, body: { industryName: `Drones ${randomUUID()}`, domainName: 'Field work', specialisationName: 'Surveys', roleName: 'Drone Surveyor' } });
    const { json } = await call('/v1/interviews', { cookie: user.cookie, body: config(role.json.id) });
    expect((await call(`/v1/interviews/${json.id}/start`, { cookie: user.cookie, body: {} })).json.status).toBe('IN_PROGRESS');
    expect(await db.roleCompetency.count({ where: { jobRoleId: role.json.id } })).toBe(0);
    const stranger = await candidate();
    expect((await call('/v1/interviews', { cookie: stranger.cookie, body: config(role.json.id) })).status).toBe(400);
  });
});

describe('answering', () => {
  it('runs to the end, then accepts nothing more', async () => {
    const { user, path, id, view } = await started({ operatingMode: 'PRACTICE' });
    let current = view;
    let turns = 0;
    while (current.status === 'IN_PROGRESS' && turns++ < 30) {
      const result = await call(`${path}/answers`, { cookie: user.cookie, body: reply(current.questionId) });
      expect(result.status).toBe(200);
      current = result.json;
    }
    expect(current).toMatchObject({ questionId: null, round: null });
    expect(['EVALUATING', 'COMPLETED']).toContain(current.status);
    expect(current.messages.map((m: { sequence: number }) => m.sequence)).toEqual(current.messages.map((_: unknown, i: number) => i));
    expect(current.messages.some((m: { feedback: string | null }) => m.feedback)).toBe(true);
    expect(current.messages.some((m: { hint: string | null }) => m.hint)).toBe(true);
    expect((await call(`${path}/answers`, { cookie: user.cookie, body: reply(view.questionId) })).status).toBe(409);
    expect(await db.interviewQuestion.count({ where: { round: { sessionId: id }, kind: 'FOLLOW_UP', parentId: { not: null } } })).toBeGreaterThan(0);
    await expect.poll(() => db.aiUsageLog.count({ where: { sessionId: id, userId: user.id } })).toBeGreaterThanOrEqual(turns + 1);
  });

  it('counts a repeated request once', async () => {
    const { user, path, view } = await started();
    const body = reply(view.questionId);
    const first = await call(`${path}/answers`, { cookie: user.cookie, body });
    const second = await call(`${path}/answers`, { cookie: user.cookie, body });
    expect(second.json.messages).toEqual(first.json.messages);
    expect(requests.filter((r) => r.task === 'interview.turn')).toHaveLength(1);
  });

  it('handles two answers at once without asking the model twice', async () => {
    const { user, path, view } = await started();
    before = () => new Promise((resolve) => setTimeout(resolve, 300));
    const results = await Promise.all([1, 2].map(() => call(`${path}/answers`, { cookie: user.cookie, body: reply(view.questionId) })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(requests.filter((r) => r.task === 'interview.turn')).toHaveLength(1);
  });

  it('keeps the interview unchanged when the provider fails, so the same answer can be sent again', async () => {
    const { user, path, view } = await started();
    const body = reply(view.questionId);
    before = () => { throw new ModelError('auth', 'down'); };
    expect((await call(`${path}/answers`, { cookie: user.cookie, body })).status).toBe(503);
    expect((await call(path, { cookie: user.cookie })).json.messages).toEqual(view.messages);
    before = () => {};
    expect((await call(`${path}/answers`, { cookie: user.cookie, body })).json.messages).toHaveLength(3);
  });

  it('discards an answer that is still being processed when the interview is ended', async () => {
    const { user, path, view } = await started();
    let release = () => {};
    const reached = new Promise<void>((arrived) => {
      before = () => new Promise((resolve) => { release = resolve; arrived(); });
    });
    const pending = call(`${path}/answers`, { cookie: user.cookie, body: reply(view.questionId) });
    await reached;
    expect((await call(`${path}/end`, { cookie: user.cookie, body: {} })).json.status).toBe('ABANDONED');
    release();
    expect((await pending).status).toBe(409);
    expect((await call(path, { cookie: user.cookie })).json.messages).toHaveLength(1);
  });

  it('removes the candidate\'s name and contact details before the model sees them', async () => {
    const { user, path, view } = await started();
    const text = 'I am Test Person, reach me on asha@example.com or +91 98765 43210.';
    const result = await call(`${path}/answers`, { cookie: user.cookie, body: reply(view.questionId, text) });
    const sent = JSON.stringify(requests.at(-1));
    for (const secret of ['Test Person', 'asha@example.com', '98765']) expect(sent).not.toContain(secret);
    expect(result.json.messages[1].text).toBe(text);
  });

  it('hides hints and feedback in simulation mode', async () => {
    const { user, path, view } = await started();
    const { json } = await call(`${path}/answers`, { cookie: user.cookie, body: reply(view.questionId) });
    expect(json.messages.every((m: { hint: unknown; feedback: unknown }) => m.hint === null && m.feedback === null)).toBe(true);
    expect(JSON.stringify(json)).not.toContain('relevance');
  });

  it('moves through the rounds of a multi-round interview', async () => {
    const { user, path, id, view } = await started({ type: 'MULTI_ROUND', durationMinutes: 30 });
    let current = view;
    const seen = new Set<string>();
    while (current.status === 'IN_PROGRESS') {
      seen.add(current.round.type);
      current = (await call(`${path}/answers`, { cookie: user.cookie, body: reply(current.questionId, 'word '.repeat(40)) })).json;
    }
    expect([...seen]).toEqual(['HR', 'TECHNICAL', 'SITUATIONAL']);
    expect(await db.interviewRound.count({ where: { sessionId: id, status: 'COMPLETED' } })).toBe(3);
  });
});

describe('time', () => {
  it('counts active time, but not time away', async () => {
    const { user, path, id } = await started();
    const away = (seconds: number) => db.interviewSession.update({ where: { id }, data: { lastActivityAt: new Date(Date.now() - seconds * 1000) } });
    const beat = async () => (await call(`${path}/heartbeat`, { cookie: user.cookie, body: {} })).json.elapsedSeconds as number;
    await away(15);
    const first = await beat();
    expect(first).toBeGreaterThanOrEqual(15);
    expect(first).toBeLessThan(18);
    await away(3600);
    expect((await beat()) - first).toBe(30);
  });

  it('closes the interview when time is up', async () => {
    const { user, path, id, view } = await started();
    await db.interviewSession.update({ where: { id }, data: { elapsedSeconds: 590 } });
    expect((await call(`${path}/answers`, { cookie: user.cookie, body: reply(view.questionId) })).json.questionId).toBeNull();
    expect((await call(`${path}/heartbeat`, { cookie: user.cookie, body: {} })).status).toBe(409);
  });
});

describe('ownership', () => {
  it('keeps interviews and saved setups private to their owner', async () => {
    const { path, view, user } = await started();
    const other = await candidate();
    const { cookie } = other;
    expect((await call(path, { cookie })).status).toBe(404);
    expect((await call(`${path}/start`, { cookie, body: {} })).status).toBe(404);
    expect((await call(`${path}/answers`, { cookie, body: reply(view.questionId) })).status).toBe(404);
    expect((await call(`${path}/heartbeat`, { cookie, body: {} })).status).toBe(409);
    expect((await call(`${path}/end`, { cookie, body: {} })).status).toBe(404);
    expect((await call(path, { cookie, method: 'DELETE' })).status).toBe(404);
    expect((await call(`${path}/evaluate`, { cookie, body: {} })).status).toBe(404);
    expect((await call('/v1/interviews', { cookie })).json.items).toEqual([]);
    expect((await call(path, { cookie: user.cookie })).json.status).toBe('IN_PROGRESS');

    const saved = await call('/v1/interview-templates', { cookie: user.cookie, body: { name: 'Mine', config: config(randomUUID()) } });
    expect((await call('/v1/interview-templates', { cookie })).json).toEqual([]);
    expect((await call(`/v1/interview-templates/${saved.json.id}`, { cookie, method: 'DELETE' })).status).toBe(404);
  });

  it('lists, pages and deletes the owner\'s interviews', async () => {
    const { user, path, id } = await started();
    const row = await db.interviewSession.findUniqueOrThrow({ where: { id }, select: { userId: true, roleTitle: true, industryName: true, experienceLevel: true, experienceMonths: true, mode: true, type: true, difficulty: true, operatingMode: true, durationMinutes: true } });
    for (let i = 0; i < 20; i++) await db.interviewSession.create({ data: row });
    const first = await call('/v1/interviews', { cookie: user.cookie });
    expect(first.json.items).toHaveLength(20);
    const second = await call(`/v1/interviews?cursor=${first.json.next}`, { cookie: user.cookie });
    expect(second.json.items.map((item: { id: string }) => item.id)).toEqual([id]);
    expect(second.json.next).toBeNull();
    expect((await call(path, { cookie: user.cookie, method: 'DELETE' })).status).toBe(204);
    expect(await db.transcriptEntry.count({ where: { sessionId: id } })).toBe(0);
  });

  it('replaces a saved setup with the same name', async () => {
    const { cookie } = await candidate();
    const save = (durationMinutes: number) => call('/v1/interview-templates', { cookie, body: { name: 'HR practice', config: config(randomUUID(), { durationMinutes }) } });
    await save(10);
    await save(20);
    const { json } = await call('/v1/interview-templates', { cookie });
    expect(json).toHaveLength(1);
    expect(json[0].config.durationMinutes).toBe(20);
  });
});

describe('assessment', () => {
  const status = (path: string, cookie: string) => async () => (await call(path, { cookie })).json.status;
  const finish = async () => {
    const session = await started();
    const { cookie } = session.user;
    await call(`${session.path}/answers`, { cookie, body: reply(session.view.questionId, 'I am a nursing graduate.') });
    const { questionId } = (await call(session.path, { cookie })).json;
    await call(`${session.path}/answers`, { cookie, body: reply(questionId) });
    return { ...session, cookie };
  };

  it('produces a private report after the interview ends', async () => {
    const { path, cookie, id } = await finish();
    expect((await call(`${path}/report`, { cookie })).status).toBe(404);
    expect((await call(`${path}/end`, { cookie, body: {} })).status).toBe(200);
    await expect.poll(status(path, cookie), { timeout: 10_000 }).toBe('COMPLETED');
    const { json } = await call(`${path}/report`, { cookie });
    expect(json).toMatchObject({ simulated: true, overallScore: 50, confidence: 'LOW' });
    expect(json.questions.map((q: { answer: string; score: number | null }) => [q.answer, q.score])).toEqual([['I am a nursing graduate.', null], ['I would check the chart first.', 50]]);
    expect(json.competencies.map((c: { score: number | null }) => c.score).sort()).toEqual([50, null]);
    const other = await candidate();
    expect((await call(`${path}/report`, { cookie: other.cookie })).status).toBe(404);
    expect(await db.interviewEvaluation.count({ where: { sessionId: id } })).toBe(1);
  });

  it('prepares a private PDF that disappears with the interview', async () => {
    const { path, cookie } = await finish();
    const file = `${path}/report/file`;
    const ask = (as: string, locale = 'mr') => call(file, { cookie: as, body: { locale } });
    expect((await ask(cookie)).status).toBe(404);
    await call(`${path}/end`, { cookie, body: {} });
    await expect.poll(status(path, cookie), { timeout: 10_000 }).toBe('COMPLETED');
    expect((await ask(cookie, 'xx')).status).toBe(400);
    expect((await ask(cookie)).status).toBe(202);
    await expect.poll(async () => (await call(file, { cookie })).json.status, { timeout: 40_000 }).toBe('READY');
    const other = await candidate();
    for (const url of [file, `${file}/download`]) expect((await call(url, { cookie: other.cookie })).status).toBe(404);
    expect((await ask(other.cookie)).status).toBe(404);
    const download = await fetch(`${base}${file}/download`, { headers: { cookie } });
    expect(download.headers.get('content-type')).toBe('application/pdf');
    expect(download.headers.get('content-disposition')).toMatch(/^attachment; filename="interview-report-[\d-]+\.pdf"$/);
    expect(Buffer.from(await download.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-');
    expect(await readdir(storage)).toHaveLength(1);
    await call(path, { method: 'DELETE', cookie });
    expect(await readdir(storage)).toHaveLength(0);
  }, 60_000);

  it('shows a failure and can be tried again', async () => {
    const { path, cookie, id } = await finish();
    await db.interviewSession.update({ where: { id }, data: { simulated: false } });
    await call(`${path}/end`, { cookie, body: {} });
    await expect.poll(status(path, cookie), { timeout: 10_000 }).toBe('FAILED');
    await db.interviewSession.update({ where: { id }, data: { simulated: true } });
    await call(`${path}/evaluate`, { cookie, body: {} });
    await expect.poll(status(path, cookie), { timeout: 10_000 }).toBe('COMPLETED');
  });

  it('closes interviews nobody returned to, and recovers a lost job', async () => {
    const [left, untouched, lost, recent] = [await finish(), await started(), await finish(), await finish()];
    const old = new Date(Date.now() - 25 * 60 * 60_000);
    await db.interviewSession.updateMany({ where: { id: { in: [left.id, untouched.id] } }, data: { lastActivityAt: old } });
    await db.$executeRaw`UPDATE "interview_sessions" SET "status" = 'EVALUATING', "updatedAt" = ${old} WHERE "id" = ${lost.id}::uuid`;
    await worker.sweep({});
    await expect.poll(status(left.path, left.cookie), { timeout: 10_000 }).toBe('COMPLETED');
    await expect.poll(status(lost.path, lost.cookie), { timeout: 10_000 }).toBe('COMPLETED');
    expect(await status(untouched.path, untouched.user.cookie)()).toBe('ABANDONED');
    expect(await status(recent.path, recent.cookie)()).toBe('IN_PROGRESS');
  });
});

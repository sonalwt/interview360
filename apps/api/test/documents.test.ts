import type { ModelProvider, ModelRequest } from '@interview360/ai';
import { AI_POLICY_VERSION } from '@interview360/contracts';
import { SimulatorProvider } from '@interview360/interview';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, utimes, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { detectKind, extractDocument } from '../src/documents/extract.js';
import { FileStore } from '../src/documents/file-store.js';
import { clamScanner } from '../src/documents/scanner.js';
import { docx, pdf } from './files.js';
import { activeRole, base, call, db, member, storage, useApi, WEB, worker } from './harness.js';

const VIRUS = 'TEST-VIRUS-MARKER';
let scannerReply: string | null = null;
const scanned = createServer((socket) => {
  const parts: Buffer[] = [];
  socket.on('error', () => undefined);
  socket.on('data', (data) => {
    parts.push(data);
    const all = Buffer.concat(parts);
    if (all.length < 14 || all.length < 10 + 4 + all.readUInt32BE(10) + 4) return;
    socket.end(scannerReply ?? (all.includes(VIRUS) ? 'stream: Test.Virus FOUND\0' : 'stream: OK\0'));
  });
});
await new Promise<void>((resolve) => { scanned.listen(0, '127.0.0.1', resolve); });
const scannerPort = (scanned.address() as { port: number }).port;
afterAll(() => { scanned.close(); });

const script = new SimulatorProvider();
let requests: ModelRequest[] = [];
const provider: ModelProvider = {
  name: 'scripted', model: 'scripted', simulated: true,
  complete(request) {
    requests.push(request);
    return script.complete(request);
  },
};
useApi(11, [provider], { CLAMAV_HOST: '127.0.0.1', CLAMAV_PORT: String(scannerPort) });
beforeEach(() => {
  requests = [];
  scannerReply = null;
});

const LINES = ['Asha Kulkarni', 'asha@example.test  +91 98765 43210', 'Education: BSc Nursing, Pune University, 2024', 'Skills: Patient care, First aid, Excel'];
async function candidate() {
  const user = await member();
  await call('/v1/consents', { cookie: user.cookie, body: { type: 'AI_PROCESSING', policyVersion: AI_POLICY_VERSION, granted: true } });
  return user;
}
type User = Awaited<ReturnType<typeof candidate>>;
async function upload(user: User, content: Buffer, { path = '/v1/resumes', name = 'resume.pdf', fields = {} as Record<string, string> } = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  form.set('file', new Blob([new Uint8Array(content)]), name);
  const response = await fetch(base + path, { method: 'POST', headers: { cookie: user.cookie, origin: WEB }, body: form });
  return { status: response.status, json: (await response.json()) as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
}
const settled = (user: User, path: string) => vi.waitFor(async () => {
  const { json } = await call(path, { cookie: user.cookie });
  expect(['READY', 'FAILED']).toContain(json.status);
  return json;
}, { timeout: 12_000, interval: 100 });
async function readyResume(user: User) {
  const { json } = await upload(user, pdf(LINES));
  return settled(user, `/v1/resumes/${json.id}`);
}

describe('reading files', () => {
  it('reads PDF and DOCX text', async () => {
    for (const content of [pdf(LINES), docx(LINES)]) {
      const text = await extractDocument(content, detectKind(content)!);
      expect(text).toContain('Pune University');
      expect(text).toContain('First aid');
    }
  });
  it('recognises files by content, and refuses archives that unpack too large', () => {
    expect(detectKind(Buffer.from('MZ'.padEnd(200, 'x')))).toBeNull();
    expect(detectKind(docx(LINES, 40 * 1024 * 1024))).toBeNull();
    expect(detectKind(Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(200)]))).toBeNull();
  });
  it('fails on damaged files instead of hanging', async () => {
    await expect(extractDocument(Buffer.from('%PDF-1.4 broken'.padEnd(300, 'x')), 'pdf')).rejects.toThrow();
  });
});

describe('storage and scanning', () => {
  it('encrypts files, detects tampering and rejects paths', async () => {
    const store = new FileStore(storage, 's'.repeat(64));
    const [id, other] = [randomUUID(), randomUUID()];
    await store.write(id, Buffer.from('private words'));
    expect((await readFile(join(storage, id))).includes('private')).toBe(false);
    expect((await store.read(id))?.toString()).toBe('private words');
    await writeFile(join(storage, other), await readFile(join(storage, id)));
    await expect(store.read(other)).rejects.toThrow();
    await expect(store.write('../escape', Buffer.from('x'))).rejects.toThrow();
    await Promise.all([store.remove(id), store.remove(other)]);
    expect(await store.read(id)).toBeNull();
  });
  it('treats an unclear scanner answer as an error', async () => {
    scannerReply = 'INSTREAM size limit exceeded. ERROR\0';
    await expect(clamScanner('127.0.0.1', scannerPort)(Buffer.from('x'))).rejects.toThrow();
  });
});

describe('resumes', () => {
  it('needs consent before anything is stored', async () => {
    const user = await member();
    expect((await upload(user, pdf(LINES))).json.code).toBe('CONSENT_REQUIRED');
    expect(await db.resume.count({ where: { userId: user.id } })).toBe(0);
  });

  it('extracts data without sending contact details, then deletes the file', async () => {
    const user = await candidate();
    await db.user.update({ where: { id: user.id }, data: { name: 'Asha Kulkarni' } });
    const resume = await readyResume(user);
    expect(resume).toMatchObject({ status: 'READY', confirmed: false, fileName: 'resume.pdf', data: { skills: ['Patient care', 'First aid', 'Excel'] } });
    const sent = JSON.stringify(requests);
    expect(sent).toContain('Pune University');
    for (const secret of ['Kulkarni', 'asha@example.test', '98765']) expect(sent).not.toContain(secret);
    await vi.waitFor(async () => expect(await readdir(storage)).not.toContain(resume.id));
    expect((await db.resume.findUniqueOrThrow({ where: { id: resume.id } })).scanStatus).toBe('CLEAN');
  });

  it('reports infected, scanned and damaged files, and keeps none of them', async () => {
    const user = await candidate();
    const cases: [Buffer, string][] = [[pdf([...LINES, VIRUS]), 'INFECTED'], [pdf(['x']), 'NO_TEXT'], [Buffer.from('%PDF-1.4 broken'.padEnd(300, 'x')), 'UNREADABLE']];
    for (const [content, error] of cases) {
      const { json } = await upload(user, content);
      expect(await settled(user, `/v1/resumes/${json.id}`)).toMatchObject({ status: 'FAILED', error, data: null });
      await vi.waitFor(async () => expect(await readdir(storage)).not.toContain(json.id));
    }
    expect(requests).toHaveLength(0);
  });

  it('refuses other file types, empty requests and files over 5 MB', async () => {
    const user = await candidate();
    expect((await upload(user, Buffer.from('plain text '.repeat(50)), { name: 'resume.pdf' })).json.code).toBe('WRONG_TYPE');
    expect((await call('/v1/resumes', { method: 'POST', cookie: user.cookie })).json.code).toBe('NO_FILE');
    expect((await upload(user, Buffer.concat([pdf(LINES), Buffer.alloc(5 * 1024 * 1024)]))).status).toBe(413);
  });

  it('saves corrections as the confirmed version', async () => {
    const user = await candidate();
    const { id, data } = await readyResume(user);
    const saved = await call(`/v1/resumes/${id}`, { method: 'PUT', cookie: user.cookie, body: { ...data, skills: ['Patient care'] } });
    expect(saved.json).toMatchObject({ confirmed: true, data: { skills: ['Patient care'] } });
    expect(await db.resumeExtraction.count({ where: { resumeId: id } })).toBe(1);
    expect((await call(`/v1/resumes/${id}`, { method: 'PUT', cookie: user.cookie, body: { skills: 'x' } })).status).toBe(400);
  });

  it('keeps every document private to its owner', async () => {
    const [owner, other] = await Promise.all([candidate(), candidate()]);
    const { id, data } = await readyResume(owner);
    const job = await call('/v1/job-descriptions', { cookie: owner.cookie, body: { title: 'Staff nurse', text: JOB } });
    for (const path of [`/v1/resumes/${id}`, `/v1/job-descriptions/${job.json.id}`]) {
      expect((await call(path, { cookie: other.cookie })).status).toBe(404);
      expect((await call(path, { method: 'DELETE', cookie: other.cookie })).status).toBe(404);
    }
    expect((await call(`/v1/resumes/${id}`, { method: 'PUT', cookie: other.cookie, body: data })).status).toBe(404);
    expect((await call('/v1/resumes', { cookie: other.cookie })).json).toEqual([]);
    expect((await call('/v1/job-descriptions', { cookie: other.cookie })).json).toEqual([]);
    expect((await call(`/v1/resumes/${id}`, { method: 'DELETE', cookie: owner.cookie })).status).toBe(204);
  });

  it('picks up lost documents and removes forgotten files', async () => {
    const user = await candidate();
    const id = randomUUID();
    await new FileStore(storage, 't'.repeat(64)).write(id, pdf(LINES));
    await db.resume.create({ data: { id, userId: user.id, fileName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 1, sha256: 'x', storageKey: id } });
    await db.$executeRaw`UPDATE "resumes" SET "updatedAt" = now() - interval '1 hour' WHERE "id" = ${id}::uuid`;
    const forgotten = join(storage, randomUUID());
    await mkdir(storage, { recursive: true });
    await writeFile(forgotten, 'x');
    await utimes(forgotten, new Date(0), new Date(0));
    await worker.sweep({});
    expect(await settled(user, `/v1/resumes/${id}`)).toMatchObject({ status: 'READY' });
    await expect(readFile(forgotten)).rejects.toThrow();
  });
});

const JOB = 'We need a staff nurse for a busy ward in Pune, working in rotating shifts with a team of ten.\nSkills: Patient care, Wound dressing';
describe('job descriptions', () => {
  it('shows which required skills the candidate has already stated', async () => {
    const user = await candidate();
    const { json } = await call('/v1/job-descriptions', { cookie: user.cookie, body: { title: 'Staff nurse', company: 'City Hospital', text: JOB } });
    const path = `/v1/job-descriptions/${json.id}`;
    expect(await settled(user, path)).toMatchObject({ status: 'READY', company: 'City Hospital', match: { found: [], missing: ['Patient care', 'Wound dressing'] } });
    const { id, data } = await readyResume(user);
    expect((await call(path, { cookie: user.cookie })).json.match.found).toEqual([]);
    await call(`/v1/resumes/${id}`, { method: 'PUT', cookie: user.cookie, body: data });
    expect((await call(path, { cookie: user.cookie })).json.match).toEqual({ found: ['Patient care'], missing: ['Wound dressing'] });
  });
  it('reads an uploaded DOCX', async () => {
    const user = await candidate();
    const { status, json } = await upload(user, docx(JOB.split('\n')), { path: '/v1/job-descriptions/upload', name: 'job.docx', fields: { title: 'Staff nurse' } });
    expect(status).toBe(201);
    expect((await settled(user, `/v1/job-descriptions/${json.id}`)).data.requiredSkills).toEqual(['Patient care', 'Wound dressing']);
  });
});

describe('documents in interviews', () => {
  it('uses only the owner\'s confirmed resume and a ready job description', async () => {
    const [user, other] = await Promise.all([candidate(), candidate()]);
    const { jobRoleId } = await activeRole();
    const competency = await db.competency.create({ data: { slug: randomUUID(), name: 'Patient safety', description: 'Description' } });
    await db.roleCompetency.create({ data: { jobRoleId, competencyId: competency.id, level: 'FRESHER', weight: 100 } });
    const resume = await readyResume(user);
    const job = await call('/v1/job-descriptions', { cookie: user.cookie, body: { title: 'Staff nurse', text: JOB } });
    await settled(user, `/v1/job-descriptions/${job.json.id}`);
    const create = (as: User) => call('/v1/interviews', { cookie: as.cookie, body: {
      jobRoleId, experienceMonths: 0, experienceLevel: 'FRESHER', mode: 'CHAT', type: 'HR', difficulty: 'ADAPTIVE', operatingMode: 'SIMULATION',
      style: 'FORMAL', language: 'EN', durationMinutes: 10, resumeId: resume.id, jobDescriptionId: job.json.id,
    } });
    expect((await create(user)).json.code).toBe('NOT_CONFIRMED');
    await call(`/v1/resumes/${resume.id}`, { method: 'PUT', cookie: user.cookie, body: { ...resume.data, projects: [{ name: 'Ward audit', description: '' }] } });
    expect((await create(other)).json.code).toBe('NOT_CONFIRMED');
    const created = await create(user);
    expect(created.status).toBe(201);
    requests = [];
    expect((await call(`/v1/interviews/${created.json.id}/start`, { cookie: user.cookie, body: {} })).status).toBe(200);
    const sent = JSON.stringify(requests);
    expect(sent).toContain('Ward audit');
    expect(sent).toContain('Wound dressing');
  });
});

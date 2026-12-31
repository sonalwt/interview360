import { type DocumentError, JobDescriptionData, type JobDescriptionInput, type JobDescriptionView, type ResumeData, type ResumeView } from '@interview360/contracts';
import type { Prisma, PrismaClient } from '@interview360/db';
import { matchSkills } from '@interview360/interview';
import { BadRequestException, ConflictException, ForbiddenException, HttpException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { hasAiConsent } from '../common/consent.js';
import type { RateLimiter } from '../common/rate-limiter.js';
import type { JobQueue } from '../jobs/queue.js';
import { DB, FILES, JOBS, LIMITER } from '../tokens.js';
import type { DocumentKind } from './document.processor.js';
import { detectKind } from './extract.js';
import type { FileStore } from './file-store.js';

export interface Upload { originalname: string; buffer: Buffer; size: number }
const MAX_DOCUMENTS = 10;
const mimeTypes = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' } as const;
const withLatest = { extractions: { orderBy: { version: 'desc' }, take: 1 } } as const;

@Injectable()
export class DocumentService {
  private readonly logger = new Logger('Documents');

  constructor(
    @Inject(DB) private readonly db: PrismaClient,
    @Inject(LIMITER) private readonly limiter: RateLimiter,
    @Inject(FILES) private readonly files: FileStore,
    @Inject(JOBS) private readonly jobs: JobQueue,
  ) {}

  async resumes(userId: string): Promise<ResumeView[]> {
    return (await this.db.resume.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, include: withLatest })).map(toResume);
  }

  async resume(userId: string, id: string): Promise<ResumeView> {
    const row = await this.db.resume.findFirst({ where: { id, userId }, include: withLatest });
    if (!row) throw new NotFoundException('Resume not found.');
    return toResume(row);
  }

  async addResume(userId: string, upload: Upload | undefined): Promise<ResumeView> {
    const { file, kind } = await this.accept(userId, upload, () => this.db.resume.count({ where: { userId } }));
    const id = randomUUID();
    await this.files.write(id, file.buffer);
    await this.db.resume.create({
      data: { id, userId, fileName: safeName(file.originalname), mimeType: mimeTypes[kind], sizeBytes: file.size, sha256: createHash('sha256').update(file.buffer).digest('hex'), storageKey: id },
    }).catch(async (error: unknown) => {
      await this.files.remove(id);
      throw error;
    });
    await this.request('resume', id);
    return this.resume(userId, id);
  }

  /** Saves the candidate's corrected version. Only a confirmed version is used in interviews. */
  async confirm(userId: string, id: string, data: ResumeData): Promise<ResumeView> {
    await this.db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "resumes" WHERE "id" = ${id}::uuid AND "userId" = ${userId} AND "status" = 'READY' FOR UPDATE`;
      if (rows.length === 0) throw new NotFoundException('Resume not found.');
      const latest = await tx.resumeExtraction.findFirst({ where: { resumeId: id }, orderBy: { version: 'desc' }, select: { version: true } });
      const version = (latest?.version ?? 0) + 1;
      await tx.resumeExtraction.create({ data: { resumeId: id, version, data, confirmedAt: new Date() } });
      await tx.resumeExtraction.deleteMany({ where: { resumeId: id, version: { lt: version } } });
    });
    return this.resume(userId, id);
  }

  async removeResume(userId: string, id: string) {
    const { count } = await this.db.resume.deleteMany({ where: { id, userId } });
    if (count === 0) throw new NotFoundException('Resume not found.');
    await this.files.remove(id);
  }

  async jobDescriptions(userId: string): Promise<JobDescriptionView[]> {
    const [rows, background] = await Promise.all([this.db.jobDescription.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }), this.background(userId)]);
    return rows.map((row) => toJob(row, background));
  }

  async jobDescription(userId: string, id: string): Promise<JobDescriptionView> {
    const row = await this.db.jobDescription.findFirst({ where: { id, userId } });
    if (!row) throw new NotFoundException('Job description not found.');
    return toJob(row, await this.background(userId));
  }

  async addJobText(userId: string, input: JobDescriptionInput): Promise<JobDescriptionView> {
    await this.allow(userId, () => this.db.jobDescription.count({ where: { userId } }));
    const { id } = await this.db.jobDescription.create({ data: { userId, title: input.title, company: input.company || null, text: input.text }, select: { id: true } });
    await this.request('job', id);
    return this.jobDescription(userId, id);
  }

  async addJobFile(userId: string, details: Pick<JobDescriptionInput, 'title' | 'company'>, upload: Upload | undefined): Promise<JobDescriptionView> {
    const { file } = await this.accept(userId, upload, () => this.db.jobDescription.count({ where: { userId } }));
    const id = randomUUID();
    await this.files.write(id, file.buffer);
    await this.db.jobDescription.create({ data: { id, userId, title: details.title, company: details.company || null, text: '' } }).catch(async (error: unknown) => {
      await this.files.remove(id);
      throw error;
    });
    await this.request('job', id);
    return this.jobDescription(userId, id);
  }

  async removeJob(userId: string, id: string) {
    const { count } = await this.db.jobDescription.deleteMany({ where: { id, userId } });
    if (count === 0) throw new NotFoundException('Job description not found.');
    await this.files.remove(id);
  }

  private async allow(userId: string, count: () => Promise<number>) {
    if (!(await hasAiConsent(this.db, userId))) throw new ForbiddenException({ code: 'CONSENT_REQUIRED', message: 'Please agree to AI processing first.' });
    if ((await count()) >= MAX_DOCUMENTS) throw new ConflictException({ code: 'LIMIT', message: `You can keep up to ${MAX_DOCUMENTS}. Please delete one first.` });
    const limit = await this.limiter.consume(`document:${userId}`, { window: 3600, max: 15 });
    if (!limit.allowed) throw new HttpException('Too many documents. Please try again later.', 429);
  }

  private async accept(userId: string, upload: Upload | undefined, count: () => Promise<number>) {
    if (!upload || upload.size < 100) throw new BadRequestException({ code: 'NO_FILE', message: 'Please choose a PDF or DOCX file.' });
    const kind = detectKind(upload.buffer);
    if (!kind) throw new BadRequestException({ code: 'WRONG_TYPE', message: 'Please use a PDF or DOCX file.' });
    await this.allow(userId, count);
    return { file: upload, kind };
  }

  private async request(kind: DocumentKind, id: string) {
    await this.jobs.document(kind, id).catch((error: unknown) => this.logger.error('Document could not be queued', error instanceof Error ? error.stack : undefined));
  }

  /** The candidate's own statements about their skills: the profile and every confirmed resume. */
  private async background(userId: string): Promise<string> {
    const [profile, extractions] = await Promise.all([
      this.db.userProfile.findUnique({ where: { userId }, select: { skills: true, responsibilities: true } }),
      this.db.resumeExtraction.findMany({ where: { resume: { userId }, confirmedAt: { not: null } }, select: { data: true } }),
    ]);
    return words([profile, extractions]).join('\n');
  }
}

const words = (value: unknown): string[] => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(words) : []);

// Control characters and path separators are removed because the name is shown back to people.
const safeName = (name: string) => Buffer.from(name, 'latin1').toString('utf8').replace(/[\p{C}\\/]/gu, '').trim().slice(-120) || 'resume';

function toResume({ id, fileName, status, errorCode, createdAt, extractions }: Prisma.ResumeGetPayload<{ include: typeof withLatest }>): ResumeView {
  const latest = extractions[0];
  return { id, fileName, status, error: errorCode as DocumentError | null, createdAt: createdAt.toISOString(), confirmed: Boolean(latest?.confirmedAt), data: (latest?.data as ResumeData | undefined) ?? null };
}
function toJob({ id, title, company, status, errorCode, createdAt, analysis }: Prisma.JobDescriptionGetPayload<object>, background: string): JobDescriptionView {
  const data = JobDescriptionData.safeParse(analysis).data ?? null;
  return { id, title, company, status, error: errorCode as DocumentError | null, createdAt: createdAt.toISOString(), data, match: data ? matchSkills(data.requiredSkills, background) : null };
}

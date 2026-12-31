import type { ReportFile, UiLocale } from '@interview360/contracts';
import type { PrismaClient } from '@interview360/db';
import { HttpException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { RateLimiter } from '../common/rate-limiter.js';
import type { FileStore } from '../documents/file-store.js';
import type { JobQueue } from '../jobs/queue.js';
import { DB, FILES, JOBS, LIMITER } from '../tokens.js';

const GIVE_UP_MS = 5 * 60_000;

/** Prepares report files on request. They are encrypted on disk and removed after a day. */
@Injectable()
export class ReportService {
  private readonly logger = new Logger('Reports');

  constructor(
    @Inject(DB) private readonly db: PrismaClient,
    @Inject(LIMITER) private readonly limiter: RateLimiter,
    @Inject(FILES) private readonly files: FileStore,
    @Inject(JOBS) private readonly jobs: JobQueue,
  ) {}

  private find = (userId: string, sessionId: string) => this.db.feedbackReport.findFirst({ where: { evaluation: { sessionId, session: { userId } } } });

  async request(userId: string, sessionId: string, locale: UiLocale): Promise<ReportFile> {
    const evaluation = await this.db.interviewEvaluation.findFirst({ where: { sessionId, session: { userId } }, select: { id: true } });
    if (!evaluation) throw new NotFoundException('There is no report for this interview.');
    const limit = await this.limiter.consume(`report-file:${userId}`, { window: 3600, max: 20 });
    if (!limit.allowed) throw new HttpException('Too many downloads. Please try again later.', 429);
    await this.discard(userId, sessionId);
    const storageKey = randomUUID();
    await this.db.feedbackReport.upsert({ where: { evaluationId: evaluation.id }, create: { evaluationId: evaluation.id, storageKey }, update: { storageKey, status: 'PENDING' } });
    try {
      await this.jobs.report(storageKey, locale);
    } catch (error) {
      this.logger.error('Report file could not be queued', error instanceof Error ? error.stack : undefined);
      await this.db.feedbackReport.updateMany({ where: { storageKey }, data: { status: 'FAILED' } });
    }
    return this.status(userId, sessionId);
  }

  async status(userId: string, sessionId: string): Promise<ReportFile> {
    const file = await this.find(userId, sessionId);
    if (!file) throw new NotFoundException('This file was not requested.');
    const lost = (file.status === 'PENDING' || file.status === 'PROCESSING') && file.updatedAt.getTime() < Date.now() - GIVE_UP_MS;
    return { status: lost ? 'FAILED' : file.status };
  }

  async download(userId: string, sessionId: string): Promise<{ content: Buffer; name: string }> {
    const file = await this.find(userId, sessionId);
    const content = file?.status === 'READY' && file.storageKey ? await this.files.read(file.storageKey) : null;
    if (!file || !content) throw new NotFoundException('This file is no longer available. Please request it again.');
    return { content, name: `interview-report-${file.createdAt.toISOString().slice(0, 10)}.pdf` };
  }

  async discard(userId: string, sessionId: string): Promise<void> {
    const file = await this.find(userId, sessionId);
    if (file?.storageKey) await this.files.remove(file.storageKey);
  }
}

import { redact } from '@interview360/ai';
import type { DocumentError } from '@interview360/contracts';
import type { PrismaClient } from '@interview360/db';
import { DOCUMENT_VERSION, readJobDescription, readResume } from '@interview360/interview';
import type { AiService } from '../ai/ai.service.js';
import { detectKind, extractDocument } from './extract.js';
import type { FileStore } from './file-store.js';
import type { Scan } from './scanner.js';

export type DocumentKind = 'resume' | 'job';
class Rejected extends Error {
  constructor(readonly code: DocumentError) {
    super(code);
  }
}
const STUCK_MS = 15 * 60_000;
const waiting = { in: ['PENDING' as const, 'PROCESSING' as const] };

/** Used by the worker. Turns uploads into data the candidate can check, then deletes the file. */
export class DocumentProcessor {
  constructor(private readonly db: PrismaClient, private readonly ai: AiService, private readonly files: FileStore, private readonly scan: Scan | null) {}

  async run(kind: DocumentKind, id: string): Promise<void> {
    try {
      await (kind === 'resume' ? this.resume(id) : this.job(id));
    } catch (error) {
      if (!(error instanceof Rejected)) throw error;
      await this.fail(kind, id, error.code);
      return;
    }
    await this.files.remove(id);
  }

  async fail(kind: DocumentKind, id: string, errorCode: DocumentError = 'UNAVAILABLE'): Promise<void> {
    const update = { where: { id, status: waiting }, data: { status: 'FAILED' as const, errorCode } };
    if (kind === 'resume') await this.db.resume.updateMany({ ...update, data: { ...update.data, ...(errorCode === 'INFECTED' ? { scanStatus: 'INFECTED' as const } : {}) } });
    else await this.db.jobDescription.updateMany(update);
    await this.files.remove(id);
  }

  private async text(id: string): Promise<string> {
    const content = await this.files.read(id);
    if (!content) throw new Rejected('UNREADABLE');
    if (this.scan && (await this.scan(content)) === 'INFECTED') throw new Rejected('INFECTED');
    const kind = detectKind(content);
    if (!kind) throw new Rejected('UNREADABLE');
    const text = await extractDocument(content, kind).catch(() => {
      throw new Rejected('UNREADABLE');
    });
    // Scanned pages hold pictures of text, not text.
    if (text.replace(/\s/g, '').length < 40) throw new Rejected('NO_TEXT');
    return text;
  }

  private async resume(id: string) {
    const { count } = await this.db.resume.updateMany({ where: { id, status: waiting }, data: { status: 'PROCESSING' } });
    if (count === 0) return;
    const { userId, user } = await this.db.resume.findUniqueOrThrow({ where: { id }, select: { userId: true, user: { select: { name: true } } } });
    const text = await this.text(id);
    const { value } = await readResume(this.ai.runner(userId, null, DOCUMENT_VERSION), redact(text, [user.name]));
    await this.db.$transaction(async (tx) => {
      const saved = await tx.resume.updateMany({ where: { id, status: 'PROCESSING' }, data: { status: 'READY', errorCode: null, scanStatus: this.scan ? 'CLEAN' : 'SKIPPED_DEV' } });
      if (saved.count > 0) await tx.resumeExtraction.create({ data: { resumeId: id, version: 1, data: value } });
    });
  }

  private async job(id: string) {
    const { count } = await this.db.jobDescription.updateMany({ where: { id, status: waiting }, data: { status: 'PROCESSING' } });
    if (count === 0) return;
    const row = await this.db.jobDescription.findUniqueOrThrow({ where: { id }, select: { userId: true, text: true, user: { select: { name: true } } } });
    const text = row.text || (await this.text(id)).slice(0, 30_000);
    const { value } = await readJobDescription(this.ai.runner(row.userId, null, DOCUMENT_VERSION), redact(text, [row.user.name]));
    await this.db.jobDescription.updateMany({ where: { id, status: 'PROCESSING' }, data: { status: 'READY', errorCode: null, text, analysis: value } });
  }

  /** Clears forgotten files and returns documents whose job was lost. */
  async sweep(now = new Date()): Promise<[DocumentKind, string][]> {
    await this.files.removeOlderThan(new Date(now.getTime() - 24 * 60 * 60_000));
    const stuck = { where: { status: waiting, updatedAt: { lt: new Date(now.getTime() - STUCK_MS) } }, select: { id: true }, take: 200 };
    const [resumes, jobs] = await Promise.all([this.db.resume.findMany(stuck), this.db.jobDescription.findMany(stuck)]);
    return [...resumes.map(({ id }): [DocumentKind, string] => ['resume', id]), ...jobs.map(({ id }): [DocumentKind, string] => ['job', id])];
  }
}

import type { AppConfig } from '@interview360/config';
import type { ContactInput } from '@interview360/contracts';
import type { Prisma, PrismaClient } from '@interview360/db';
import { BadRequestException, ConflictException, HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import type { CurrentUser } from '../common/access.js';
import type { RateLimiter } from '../common/rate-limiter.js';
import type { FileStore } from '../documents/file-store.js';
import type { SendMail } from '../mailer.js';
import { CONFIG, DB, FILES, LIMITER, MAIL } from '../tokens.js';

const LINK_MS = 30 * 60_000;
const HOUR = 3600;

@Injectable()
export class AccountService {
  private readonly logger = new Logger('Account');
  private readonly key: Buffer;

  constructor(
    @Inject(DB) private readonly db: PrismaClient,
    @Inject(LIMITER) private readonly limiter: RateLimiter,
    @Inject(FILES) private readonly files: FileStore,
    @Inject(MAIL) private readonly mail: SendMail,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {
    this.key = Buffer.from(hkdfSync('sha256', config.AUTH_SECRET, '', 'interview360 account deletion', 32));
  }

  private async limit(key: string, max: number) {
    const { allowed } = await this.limiter.consume(key, { window: HOUR, max });
    if (!allowed) throw new HttpException('Too many requests. Please try again later.', 429);
  }
  private sign = (payload: string) => createHmac('sha256', this.key).update(payload).digest();

  /** The link goes to the account's own address, so a borrowed session alone cannot delete anything. */
  async requestDeletion(user: CurrentUser): Promise<void> {
    await this.limit(`deletion:${user.id}`, 5);
    await this.keepOneAdministrator(this.db, user.id);
    const payload = Buffer.from(JSON.stringify([user.id, Date.now() + LINK_MS])).toString('base64url');
    const token = `${payload}.${this.sign(payload).toString('base64url')}`;
    await this.mail({
      to: user.email, subject: `Confirm deletion of your ${this.config.APP_NAME} account`,
      text: `Open this link within 30 minutes to delete your account and everything in it:\n\n${this.config.WEB_URL}/delete-account#${token}\n\nThis cannot be undone. If you did not ask for this, ignore this email and change your password.`,
    });
  }

  private userIdFrom(token: string): string {
    const invalid = new BadRequestException({ code: 'INVALID_LINK', message: 'This link has expired or was already used.' });
    const [payload = '', signature = ''] = token.split('.');
    const given = Buffer.from(signature, 'base64url');
    const expected = this.sign(payload);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw invalid;
    const [userId, expires] = JSON.parse(Buffer.from(payload, 'base64url').toString()) as [string, number];
    if (expires < Date.now()) throw invalid;
    return userId;
  }

  async confirmDeletion(token: string): Promise<void> {
    const userId = this.userIdFrom(token);
    const files = await this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ email: string }[]>`SELECT "email" FROM "users" WHERE "id" = ${userId} AND "deletedAt" IS NULL FOR UPDATE`;
      if (!locked[0]) throw new BadRequestException({ code: 'INVALID_LINK', message: 'This link has expired or was already used.' });
      await this.keepOneAdministrator(tx, userId);
      const owned = { where: { userId } };
      const [resumes, jobs, reports, payments, invoices, subscriptions] = await Promise.all([
        tx.resume.findMany({ ...owned, select: { id: true } }), tx.jobDescription.findMany({ ...owned, select: { id: true } }),
        tx.feedbackReport.findMany({ where: { evaluation: { session: { userId } } }, select: { storageKey: true } }),
        tx.payment.count(owned), tx.invoice.count(owned), tx.subscription.count(owned),
      ]);
      await tx.supportTicket.deleteMany({ where: { OR: [{ userId }, { email: locked[0].email }] } });
      if (payments + invoices + subscriptions === 0) await tx.user.delete({ where: { id: userId } });
      else await this.anonymise(tx, userId);
      await tx.auditLog.create({ data: { action: 'account.deleted', targetType: 'user', targetId: userId } });
      return [...resumes, ...jobs].map(({ id }) => id).concat(reports.flatMap(({ storageKey }) => storageKey ?? []));
    }, { timeout: 30_000 });
    // Anything missed here is removed by the worker within a day.
    await Promise.all(files.map((id) => this.files.remove(id).catch(() => undefined)));
  }

  /** Billing records have to be kept, so the person is removed from them instead. */
  private async anonymise(tx: Prisma.TransactionClient, userId: string) {
    const owned = { where: { userId } };
    await tx.authSession.deleteMany(owned);
    await tx.account.deleteMany(owned);
    await tx.interviewSession.deleteMany(owned);
    await tx.resume.deleteMany(owned);
    await tx.jobDescription.deleteMany(owned);
    await tx.interviewTemplate.deleteMany(owned);
    await tx.learningPlan.deleteMany(owned);
    await tx.notification.deleteMany(owned);
    await tx.userFeedback.deleteMany(owned);
    await tx.userConsent.deleteMany(owned);
    await tx.userProfile.deleteMany(owned);
    await tx.user.update({ where: { id: userId }, data: { name: 'Deleted user', email: `${userId}@deleted.invalid`, emailVerified: false, image: null, deletedAt: new Date() } });
  }

  private async keepOneAdministrator(db: Prisma.TransactionClient, userId: string) {
    const [self, others] = await Promise.all([
      db.user.count({ where: { id: userId, role: 'ADMIN' } }), db.user.count({ where: { id: { not: userId }, role: 'ADMIN', deletedAt: null, suspendedAt: null } }),
    ]);
    if (self > 0 && others === 0) throw new ConflictException({ code: 'LAST_ADMIN', message: 'Make someone else an administrator first.' });
  }

  /** Everything stored about the person, without credentials or the interviewer's internal notes. */
  async export(user: CurrentUser) {
    await this.limit(`export:${user.id}`, 5);
    const owned = { where: { userId: user.id } };
    const [account, profile, consents, sessions, resumes, jobDescriptions, savedSetups, interviews, learningPlans, credits, subscriptions, payments, invoices, supportTickets, feedback, notifications] = await Promise.all([
      this.db.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, name: true, email: true, emailVerified: true, role: true, createdAt: true, accounts: { select: { providerId: true, createdAt: true } } } }),
      this.db.userProfile.findUnique(owned),
      this.db.userConsent.findMany(owned),
      this.db.authSession.findMany({ ...owned, select: { createdAt: true, expiresAt: true, ipAddress: true, userAgent: true } }),
      this.db.resume.findMany({ ...owned, select: { fileName: true, status: true, createdAt: true, extractions: { select: { version: true, data: true, confirmedAt: true } } } }),
      this.db.jobDescription.findMany({ ...owned, select: { title: true, company: true, text: true, analysis: true, createdAt: true } }),
      this.db.interviewTemplate.findMany({ ...owned, select: { name: true, config: true } }),
      this.db.interviewSession.findMany({
        ...owned, orderBy: { createdAt: 'asc' },
        select: {
          roleTitle: true, targetCompany: true, type: true, mode: true, language: true, difficulty: true, status: true, simulated: true, createdAt: true, endedAt: true,
          rounds: { orderBy: { position: 'asc' }, select: { type: true, questions: { orderBy: { position: 'asc' }, select: { text: true, responses: { select: { text: true, assessment: true, createdAt: true } } } } } },
          evaluation: { select: { overallScore: true, confidence: true, summary: true, strengths: true, weaknesses: true, scores: { select: { name: true, weight: true, score: true, confidence: true, evidence: true } }, questions: { omit: { id: true, evaluationId: true } } } },
        },
      }),
      this.db.learningPlan.findMany(owned),
      this.db.creditTransaction.findMany(owned),
      this.db.subscription.findMany(owned),
      this.db.payment.findMany(owned),
      this.db.invoice.findMany(owned),
      this.db.supportTicket.findMany({ ...owned, select: { subject: true, status: true, createdAt: true, messages: { where: { internal: false }, select: { body: true, createdAt: true } } } }),
      this.db.userFeedback.findMany(owned),
      this.db.notification.findMany(owned),
    ]);
    return { exportedAt: new Date().toISOString(), account, profile, consents, sessions, resumes, jobDescriptions, savedSetups, interviews, learningPlans, credits, subscriptions, payments, invoices, supportTickets, feedback, notifications };
  }

  async contact(input: ContactInput, address: string): Promise<void> {
    await this.limit(`contact:${address}`, 5);
    const subject = `${input.topic}: ${input.message.replace(/\s+/g, ' ').slice(0, 80)}`;
    await this.db.supportTicket.create({ data: { email: input.email, subject, messages: { create: { body: `${input.name} wrote:\n\n${input.message}` } } } });
    if (!this.config.SUPPORT_EMAIL) return;
    // The message is already saved, so a mail problem must not look like a failure to the sender.
    await this.mail({ to: this.config.SUPPORT_EMAIL, replyTo: input.email, subject: `Contact form: ${subject}`, text: `${input.name} <${input.email}>\n\n${input.message}` })
      .catch((error: unknown) => this.logger.error('Contact email failed', error instanceof Error ? error.stack : undefined));
  }
}

import { ModelError, redact } from '@interview360/ai';
import { type AnswerInput, availableModes, type InterviewConfig, type InterviewMessage, type InterviewOptions, type InterviewReport, type InterviewSummary, type InterviewView } from '@interview360/contracts';
import { Prisma, type PrismaClient } from '@interview360/db';
import { type CompetencyTarget, designFramework, Interviewer, type InterviewPlan, type InterviewSetup, type InterviewState, PROMPT_VERSION, roundOf, roundTypes } from '@interview360/interview';
import { BadRequestException, ConflictException, ForbiddenException, HttpException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { AiService } from '../ai/ai.service.js';
import { slugify, visibleTo } from '../catalog/catalog.service.js';
import type { CurrentUser } from '../common/access.js';
import { hasAiConsent } from '../common/consent.js';
import { withLock } from '../common/lock.js';
import type { RateLimiter } from '../common/rate-limiter.js';
import type { JobQueue } from '../jobs/queue.js';
import { DB, JOBS, LIMITER, REDIS } from '../tokens.js';
import { closeSession, readReport } from './evaluation.service.js';

/** Fixed when the interview starts, so later catalogue or profile edits cannot change it midway. */
export interface SavedPlan { setup: InterviewSetup; plan: InterviewPlan; promptVersion: string }
interface SavedState { engine: InterviewState; questionId: string | null }
export interface SavedAssessment { sequence: number; feedback: string | null; hint: string | null; intent?: string | null }

// Longer silences mean the page was closed or offline, so only this much of a gap counts as interview time.
const MAX_GAP_SECONDS = 30;
const summary = {
  id: true, status: true, roleTitle: true, industryName: true, targetCompany: true, mode: true, type: true, difficulty: true, operatingMode: true,
  style: true, language: true, experienceLevel: true, durationMinutes: true, elapsedSeconds: true, simulated: true, createdAt: true, endedAt: true,
} as const;
type SummaryRow = Prisma.InterviewSessionGetPayload<{ select: typeof summary }>;

const json = (value: object) => value as unknown as Prisma.InputJsonValue;
const read = <T>(value: Prisma.JsonValue) => value as unknown as T;
const toSummary = ({ createdAt, endedAt, ...row }: SummaryRow): InterviewSummary => ({ ...row, createdAt: createdAt.toISOString(), endedAt: endedAt?.toISOString() ?? null });

@Injectable()
export class InterviewService {
  private readonly logger = new Logger('Interview');

  constructor(
    @Inject(DB) private readonly db: PrismaClient,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(LIMITER) private readonly limiter: RateLimiter,
    @Inject(AiService) private readonly ai: AiService,
    @Inject(JOBS) private readonly jobs: JobQueue,
  ) {}

  async options(userId: string): Promise<InterviewOptions> {
    return { simulated: this.ai.simulated, provider: this.ai.names.join(', '), consented: await hasAiConsent(this.db, userId), modes: availableModes };
  }

  async create(user: CurrentUser, config: InterviewConfig): Promise<InterviewView> {
    if (!availableModes.some((mode) => mode === config.mode) || config.type === 'CODING') throw new BadRequestException({ code: 'NOT_AVAILABLE', message: 'This interview format is not available yet.' });
    if (!(await hasAiConsent(this.db, user.id))) throw new ForbiddenException({ code: 'CONSENT_REQUIRED', message: 'Please agree to AI processing first.' });
    const visible = visibleTo(user.id);
    const role = await this.db.jobRole.findFirst({
      where: { AND: [{ id: config.jobRoleId }, visible, { specialisation: { AND: [visible, { domain: { AND: [visible, { industry: visible }] } }] } }] },
      select: { name: true, specialisation: { select: { domain: { select: { industry: { select: { name: true } } } } } } },
    });
    if (!role) throw new BadRequestException('That role is not available.');
    const [resumes, jobs] = await Promise.all([
      config.resumeId ? this.db.resume.count({ where: { id: config.resumeId, userId: user.id, status: 'READY', extractions: { some: { confirmedAt: { not: null } } } } }) : 1,
      config.jobDescriptionId ? this.db.jobDescription.count({ where: { id: config.jobDescriptionId, userId: user.id, status: 'READY' } }) : 1,
    ]);
    if (resumes === 0) throw new BadRequestException({ code: 'NOT_CONFIRMED', message: 'Please check and confirm this resume first.' });
    if (jobs === 0) throw new BadRequestException({ code: 'NOT_READY', message: 'This job description is not ready.' });
    const limit = await this.limiter.consume(`interview:${user.id}`, { window: 3600, max: 10 });
    if (!limit.allowed) throw new HttpException('You have started several interviews recently. Please try again later.', 429);

    const { targetCompany, resumeId, jobDescriptionId, ...fields } = config;
    const { id } = await this.db.interviewSession.create({
      data: {
        ...fields, userId: user.id, targetCompany: targetCompany || null, resumeId: resumeId ?? null, jobDescriptionId: jobDescriptionId ?? null, roleTitle: role.name,
        industryName: role.specialisation.domain.industry.name, simulated: this.ai.simulated,
      },
      select: { id: true },
    });
    return this.view(user.id, id);
  }

  async list(userId: string, cursor?: string) {
    const rows = await this.db.interviewSession.findMany({
      where: { userId, ...(cursor ? { id: { lt: cursor } } : {}) }, select: summary, orderBy: { id: 'desc' }, take: 21,
    });
    const items = rows.slice(0, 20).map(toSummary);
    return { items, next: rows.length > 20 ? items.at(-1)!.id : null };
  }

  async view(userId: string, id: string): Promise<InterviewView> {
    const session = await this.db.interviewSession.findFirst({
      where: { id, userId },
      select: {
        ...summary, plan: true, state: true,
        transcript: { orderBy: { sequence: 'asc' }, select: { sequence: true, speaker: true, text: true } },
        rounds: { orderBy: { position: 'asc' }, select: { position: true, type: true, status: true, questions: { select: { responses: { select: { assessment: true } } } } } },
      },
    });
    if (!session) throw new NotFoundException('Interview not found.');
    const { plan: _plan, state, transcript, rounds, ...row } = session;
    const coaching = new Map(
      rounds.flatMap((round) => round.questions.flatMap((question) => question.responses))
        .map(({ assessment }) => read<SavedAssessment | null>(assessment))
        .flatMap((saved) => (saved ? [[saved.sequence, saved] as const] : [])),
    );
    const practice = row.operatingMode === 'PRACTICE';
    const messages: InterviewMessage[] = transcript.map((entry) => ({
      ...entry,
      feedback: practice && entry.speaker === 'CANDIDATE' ? (coaching.get(entry.sequence)?.feedback ?? null) : null,
      hint: practice && entry.speaker === 'INTERVIEWER' ? (coaching.get(entry.sequence - 1)?.hint ?? null) : null,
    }));
    const round = rounds.find((entry) => entry.status === 'IN_PROGRESS');
    return {
      ...toSummary(row), messages,
      questionId: row.status === 'IN_PROGRESS' ? read<SavedState>(state).questionId : null,
      round: round ? { position: round.position, total: rounds.length, type: round.type } : null,
    };
  }

  /** Plans the interview and asks the first question. Safe to repeat after a failure or a lost connection. */
  start(user: CurrentUser, id: string): Promise<InterviewView> {
    return withLock(this.redis, `interview:${id}`, 150_000, async () => {
      const session = await this.db.interviewSession.findFirst({ where: { id, userId: user.id } });
      if (!session) throw new NotFoundException('Interview not found.');
      if (session.status !== 'PLANNING') return this.view(user.id, id);
      this.assertSameProvider(session.simulated);

      const { plan, state, setup } = await this.reachable(async () => {
        const target = await this.setupFor(user, session);
        const started = await new Interviewer(this.ai.runner(user.id, id)).start(target);
        return { ...started.value, setup: target };
      });
      const rounds = roundTypes(setup);
      const now = new Date();
      await this.db.$transaction(async (tx) => {
        const claimed = await tx.interviewSession.updateMany({
          where: { id, status: 'PLANNING' },
          data: { status: 'IN_PROGRESS', startedAt: now, lastActivityAt: now, plan: json({ setup, plan, promptVersion: PROMPT_VERSION } satisfies SavedPlan) },
        });
        if (claimed.count === 0) throw new ConflictException('This interview has already changed.');
        await tx.interviewRound.createMany({
          data: rounds.map((type, position) => ({
            sessionId: id, position, type, durationMinutes: Math.round(setup.durationMinutes / rounds.length),
            ...(position === 0 ? { status: 'IN_PROGRESS' as const, startedAt: now } : {}),
          })),
        });
        const first = await tx.interviewRound.findUniqueOrThrow({ where: { sessionId_position: { sessionId: id, position: 0 } } });
        const question = await tx.interviewQuestion.create({
          data: { roundId: first.id, position: 0, kind: 'INTRODUCTION', difficulty: state.step, text: state.current.text },
        });
        await tx.transcriptEntry.create({ data: { sessionId: id, sequence: 0, speaker: 'INTERVIEWER', text: `${plan.introduction}\n\n${plan.openingQuestion}`, offsetMs: 0 } });
        await tx.interviewSession.update({ where: { id }, data: { state: json({ engine: state, questionId: question.id } satisfies SavedState) } });
      });
      return this.view(user.id, id);
    });
  }

  answer(user: CurrentUser, id: string, input: AnswerInput): Promise<InterviewView> {
    return withLock(this.redis, `interview:${id}`, 60_000, async () => {
      const session = await this.db.interviewSession.findFirst({ where: { id, userId: user.id }, include: { rounds: { orderBy: { position: 'asc' } } } });
      if (!session) throw new NotFoundException('Interview not found.');
      const repeated = await this.db.candidateResponse.findFirst({ where: { clientId: input.clientId, question: { round: { sessionId: id } } }, select: { id: true } });
      if (repeated) return this.view(user.id, id);
      const { engine: state, questionId } = read<SavedState>(session.state);
      if (session.status !== 'IN_PROGRESS' || questionId !== input.questionId) {
        throw new ConflictException({ code: 'STALE_QUESTION', message: 'The interview has moved on. Please reload it.' });
      }
      this.assertSameProvider(session.simulated);

      const elapsedSeconds = await this.tick(user.id, id);
      const { setup, plan } = read<SavedPlan>(session.plan);
      const safe = (text: string) => redact(text, [user.name]);
      const result = await this.reachable(async () =>
        new Interviewer(this.ai.runner(user.id, id)).answer({ setup, plan, state, history: await this.history(id, safe), answer: safe(input.text), elapsedSeconds }),
      );

      const now = new Date();
      const done = result.state.status === 'DONE';
      const { position: roundPosition, id: currentRoundId } = session.rounds.find((round) => round.status === 'IN_PROGRESS') ?? session.rounds[0]!;
      const nextPosition = done ? roundPosition : roundOf(result.state.topic, plan.topics.length, session.rounds.length);
      const nextRoundId = session.rounds[nextPosition]!.id;
      await this.db.$transaction(async (tx) => {
        const claimed = await tx.interviewSession.updateMany({
          where: { id, status: 'IN_PROGRESS', stateVersion: session.stateVersion },
          data: { stateVersion: { increment: 1 }, lastActivityAt: now },
        });
        if (claimed.count === 0) throw new ConflictException({ code: 'STALE_QUESTION', message: 'The interview has moved on. Please reload it.' });

        const last = await tx.transcriptEntry.findFirstOrThrow({ where: { sessionId: id }, orderBy: { sequence: 'desc' }, select: { sequence: true } });
        const sequence = last.sequence + 1;
        const { hint, feedback, reply, usedPlan } = result;
        await tx.candidateResponse.create({
          data: {
            questionId, clientId: input.clientId, text: input.text, durationMs: input.durationMs ?? null,
            // When the prepared plan was used nobody assessed the answer, so no assessment is stored.
            assessment: json({ sequence, hint, feedback, intent: usedPlan ? null : reply.candidateIntent, assessment: usedPlan ? null : reply.assessment }),
          },
        });
        const spoken = [result.acknowledgement, result.say].filter(Boolean).join(' ');
        const offsetMs = elapsedSeconds * 1000;
        await tx.transcriptEntry.createMany({
          data: [
            { sessionId: id, sequence, speaker: 'CANDIDATE', text: input.text, offsetMs },
            { sessionId: id, sequence: sequence + 1, speaker: 'INTERVIEWER', text: spoken, offsetMs },
          ],
        });
        if (nextRoundId !== currentRoundId) await tx.interviewRound.update({ where: { id: nextRoundId }, data: { status: 'IN_PROGRESS', startedAt: now } });
        if (nextRoundId !== currentRoundId) await tx.interviewRound.update({ where: { id: currentRoundId }, data: { status: 'COMPLETED', endedAt: now } });
        if (done) await closeSession(tx, { id }, true, now);

        let nextQuestionId: string | null = null;
        if (!done) {
          const { kind, competency, text } = result.state.current;
          const clarifying = reply.move === 'CLARIFY';
          const question = await tx.interviewQuestion.create({
            data: {
              roundId: nextRoundId, position: await tx.interviewQuestion.count({ where: { roundId: nextRoundId } }), difficulty: result.state.step,
              kind: clarifying ? 'CLARIFICATION' : kind, competencySlug: competency, text, parentId: clarifying || kind === 'FOLLOW_UP' ? questionId : null,
            },
          });
          nextQuestionId = question.id;
        }
        await tx.interviewSession.update({ where: { id }, data: { state: json({ engine: result.state, questionId: nextQuestionId } satisfies SavedState) } });
      });
      if (done) await this.requestEvaluation(id);
      return this.view(user.id, id);
    });
  }

  async heartbeat(userId: string, id: string) {
    return { elapsedSeconds: await this.tick(userId, id) };
  }

  /** Ends early at the candidate's request. An answer still being processed is discarded. */
  async end(userId: string, id: string): Promise<InterviewView> {
    const answered = await this.db.candidateResponse.count({ where: { question: { round: { sessionId: id, session: { userId } } } } });
    const closed = await this.db.$transaction((tx) => closeSession(tx, { id, userId, status: { in: ['PLANNING', 'IN_PROGRESS'] } }, answered > 0, new Date()));
    if (closed && answered > 0) await this.requestEvaluation(id);
    return this.view(userId, id);
  }

  async report(userId: string, id: string): Promise<InterviewReport> {
    const report = await readReport(this.db, userId, id);
    if (!report) throw new NotFoundException('There is no report for this interview.');
    return report;
  }

  /** Tries an assessment again after it failed. */
  async evaluate(userId: string, id: string): Promise<InterviewView> {
    const { count } = await this.db.interviewSession.updateMany({ where: { id, userId, status: 'FAILED' }, data: { status: 'EVALUATING' } });
    if (count > 0) await this.requestEvaluation(id);
    return this.view(userId, id);
  }

  async remove(userId: string, id: string) {
    const { count } = await this.db.interviewSession.deleteMany({ where: { id, userId } });
    if (count === 0) throw new NotFoundException('Interview not found.');
  }

  /** A lost job is not lost work: the worker's regular sweep finds interviews that are still waiting. */
  private async requestEvaluation(id: string) {
    await this.jobs.evaluate(id).catch((error: unknown) => this.logger.error('Assessment could not be queued', error instanceof Error ? error.stack : undefined));
  }

  /** Adds the time since the last sign of life, in one statement so parallel requests cannot count it twice. */
  private async tick(userId: string, id: string): Promise<number> {
    const rows = await this.db.$queryRaw<{ elapsedSeconds: number }[]>`
      UPDATE "interview_sessions"
      SET "elapsedSeconds" = "elapsedSeconds" + ROUND(LEAST(${MAX_GAP_SECONDS}, GREATEST(0, EXTRACT(EPOCH FROM (timezone('UTC', now()) - "lastActivityAt")))))::int,
          "lastActivityAt" = timezone('UTC', now())
      WHERE "id" = ${id}::uuid AND "userId" = ${userId} AND "status" = 'IN_PROGRESS'
      RETURNING "elapsedSeconds"`;
    if (!rows[0]) throw new ConflictException({ code: 'NOT_ACTIVE', message: 'This interview is not running.' });
    return rows[0].elapsedSeconds;
  }

  private async history(sessionId: string, safe: (text: string) => string) {
    const responses = await this.db.candidateResponse.findMany({
      where: { question: { round: { sessionId } } }, orderBy: { id: 'desc' }, take: 12, select: { text: true, question: { select: { text: true } } },
    });
    return responses.reverse().map(({ text, question }) => ({ question: question.text, answer: safe(text) }));
  }

  private assertSameProvider(simulated: boolean) {
    if (simulated !== this.ai.simulated) throw new ConflictException({ code: 'PROVIDER_CHANGED', message: 'This interview was started in a different mode. Please begin a new one.' });
  }

  /** Reports provider trouble as temporary. Nothing has been saved at that point, so the request can be repeated. */
  private async reachable<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof ModelError)) throw error;
      this.logger.warn(`Interviewer unavailable: ${error.kind}: ${error.message}`);
      throw new ServiceUnavailableException({ code: 'INTERVIEWER_UNAVAILABLE', message: 'The interviewer could not respond. Your answer has not been lost. Please try again.' });
    }
  }

  private async setupFor(user: CurrentUser, session: Prisma.InterviewSessionGetPayload<object>): Promise<InterviewSetup> {
    if (!session.jobRoleId) throw new ConflictException('This role is no longer available.');
    const competencies = await this.competencies(user, session, session.jobRoleId);
    const [skills, profile, resume, job] = await Promise.all([
      this.db.jobRoleSkill.findMany({ where: { jobRoleId: session.jobRoleId }, select: { skill: { select: { name: true } } } }),
      this.db.userProfile.findUnique({ where: { userId: user.id }, select: { skills: true } }),
      session.resumeId ? this.db.resumeExtraction.findFirst({ where: { resumeId: session.resumeId, confirmedAt: { not: null } }, orderBy: { version: 'desc' }, select: { data: true } }) : null,
      session.jobDescriptionId ? this.db.jobDescription.findUnique({ where: { id: session.jobDescriptionId }, select: { title: true, analysis: true } }) : null,
    ]);
    const brief = (value: unknown) => redact(JSON.stringify(value), [user.name]).slice(0, 8_000);
    const { roleTitle, targetCompany, experienceLevel, experienceMonths, type, difficulty, operatingMode, style, language, durationMinutes } = session;
    return {
      roleTitle, targetCompany, experienceLevel, experienceMonths, type, difficulty, operatingMode, style, language, durationMinutes,
      industry: session.industryName, competencies, resumeSummary: resume ? brief(resume.data) : null, jobDescriptionSummary: job ? brief(job) : null,
      skills: [...new Set([...skills.map(({ skill }) => skill.name), ...(profile?.skills ?? []).map((skill) => redact(skill, [user.name]))])].slice(0, 30),
    };
  }

  /** Reads the role's weights, creating them first for a custom role that has none at this level. */
  private async competencies(user: CurrentUser, session: Prisma.InterviewSessionGetPayload<object>, jobRoleId: string): Promise<CompetencyTarget[]> {
    const level = session.experienceLevel;
    const load = async (client: Prisma.TransactionClient) =>
      (await client.roleCompetency.findMany({ where: { jobRoleId, level }, include: { competency: true }, orderBy: [{ weight: 'desc' }, { competencyId: 'asc' }] }))
        .map(({ weight, competency: { slug, name, description } }) => ({ slug, name, description, weight }));
    const existing = await load(this.db);
    if (existing.length > 0) return existing;

    const role = await this.db.jobRole.findUniqueOrThrow({ where: { id: jobRoleId }, select: { name: true, description: true } });
    const { value } = await designFramework(this.ai.runner(user.id, session.id), {
      roleTitle: role.name, industry: session.industryName, description: role.description, experienceLevel: level, experienceMonths: session.experienceMonths,
    });
    // Scripted competencies serve this interview only and are never written to the catalogue.
    if (this.ai.simulated) return value.competencies.map((c) => ({ ...c, slug: slugify(c.name) }));
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "job_roles" WHERE "id" = ${jobRoleId}::uuid FOR UPDATE`;
      const saved = await load(tx);
      if (saved.length > 0) return saved;
      for (const { name, description, weight } of value.competencies) {
        const slug = `${slugify(name)}-${jobRoleId.slice(-12)}`;
        const competency = await tx.competency.upsert({ where: { slug }, create: { slug, name, description }, update: {} });
        await tx.roleCompetency.createMany({ data: { jobRoleId, competencyId: competency.id, level, weight }, skipDuplicates: true });
      }
      return load(tx);
    });
  }
}

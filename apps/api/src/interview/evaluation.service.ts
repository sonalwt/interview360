import { redact } from '@interview360/ai';
import type { InterviewReport } from '@interview360/contracts';
import type { Prisma, PrismaClient } from '@interview360/db';
import { type AnsweredQuestion, EVALUATION_VERSION, evaluate } from '@interview360/interview';
import { UnrecoverableError } from 'bullmq';
import type { AiService } from '../ai/ai.service.js';
import type { SavedAssessment, SavedPlan } from './interview.service.js';

const IDLE_LIMIT_MS = 24 * 60 * 60_000;
const STUCK_MS = 15 * 60_000;

/** Marks an interview as over. It goes to assessment when there is something to assess. */
export async function closeSession(tx: Prisma.TransactionClient, where: Prisma.InterviewSessionWhereInput & { id: string }, answered: boolean, now: Date): Promise<boolean> {
  const { count } = await tx.interviewSession.updateMany({ where, data: { status: answered ? 'EVALUATING' : 'ABANDONED', endedAt: now, stateVersion: { increment: 1 } } });
  if (count === 0) return false;
  await tx.interviewRound.updateMany({ where: { sessionId: where.id, status: 'IN_PROGRESS' }, data: { status: 'COMPLETED', endedAt: now } });
  await tx.interviewRound.updateMany({ where: { sessionId: where.id, status: 'PENDING' }, data: { status: 'SKIPPED' } });
  return true;
}

/** Used by the worker. Every step can be repeated after a crash without assessing or saving twice. */
export class EvaluationService {
  constructor(private readonly db: PrismaClient, private readonly ai: AiService) {}

  async run(sessionId: string): Promise<void> {
    const session = await this.db.interviewSession.findFirst({
      where: { id: sessionId, status: 'EVALUATING' },
      include: { user: { select: { name: true } }, rounds: { orderBy: { position: 'asc' }, include: { questions: { orderBy: { position: 'asc' }, include: { responses: true } } } } },
    });
    // Deleted or already assessed.
    if (!session) return;
    if (session.simulated !== this.ai.simulated) throw new UnrecoverableError('The interview was held with a different kind of provider');

    const { setup } = session.plan as unknown as SavedPlan;
    const answers: AnsweredQuestion[] = session.rounds.flatMap((round) => round.questions).flatMap((question) =>
      question.responses
        .filter(({ assessment }) => (assessment as unknown as SavedAssessment | null)?.intent !== 'ASKS_CLARIFICATION')
        .map(({ text }) => ({ questionId: question.id, question: question.text, competency: question.competencySlug, answer: redact(text, [session.user.name]) })),
    );
    if (answers.length === 0) {
      await this.db.interviewSession.updateMany({ where: { id: sessionId, status: 'EVALUATING' }, data: { status: 'ABANDONED' } });
      return;
    }

    const result = await evaluate(this.ai.runner(session.userId, sessionId, EVALUATION_VERSION), setup, answers);
    const known = new Map((await this.db.competency.findMany({ where: { slug: { in: result.competencies.map((c) => c.slug) } }, select: { id: true, slug: true } })).map((c) => [c.slug, c.id]));
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.interviewSession.updateMany({ where: { id: sessionId, status: 'EVALUATING' }, data: { status: 'COMPLETED' } });
      if (count === 0) return;
      await tx.interviewEvaluation.create({
        data: {
          sessionId, overallScore: result.overallScore, confidence: result.confidence, summary: result.summary, strengths: result.strengths, weaknesses: result.weaknesses,
          promptVersion: EVALUATION_VERSION, model: result.model,
          scores: { create: result.competencies.map(({ slug, ...score }) => ({ ...score, competencySlug: slug, competencyId: known.get(slug) ?? null })) },
          questions: { create: result.questions.map(({ evidence: _evidence, ...question }) => question) },
        },
      });
    });
  }

  async fail(sessionId: string): Promise<void> {
    await this.db.interviewSession.updateMany({ where: { id: sessionId, status: 'EVALUATING' }, data: { status: 'FAILED' } });
  }

  /** Closes interviews nobody returned to, and finds assessments whose job was lost. Returns the ones to assess. */
  async sweep(now = new Date()): Promise<string[]> {
    const idle = new Date(now.getTime() - IDLE_LIMIT_MS);
    const abandoned = await this.db.interviewSession.findMany({
      where: { OR: [{ status: 'IN_PROGRESS', lastActivityAt: { lt: idle } }, { status: 'PLANNING', createdAt: { lt: idle } }] }, select: { id: true, status: true, stateVersion: true }, take: 200,
    });
    for (const { id, status, stateVersion } of abandoned) {
      const answered = await this.db.candidateResponse.count({ where: { question: { round: { sessionId: id } } } });
      await this.db.$transaction((tx) => closeSession(tx, { id, status, stateVersion }, answered > 0, now));
    }
    const stuck = await this.db.interviewSession.findMany({
      where: { status: 'EVALUATING', OR: [{ id: { in: abandoned.map((s) => s.id) } }, { updatedAt: { lt: new Date(now.getTime() - STUCK_MS) } }] }, select: { id: true }, take: 200,
    });
    return stuck.map(({ id }) => id);
  }
}

export async function readReport(db: PrismaClient, userId: string, sessionId: string): Promise<InterviewReport | null> {
  const row = await db.interviewEvaluation.findFirst({
    where: { sessionId, session: { userId } },
    include: {
      session: { select: { simulated: true } }, scores: { orderBy: [{ weight: 'desc' }, { name: 'asc' }] },
      questions: { orderBy: { question: { id: 'asc' } }, include: { question: { select: { text: true, competencySlug: true, responses: { select: { text: true }, take: 1 } } } } },
    },
  });
  if (!row) return null;
  const names = new Map(row.scores.map((score) => [score.competencySlug, score.name]));
  return {
    overallScore: row.overallScore, confidence: row.confidence, summary: row.summary, simulated: row.session.simulated, createdAt: row.createdAt.toISOString(),
    strengths: row.strengths as string[], weaknesses: row.weaknesses as string[],
    competencies: row.scores.map(({ name, weight, score, confidence, evidence }) => ({ name, weight, score, confidence, evidence: evidence as string[] })),
    questions: row.questions.map(({ question, id, score, confidence, correctPoints, missingPoints, improvements, improvedAnswer, idealApproach, learningTopics }) => ({
      id, question: question.text, answer: question.responses[0]?.text ?? '', competency: question.competencySlug ? (names.get(question.competencySlug) ?? null) : null,
      score, confidence, correctPoints, missingPoints, improvements, improvedAnswer, idealApproach, learningTopics,
    })),
  };
}

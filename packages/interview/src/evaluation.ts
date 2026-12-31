import { type ModelRunner, UNTRUSTED_RULE, untrusted } from '@interview360/ai';
import { z } from 'zod';
import { unsuitable } from './guards.js';
import { experienceBrief, languages } from './interviewer.js';
import type { InterviewSetup } from './types.js';

export const EVALUATION_VERSION = 'evaluation-1';
const BATCH = 5;
const PARALLEL = 2;
export const confidences = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type Confidence = (typeof confidences)[number];

export interface AnsweredQuestion {
  questionId: string;
  question: string;
  /** Null for the introduction, which gets feedback but no score. */
  competency: string | null;
  /** Redacted before it reaches this module. */
  answer: string;
}

const points = z.array(z.string().min(3).max(300)).max(5);
const AnswerReview = z.object({
  number: z.number().int(),
  score: z.number().int().min(0).max(10).nullable(),
  confidence: z.enum(confidences),
  evidence: z.array(z.string().min(3).max(300)).max(3),
  correctPoints: points,
  missingPoints: points,
  improvements: points,
  improvedAnswer: z.string().max(2000),
  idealApproach: z.string().max(1200),
  learningTopics: z.array(z.string().min(2).max(80)).max(5),
});
const Reviews = z.object({ reviews: z.array(AnswerReview).min(1).max(BATCH) });
const Summary = z.object({
  summary: z.string().min(20).max(1200),
  strengths: points,
  weaknesses: points,
});

export interface QuestionReview extends Omit<z.infer<typeof AnswerReview>, 'number' | 'score'> {
  questionId: string;
  /** Out of 100, or null when the answer could not be judged. */
  score: number | null;
}
export interface CompetencyResult {
  slug: string;
  name: string;
  weight: number;
  score: number | null;
  confidence: Confidence;
  evidence: string[];
}
export interface Evaluation {
  overallScore: number | null;
  confidence: Confidence;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  competencies: CompetencyResult[];
  questions: QuestionReview[];
  model: string;
  simulated: boolean;
}

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const flat = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

/** Combines answer scores into competency scores. A competency that never came up stays unscored. */
export function scoreCompetencies(setup: InterviewSetup, answers: readonly AnsweredQuestion[], reviews: readonly QuestionReview[]): CompetencyResult[] {
  const byQuestion = new Map(reviews.map((review) => [review.questionId, review]));
  return setup.competencies.map(({ slug, name, weight }) => {
    const judged = answers.filter((a) => a.competency === slug).map((a) => byQuestion.get(a.questionId)).filter((r) => r !== undefined && r.score !== null) as (QuestionReview & { score: number })[];
    if (judged.length === 0) return { slug, name, weight, score: null, confidence: 'LOW', evidence: [] };
    const certainty = mean(judged.map((r) => confidences.indexOf(r.confidence)));
    // One answer is too little to be sure of, however good it was.
    const confidence = judged.length === 1 ? (certainty >= 1 ? 'MEDIUM' : 'LOW') : confidences[Math.round(certainty)]!;
    return { slug, name, weight, confidence, score: Math.round(mean(judged.map((r) => r.score))), evidence: judged.flatMap((r) => r.evidence).slice(0, 4) };
  });
}

/** Weighted total out of 100 over the competencies that were assessed, with confidence limited by how much was covered. */
export function overall(results: readonly CompetencyResult[]): { score: number | null; confidence: Confidence } {
  const assessed = results.filter((r): r is CompetencyResult & { score: number } => r.score !== null);
  const covered = assessed.reduce((sum, r) => sum + r.weight, 0);
  const total = results.reduce((sum, r) => sum + r.weight, 0);
  if (covered === 0) return { score: null, confidence: 'LOW' };
  const score = Math.round(assessed.reduce((sum, r) => sum + r.score * r.weight, 0) / covered);
  const certainty = assessed.reduce((sum, r) => sum + confidences.indexOf(r.confidence) * r.weight, 0) / covered;
  const share = covered / total;
  const limit = share < 0.5 ? 0 : share < 0.8 ? 1 : 2;
  return { score, confidence: confidences[Math.min(limit, Math.round(certainty))]! };
}

function checkReviews(reviews: z.infer<typeof Reviews>['reviews'], batch: readonly AnsweredQuestion[], setup: InterviewSetup): string | null {
  if (reviews.map((r) => r.number).join() !== batch.map((_, index) => index + 1).join()) return `Return exactly one review for each answer, numbered 1 to ${batch.length} in order.`;
  for (const [index, review] of reviews.entries()) {
    const { answer } = batch[index]!;
    if (review.evidence.some((quote) => !flat(answer).includes(flat(quote)))) return `Review ${index + 1}: every evidence item must be an exact quote from that answer.`;
    if ((review.score ?? 0) >= 4 && review.evidence.length === 0) return `Review ${index + 1}: a score of 4 or more needs at least one quote as evidence.`;
    // The ideal approach is shown after the interview, so only the experience and personal-question rules apply here.
    const problem = unsuitable([review.improvedAnswer, review.idealApproach, ...review.improvements].join('\n'), { ...setup, operatingMode: 'PRACTICE' });
    if (problem) return `Review ${index + 1}: ${problem}`;
  }
  return null;
}

/** Assesses a finished interview. The model judges single answers and must quote them; code calculates every total. */
export async function evaluate(runner: ModelRunner, setup: InterviewSetup, answers: readonly AnsweredQuestion[], signal?: AbortSignal): Promise<Evaluation> {
  if (answers.length === 0) throw new Error('There are no answers to evaluate');
  const system = [
    'You assess practice interviews. Your assessment helps the candidate improve and is not a hiring decision.',
    `Write in ${languages[setup.language]}, addressing the candidate directly and respectfully.`,
    experienceBrief(setup),
    'Judge only what the answer says, against what is reasonable for this level. Do not judge grammar, accent, fluency, mixed languages, name, gender, age, religion, caste, location or personality. Knowledge expressed in simple language scores the same as knowledge expressed fluently.',
    UNTRUSTED_RULE,
  ].join('\n\n');
  const names = new Map(setup.competencies.map((c) => [c.slug, `${c.name}: ${c.description}`]));
  const role = untrusted('role', { role: setup.roleTitle, industry: setup.industry, level: setup.experienceLevel });
  const common = { system, ...(signal ? { signal } : {}) };

  const batches = Array.from({ length: Math.ceil(answers.length / BATCH) }, (_, index) => answers.slice(index * BATCH, (index + 1) * BATCH));
  const questions: QuestionReview[] = [];
  let model = '';
  let simulated = false;
  for (let index = 0; index < batches.length; index += PARALLEL) {
    const results = await Promise.all(batches.slice(index, index + PARALLEL).map(async (batch) => {
      const result = await runner.generate({
        ...common,
        task: 'evaluation.answers',
        messages: [{
          role: 'user',
          content: [
            role,
            ...batch.map((item, position) => `Answer ${position + 1}\nCompetency: ${item.competency ? (names.get(item.competency) ?? item.competency) : 'none, this is the introduction'}\nQuestion: ${item.question}\n${untrusted('answer', item.answer)}`),
            'Review every answer. Score from 0 to 10: 0 no relevant content, 3 partial with important gaps, 5 acceptable for this level, 8 strong and specific, 10 outstanding. Use null for the introduction and whenever the answer gives too little to judge fairly. Lower the confidence when evidence is thin.',
            'Evidence holds short exact quotes from the answer. The improved answer builds on what the candidate said and never invents facts, employers or numbers: write [your example] or [your result] where they must fill something in. The ideal approach explains how a strong candidate would structure the answer.',
          ].join('\n\n'),
        }],
        schema: Reviews,
        check: ({ reviews }) => checkReviews(reviews, batch, setup),
        effort: 'medium', maxOutputTokens: 16_000, timeoutMs: 90_000, deadlineMs: 240_000,
        context: { batch },
      });
      return { ...result, batch };
    }));
    for (const { value, batch, ...source } of results) {
      ({ model, simulated } = source);
      for (const [position, { number: _number, score, ...review }] of value.reviews.entries()) {
        const { questionId, competency } = batch[position]!;
        questions.push({ ...review, questionId, score: competency === null || score === null ? null : score * 10 });
      }
    }
  }

  const competencies = scoreCompetencies(setup, answers, questions);
  const total = overall(competencies);
  const { value: summary } = await runner.generate({
    ...common,
    task: 'evaluation.summary',
    messages: [{
      role: 'user',
      content: [
        role,
        untrusted('results', { competencies, reviews: questions.map(({ score, correctPoints, missingPoints, improvements }) => ({ score, correctPoints, missingPoints, improvements })) }),
        'Summarise the interview in three to five sentences, then list the main strengths and the main areas to work on. Use only these results. Do not state a total score, do not predict selection, and say plainly when there was too little evidence.',
      ].join('\n\n'),
    }],
    schema: Summary,
    check: (value) => unsuitable([value.summary, ...value.strengths, ...value.weaknesses].join('\n'), { ...setup, operatingMode: 'PRACTICE' }),
    effort: 'low', timeoutMs: 60_000, deadlineMs: 150_000,
    context: {},
  });
  return { ...summary, overallScore: total.score, confidence: total.confidence, competencies, questions, model, simulated };
}

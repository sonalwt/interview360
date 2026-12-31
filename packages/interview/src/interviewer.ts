import { type Generated, ModelError, type ModelRunner, UNTRUSTED_RULE, untrusted } from '@interview360/ai';
import { expectsLeadership, mayAssumeEmployment } from '@interview360/contracts';
import { advance, allocateTopics, allowedMoves, begin, roundOf, roundTypes, topicCount, type Turn } from './engine.js';
import { repeats, unsuitable } from './guards.js';
import { type InterviewPlan, type InterviewSetup, type InterviewState, PlanReply, TurnReply } from './types.js';

export const PROMPT_VERSION = 'interview-1';
export const languages = {
  EN: 'Indian English',
  HI: 'natural spoken Hindi in Devanagari, keeping common English technical terms',
  MR: 'natural spoken Marathi in Devanagari, keeping common English technical terms',
} as const;
const styles = {
  FRIENDLY: 'warm and encouraging', FORMAL: 'formal and courteous', ANALYTICAL: 'precise, asking for reasoning and evidence',
  TECHNICAL: 'direct and technically detailed', CHALLENGING: 'demanding, testing assumptions while staying respectful',
} as const;

export function experienceBrief(setup: InterviewSetup): string {
  const { experienceLevel: level, experienceMonths: months } = setup;
  if (!mayAssumeEmployment({ months, level })) {
    return 'The candidate has NO professional work experience. Never refer to a past job, employer, colleagues or clients. Use fundamentals, coursework, academic projects, internships they mention, learning ability and hypothetical situations.';
  }
  const tenure = `The candidate has ${Math.floor(months / 12)} years and ${months % 12} months of experience at level ${level}.`;
  if (expectsLeadership(level)) return `${tenure} Probe strategy, people, stakeholders, budgets, risk and organisational decisions.`;
  if (level === 'CAREER_SWITCHER') return `${tenure} It is from another field. Probe transferable skills and motivation, and do not assume experience in this role.`;
  if (level === 'RETURNING') return `${tenure} They are returning after a break. Probe current knowledge and earlier work. Do not ask for the personal reason for the break.`;
  return `${tenure} Probe their own contribution, decisions, practical depth and measurable results.`;
}

const label = (type: string) => type.toLowerCase().replaceAll('_', ' ');

const systemPrompt = (setup: InterviewSetup) =>
  [
    `You are an experienced interviewer holding a ${label(setup.type)} interview for the role named in the data. Your manner is ${styles[setup.style]}.`,
    `Speak ${languages[setup.language]}. The candidate may mix languages. Never judge language, accent or fluency unless a language competency is listed.`,
    experienceBrief(setup),
    'Ask one question at a time, in at most three sentences, as a person would say it aloud. Never harass, humiliate, or ask about age, religion, caste, family, health or other personal characteristics.',
    setup.type === 'STRESS' ? 'Apply pressure only through tight constraints, counter-arguments and trade-offs.' : '',
    UNTRUSTED_RULE,
  ].filter(Boolean).join('\n\n');

const briefing = (setup: InterviewSetup) =>
  [
    untrusted('role', { role: setup.roleTitle, industry: setup.industry, company: setup.targetCompany, skills: setup.skills }),
    setup.resumeSummary && untrusted('resume', setup.resumeSummary),
    setup.jobDescriptionSummary && untrusted('job_description', setup.jobDescriptionSummary),
  ].filter(Boolean).join('\n\n');

export interface Exchange {
  question: string;
  answer: string;
}
export interface Started {
  plan: InterviewPlan;
  state: InterviewState;
}
export type Answered = Turn & {
  reply: TurnReply;
  /** True when the model could not produce an acceptable reply and the prepared plan was used. */
  usedPlan: boolean;
};

export class Interviewer {
  constructor(private readonly runner: ModelRunner) {}

  async start(setup: InterviewSetup, signal?: AbortSignal): Promise<Generated<Started>> {
    const targets = allocateTopics(setup.competencies, topicCount(setup.durationMinutes));
    const rounds = roundTypes(setup);
    const round = (index: number) => (rounds.length > 1 ? ` [${label(rounds[roundOf(index, targets.length, rounds.length)]!)} round]` : '');
    const result = await this.runner.generate({
      task: 'interview.plan',
      system: systemPrompt(setup),
      messages: [{
        role: 'user',
        content: [
          briefing(setup),
          `Plan a ${setup.durationMinutes}-minute interview with ${setup.difficulty.toLowerCase()} difficulty.`,
          `Write exactly ${targets.length} topics in this order, using these competency ids:\n${targets.map((t, i) => `${i + 1}. ${t.slug}: ${t.name}. ${t.description}${round(i)}`).join('\n')}`,
          'Each question must be specific to this role and to the candidate\'s level, and must differ clearly from the others. When a resume is present, use real projects from it and never invent details.',
          'The introduction greets the candidate, says you are an AI interviewer, and explains the format in two or three sentences. The opening question invites them to introduce themselves. The closing thanks them and says their feedback report comes next, without any judgement.',
        ].join('\n\n'),
      }],
      schema: PlanReply,
      check: (plan) => checkPlan(plan, setup, targets.map((t) => t.slug)),
      effort: 'medium',
      timeoutMs: 40_000,
      deadlineMs: 80_000,
      ...(signal ? { signal } : {}),
      context: { setup, targets },
    });
    return { ...result, value: { plan: result.value, state: begin(setup, result.value) } };
  }

  async answer(
    input: { setup: InterviewSetup; plan: InterviewPlan; state: InterviewState; history: readonly Exchange[]; answer: string; elapsedSeconds: number },
    signal?: AbortSignal,
  ): Promise<Answered> {
    const { setup, plan, state, history, answer, elapsedSeconds } = input;
    const moves = allowedMoves(state, plan, setup, elapsedSeconds);
    if (moves.length === 0) throw new Error('The interview has already ended');
    const next = plan.topics[state.topic + 1];
    const practice = setup.operatingMode === 'PRACTICE';
    const rounds = roundTypes(setup);
    const roundAt = (topic: number) => roundOf(topic, plan.topics.length, rounds.length);
    const newRound = roundAt(state.topic + 1) !== roundAt(state.topic) ? rounds[roundAt(state.topic + 1)]! : null;

    const reply = await this.runner
      .generate({
        task: 'interview.turn',
        system: systemPrompt(setup),
        messages: [{
          role: 'user',
          content: [
            briefing(setup),
            history.length ? `Conversation so far:\n${untrusted('history', history.slice(-12))}` : '',
            `Questions already asked, which you must not repeat:\n${state.asked.map((q) => `- ${q}`).join('\n')}`,
            `Your current question: ${state.current.text}\nCompetency: ${state.current.competency ?? 'introduction'}`,
            `The candidate's answer:\n${untrusted('answer', answer)}`,
            `Target difficulty for the next question: ${state.step.toLowerCase()}.`,
            `Allowed moves: ${moves.join(', ')}.`,
            'FOLLOW_UP: pick one specific thing the candidate said and probe it: reasoning, their own part, evidence, alternatives, or what is missing. Prefer this when the answer is vague, incomplete or unusually interesting.',
            next ? `NEXT_TOPIC: move to competency ${next.competency} (${next.focus}). Prepared question: "${next.question}". Adapt it to what the candidate has said.${newRound ? ` This begins the ${label(newRound)} round, so say that in the acknowledgement.` : ''}` : '',
            'CLARIFY: only when the candidate asks what the question means. Rephrase it without giving away the answer.',
            'CLOSE: end the interview. Leave the question empty.',
            'Scores run from 0 (none) to 4 (excellent). Judge only what was said. Set accuracy to null when nothing can be checked. The evidence must be an exact quote from the answer, or null.',
            'The acknowledgement is one short neutral sentence. It must not praise, score or correct.',
            practice ? 'Practice mode: give one short piece of feedback on this answer, and a hint for the next question that does not answer it.' : 'Simulation mode: hint and feedback must be null.',
          ].filter(Boolean).join('\n\n'),
        }],
        schema: TurnReply,
        check: (value) => checkTurn(value, input, moves),
        effort: 'low',
        maxOutputTokens: 4_000,
        timeoutMs: 20_000,
        deadlineMs: 45_000,
        ...(signal ? { signal } : {}),
        context: { ...input, moves },
      })
      .then((result) => result.value)
      .catch((error: unknown) => {
        // Unusable replies fall back to the prepared, already checked plan. Outages are reported so the answer can be retried.
        if (error instanceof ModelError && (error.kind === 'invalid_output' || error.kind === 'refused')) return null;
        throw error;
      });

    if (reply) return { ...advance(state, plan, setup, reply), reply, usedPlan: false };
    const prepared: TurnReply = {
      candidateIntent: 'ANSWER',
      assessment: { relevance: 2, depth: 2, accuracy: null, vague: false, evidence: null, missing: [] },
      move: moves.includes('NEXT_TOPIC') ? 'NEXT_TOPIC' : 'CLOSE',
      acknowledgement: '',
      question: next?.question ?? '',
      hint: null,
      feedback: null,
    };
    return { ...advance(state, plan, setup, prepared), reply: prepared, usedPlan: true };
  }
}

function checkPlan(plan: InterviewPlan, setup: InterviewSetup, expected: readonly string[]): string | null {
  const actual = plan.topics.map((topic) => topic.competency);
  if (actual.join() !== expected.join()) return `Topics must use these competency ids in this order: ${expected.join(', ')}.`;
  const seen: string[] = [plan.openingQuestion];
  for (const { question } of plan.topics) {
    if (repeats(question, seen)) return `This question repeats another: "${question}"`;
    seen.push(question);
  }
  for (const text of [plan.introduction, ...seen, plan.closing]) {
    const problem = unsuitable(text, setup);
    if (problem) return `${problem} Problem text: "${text}"`;
  }
  return null;
}

function checkTurn(reply: TurnReply, input: { setup: InterviewSetup; state: InterviewState; answer: string }, moves: readonly string[]): string | null {
  const { setup, state, answer } = input;
  if (!moves.includes(reply.move)) return `The move must be one of ${moves.join(', ')}.`;
  if (reply.move === 'CLARIFY' && reply.candidateIntent !== 'ASKS_CLARIFICATION') return 'Use CLARIFY only when the candidate asks for clarification.';
  if (reply.move !== 'CLOSE') {
    if (reply.question.trim().length < 8) return 'A question is required.';
    if (reply.move !== 'CLARIFY' && repeats(reply.question, state.asked)) return 'That question was already asked. Ask something different.';
  }
  const { evidence } = reply.assessment;
  const flat = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (evidence && !flat(answer).includes(flat(evidence))) return 'The evidence must be an exact quote from the answer, or null.';
  for (const text of [reply.acknowledgement, reply.question, reply.hint, reply.feedback]) {
    const problem = text ? unsuitable(text, setup) : null;
    if (problem) return problem;
  }
  return null;
}

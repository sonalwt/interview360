import { mayAssumeEmployment } from '@interview360/contracts';
import { type CompetencyTarget, type CurrentQuestion, type InterviewPlan, type InterviewSetup, type InterviewState, type Move, type Step, steps, type TurnReply } from './types.js';

const MAX_FOLLOW_UPS = 2;
const MAX_CLARIFICATIONS = 2;
const SECONDS_PER_TOPIC = 150;
/** Time kept free at the end so the interview can finish properly. */
const CLOSING_SECONDS = 60;

export const topicCount = (durationMinutes: number) => Math.min(12, Math.max(2, Math.floor((durationMinutes * 60 - 2 * CLOSING_SECONDS) / SECONDS_PER_TOPIC)));

/** Chooses which competencies fit in the time available, giving more topics to heavier weights. */
export function allocateTopics(competencies: readonly CompetencyTarget[], count: number): CompetencyTarget[] {
  if (competencies.length === 0) throw new Error('An interview needs at least one competency');
  const chosen: CompetencyTarget[] = [];
  const times = new Map<string, number>();
  while (chosen.length < count) {
    const next = [...competencies].sort(
      (a, b) => b.weight / (1 + (times.get(b.slug) ?? 0)) - a.weight / (1 + (times.get(a.slug) ?? 0)) || a.slug.localeCompare(b.slug),
    )[0]!;
    chosen.push(next);
    times.set(next.slug, (times.get(next.slug) ?? 0) + 1);
  }
  return chosen;
}

/** The separate parts of the interview. A multi-round interview changes focus as it moves through them. */
export function roundTypes(setup: InterviewSetup): InterviewSetup['type'][] {
  if (setup.type !== 'MULTI_ROUND') return [setup.type];
  const employed = mayAssumeEmployment({ months: setup.experienceMonths, level: setup.experienceLevel });
  return ['HR', 'TECHNICAL', employed ? 'MANAGERIAL' : 'SITUATIONAL'];
}
export const roundOf = (topic: number, topics: number, rounds: number) => Math.min(rounds - 1, Math.max(0, Math.floor((topic * rounds) / topics)));

export function startingStep(setup: InterviewSetup): Step {
  if (setup.difficulty !== 'ADAPTIVE') return setup.difficulty;
  switch (setup.experienceLevel) {
    case 'STUDENT': case 'FRESHER': case 'CAREER_SWITCHER': return 'BEGINNER';
    case 'ENTRY': case 'JUNIOR': case 'RETURNING': return 'INTERMEDIATE';
    default: return 'ADVANCED';
  }
}

export function begin(setup: InterviewSetup, plan: InterviewPlan): InterviewState {
  return {
    status: 'ACTIVE', step: startingStep(setup), topic: -1, followUps: 0, clarifications: 0, asked: [plan.openingQuestion], coverage: {},
    current: { text: plan.openingQuestion, kind: 'INTRODUCTION', competency: null },
  };
}

/** Moves the interviewer may make now. Time and coverage are decided here, never by the model. */
export function allowedMoves(state: InterviewState, plan: InterviewPlan, setup: InterviewSetup, elapsedSeconds: number): Move[] {
  if (state.status === 'DONE') return [];
  const remaining = setup.durationMinutes * 60 - elapsedSeconds;
  if (remaining <= CLOSING_SECONDS) return ['CLOSE'];
  const result: Move[] = [];
  if (state.followUps < MAX_FOLLOW_UPS) result.push('FOLLOW_UP');
  if (state.topic + 1 < plan.topics.length) result.push('NEXT_TOPIC');
  if (state.clarifications < MAX_CLARIFICATIONS) result.push('CLARIFY');
  if (!result.includes('NEXT_TOPIC')) result.push('CLOSE');
  return result;
}

const quality = ({ assessment, candidateIntent }: TurnReply) => {
  if (candidateIntent === 'CANNOT_ANSWER') return 0;
  const parts = [assessment.relevance, assessment.depth, ...(assessment.accuracy === null ? [] : [assessment.accuracy])];
  return parts.reduce((sum, part) => sum + part, 0) / parts.length;
};

/** Raises or lowers difficulty one step at a time, and only when the candidate chose adaptive. */
function nextStep(state: InterviewState, setup: InterviewSetup, score: number): Step {
  if (setup.difficulty !== 'ADAPTIVE') return state.step;
  const change = score >= 3.2 ? 1 : score <= 1.2 ? -1 : 0;
  return steps[Math.min(steps.length - 1, Math.max(0, steps.indexOf(state.step) + change))]!;
}

export interface Turn {
  state: InterviewState;
  acknowledgement: string;
  hint: string | null;
  feedback: string | null;
  /** The closing message when the interview has just ended, otherwise the next question. */
  say: string;
}

/** Applies a checked reply to the state. Pure, so a turn can be replayed or retried safely. */
export function advance(state: InterviewState, plan: InterviewPlan, setup: InterviewSetup, reply: TurnReply): Turn {
  const practice = setup.operatingMode === 'PRACTICE';
  const shown = { acknowledgement: reply.acknowledgement, hint: practice ? reply.hint : null, feedback: practice ? reply.feedback : null };
  if (reply.move === 'CLARIFY') {
    const current: CurrentQuestion = { ...state.current, text: reply.question };
    return { ...shown, feedback: null, say: reply.question, state: { ...state, clarifications: state.clarifications + 1, current } };
  }

  const score = quality(reply);
  const { competency } = state.current;
  const coverage = { ...state.coverage };
  if (competency) {
    const previous = coverage[competency] ?? { answers: 0, total: 0 };
    coverage[competency] = { answers: previous.answers + 1, total: previous.total + score };
  }
  const base = { ...state, coverage, step: nextStep(state, setup, score), clarifications: 0 };
  if (reply.move === 'CLOSE') {
    const current: CurrentQuestion = { text: plan.closing, kind: 'CLOSING', competency: null };
    return { ...shown, say: plan.closing, state: { ...base, status: 'DONE', current } };
  }
  const following = reply.move === 'FOLLOW_UP';
  const topic = following ? state.topic : state.topic + 1;
  const current: CurrentQuestion = {
    text: reply.question,
    kind: following ? 'FOLLOW_UP' : 'CORE',
    competency: following ? competency : (plan.topics[topic]?.competency ?? null),
  };
  return {
    ...shown,
    say: reply.question,
    state: { ...base, topic, followUps: following ? state.followUps + 1 : 0, asked: [...state.asked, reply.question], current },
  };
}

import type { ExperienceLevel, InterviewConfig, Language } from '@interview360/contracts';
import { z } from 'zod';

export interface CompetencyTarget {
  slug: string;
  name: string;
  description: string;
  weight: number;
}
export interface InterviewSetup {
  roleTitle: string;
  industry: string;
  targetCompany: string | null;
  experienceLevel: ExperienceLevel;
  experienceMonths: number;
  type: InterviewConfig['type'];
  difficulty: InterviewConfig['difficulty'];
  operatingMode: InterviewConfig['operatingMode'];
  style: InterviewConfig['style'];
  language: Language;
  durationMinutes: number;
  skills: readonly string[];
  competencies: readonly CompetencyTarget[];
  /** Redacted before it reaches the engine. */
  resumeSummary: string | null;
  jobDescriptionSummary: string | null;
}

export const steps = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'] as const;
export type Step = (typeof steps)[number];
export const moves = ['FOLLOW_UP', 'NEXT_TOPIC', 'CLARIFY', 'CLOSE'] as const;
export type Move = (typeof moves)[number];

export const Topic = z.object({
  competency: z.string(),
  focus: z.string().min(3).max(200),
  question: z.string().min(8).max(500),
});
export const PlanReply = z.object({
  introduction: z.string().min(20).max(700),
  openingQuestion: z.string().min(8).max(400),
  topics: z.array(Topic).min(2).max(12),
  closing: z.string().min(10).max(400),
});
export type InterviewPlan = z.infer<typeof PlanReply>;

export const Assessment = z.object({
  relevance: z.number().int().min(0).max(4),
  depth: z.number().int().min(0).max(4),
  accuracy: z.number().int().min(0).max(4).nullable(),
  vague: z.boolean(),
  evidence: z.string().max(300).nullable(),
  missing: z.array(z.string().max(160)).max(4),
});
export type Assessment = z.infer<typeof Assessment>;
export const TurnReply = z.object({
  candidateIntent: z.enum(['ANSWER', 'ASKS_CLARIFICATION', 'CANNOT_ANSWER']),
  assessment: Assessment,
  move: z.enum(moves),
  acknowledgement: z.string().max(240),
  question: z.string().max(500),
  hint: z.string().max(300).nullable(),
  feedback: z.string().max(400).nullable(),
});
export type TurnReply = z.infer<typeof TurnReply>;

export interface CurrentQuestion {
  text: string;
  kind: 'INTRODUCTION' | 'CORE' | 'FOLLOW_UP' | 'CLARIFICATION' | 'CLOSING';
  competency: string | null;
}
export interface InterviewState {
  status: 'ACTIVE' | 'DONE';
  step: Step;
  /** Index of the current topic, or -1 during the introduction. */
  topic: number;
  followUps: number;
  clarifications: number;
  asked: string[];
  coverage: Record<string, { answers: number; total: number }>;
  current: CurrentQuestion;
}

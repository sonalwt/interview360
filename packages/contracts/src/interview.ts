import { z } from 'zod';
import type { InterviewConfig } from './schemas.js';

/** Changes whenever the wording candidates agree to changes, so consent is asked for again. */
export const AI_POLICY_VERSION = 'ai-1';
/** What can be chosen today. Other modes stay in the contract and are refused until they are built. */
export const availableModes = ['CHAT'] as const;

export const AnswerInput = z.object({
  /** Made once per answer by the client, so a repeated request is not counted twice. */
  clientId: z.uuid(),
  questionId: z.uuid(),
  text: z.string().trim().min(1).max(8000),
  durationMs: z.number().int().min(0).max(3_600_000).optional(),
});
export type AnswerInput = z.infer<typeof AnswerInput>;

export type InterviewStatus = 'PLANNING' | 'READY' | 'IN_PROGRESS' | 'INTERRUPTED' | 'EVALUATING' | 'COMPLETED' | 'ABANDONED' | 'FAILED';
export interface InterviewSummary extends Pick<InterviewConfig, 'mode' | 'type' | 'difficulty' | 'operatingMode' | 'style' | 'language' | 'experienceLevel'> {
  id: string;
  status: InterviewStatus;
  roleTitle: string;
  industryName: string;
  targetCompany: string | null;
  durationMinutes: number;
  elapsedSeconds: number;
  simulated: boolean;
  createdAt: string;
  endedAt: string | null;
}
export interface InterviewMessage {
  sequence: number;
  speaker: 'INTERVIEWER' | 'CANDIDATE' | 'SYSTEM';
  text: string;
  /** Practice mode only. */
  feedback: string | null;
  hint: string | null;
}
export interface InterviewView extends InterviewSummary {
  /** The question waiting for an answer, or null when nothing is expected. */
  questionId: string | null;
  round: { position: number; total: number; type: InterviewConfig['type'] } | null;
  messages: InterviewMessage[];
}
export interface InterviewOptions {
  simulated: boolean;
  provider: string;
  consented: boolean;
  modes: readonly InterviewConfig['mode'][];
}

export const uiLocales = ['en', 'hi', 'mr'] as const;
export type UiLocale = (typeof uiLocales)[number];
export interface ReportFile { status: 'PENDING' | 'PROCESSING' | 'READY' | 'FAILED' }
export type Confidence = 'LOW' | 'MEDIUM' | 'HIGH';
/** Scores are out of 100. Null means there was too little to judge, which is different from zero. */
export interface InterviewReport {
  overallScore: number | null;
  confidence: Confidence;
  summary: string;
  simulated: boolean;
  createdAt: string;
  strengths: string[];
  weaknesses: string[];
  competencies: { name: string; weight: number; score: number | null; confidence: Confidence; evidence: string[] }[];
  questions: {
    id: string;
    question: string;
    answer: string;
    competency: string | null;
    score: number | null;
    confidence: Confidence;
    correctPoints: string[];
    missingPoints: string[];
    improvements: string[];
    improvedAnswer: string;
    idealApproach: string;
    learningTopics: string[];
  }[];
}

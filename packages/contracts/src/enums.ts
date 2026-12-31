import { z } from 'zod';

export const experienceLevels = [
  'STUDENT', 'FRESHER', 'ENTRY', 'JUNIOR', 'MID', 'SENIOR', 'LEAD', 'MANAGER',
  'SENIOR_MANAGER', 'DIRECTOR', 'EXECUTIVE', 'CAREER_SWITCHER', 'RETURNING',
] as const;
export const interviewModes = ['VIDEO', 'VOICE', 'CHAT', 'CODING'] as const;
export const interviewTypes = [
  'HR', 'TECHNICAL', 'BEHAVIOURAL', 'MANAGERIAL', 'LEADERSHIP', 'SITUATIONAL',
  'CASE_STUDY', 'CODING', 'DOMAIN', 'STRESS', 'FINAL', 'MULTI_ROUND',
] as const;
export const difficulties = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT', 'ADAPTIVE'] as const;
export const operatingModes = ['PRACTICE', 'SIMULATION'] as const;
export const interviewerStyles = ['FRIENDLY', 'FORMAL', 'ANALYTICAL', 'TECHNICAL', 'CHALLENGING'] as const;
export const languages = ['EN', 'HI', 'MR'] as const;
export const durations = [10, 15, 20, 30, 45, 60] as const;

export const ExperienceLevel = z.enum(experienceLevels);
export type ExperienceLevel = z.infer<typeof ExperienceLevel>;
export const Language = z.enum(languages);
export type Language = z.infer<typeof Language>;

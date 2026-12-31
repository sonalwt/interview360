import type { ExperienceLevel } from './enums.js';

export interface ExperienceProfile {
  months: number;
  level: ExperienceLevel;
}

const withoutEmployment: ReadonlySet<ExperienceLevel> = new Set(['STUDENT', 'FRESHER']);
const leadership: ReadonlySet<ExperienceLevel> = new Set([
  'LEAD', 'MANAGER', 'SENIOR_MANAGER', 'DIRECTOR', 'EXECUTIVE',
]);
const needsPriorCareer: ReadonlySet<ExperienceLevel> = new Set([...leadership, 'CAREER_SWITCHER', 'RETURNING']);

/** Suggests a level from tenure alone. Candidates confirm or change it, because tenure is not seniority. */
export function suggestLevel(months: number): ExperienceLevel {
  if (months <= 0) return 'FRESHER';
  if (months < 24) return 'ENTRY';
  if (months < 48) return 'JUNIOR';
  if (months < 84) return 'MID';
  if (months < 144) return 'SENIOR';
  return 'LEAD';
}

/** Whether questions may refer to the candidate's previous jobs. */
export function mayAssumeEmployment({ months, level }: ExperienceProfile): boolean {
  return months > 0 && !withoutEmployment.has(level);
}

export function expectsLeadership(level: ExperienceLevel): boolean {
  return leadership.has(level);
}

/** Returns why a level contradicts the stated tenure, or null when they are consistent. */
export function experienceConflict({ months, level }: ExperienceProfile): string | null {
  if (level === 'FRESHER' && months > 0) return 'A fresher has no professional experience.';
  if (months === 0 && needsPriorCareer.has(level)) return 'This level needs some professional experience.';
  return null;
}

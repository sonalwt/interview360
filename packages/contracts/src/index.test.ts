import { describe, expect, it } from 'vitest';
import { InterviewConfig, experienceConflict, mayAssumeEmployment, suggestLevel } from './index.js';

const id = '01941f29-7c00-7000-8000-000000000000';
const config = {
  jobRoleId: id, experienceMonths: 0, experienceLevel: 'FRESHER', mode: 'CHAT', type: 'HR',
  difficulty: 'ADAPTIVE', operatingMode: 'PRACTICE', style: 'FRIENDLY', language: 'HI', durationMinutes: 20,
};
const valid = (override: object) => InterviewConfig.safeParse({ ...config, ...override }).success;

describe('experience', () => {
  it.each([
    [0, 'FRESHER'], [1, 'ENTRY'], [23, 'ENTRY'], [24, 'JUNIOR'], [47, 'JUNIOR'], [48, 'MID'],
    [83, 'MID'], [84, 'SENIOR'], [143, 'SENIOR'], [144, 'LEAD'],
  ] as const)('suggests a level for %i months', (months, level) => {
    expect(suggestLevel(months)).toBe(level);
  });

  it('never assumes employment for students, freshers or anyone with no tenure', () => {
    expect(mayAssumeEmployment({ months: 0, level: 'FRESHER' })).toBe(false);
    expect(mayAssumeEmployment({ months: 6, level: 'STUDENT' })).toBe(false);
    expect(mayAssumeEmployment({ months: 0, level: 'ENTRY' })).toBe(false);
    expect(mayAssumeEmployment({ months: 12, level: 'ENTRY' })).toBe(true);
  });

  it('allows seniority beyond tenure but rejects contradictions', () => {
    expect(experienceConflict({ months: 36, level: 'DIRECTOR' })).toBeNull();
    expect(experienceConflict({ months: 0, level: 'DIRECTOR' })).not.toBeNull();
    expect(experienceConflict({ months: 12, level: 'FRESHER' })).not.toBeNull();
  });
});

describe('InterviewConfig', () => {
  it('accepts a fresher HR interview', () => expect(valid({})).toBe(true));
  it('rejects unsupported durations', () => expect(valid({ durationMinutes: 17 })).toBe(false));
  it('rejects leadership interviews for freshers', () => expect(valid({ type: 'LEADERSHIP' })).toBe(false));
  it('requires enough time for several rounds', () => {
    expect(valid({ type: 'MULTI_ROUND' })).toBe(false);
    expect(valid({ type: 'MULTI_ROUND', durationMinutes: 45 })).toBe(true);
  });
});

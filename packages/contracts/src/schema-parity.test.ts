import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as contracts from './enums.js';

const schema = readFileSync(new URL('../../db/prisma/schema.prisma', import.meta.url), 'utf8');

it.each([
  ['ExperienceLevel', contracts.experienceLevels],
  ['InterviewMode', contracts.interviewModes],
  ['InterviewType', contracts.interviewTypes],
  ['Difficulty', contracts.difficulties],
  ['OperatingMode', contracts.operatingModes],
  ['InterviewerStyle', contracts.interviewerStyles],
  ['Language', contracts.languages],
])('%s matches the database', (name, values) => {
  const body = new RegExp(`enum ${name} \\{([^}]*)\\}`).exec(schema)?.[1] ?? '';
  expect(body.trim().split(/\s+/)).toEqual([...values]);
});

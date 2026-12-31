import { type ModelProvider, ModelRunner } from '@interview360/ai';
import { expect, it } from 'vitest';
import { matchSkills, mentions, readJobDescription, readResume, SimulatorProvider } from './index.js';

const answering = (reply: object) => new ModelRunner([{ name: 'f', model: 'f', simulated: false, complete: async () => ({ text: JSON.stringify(reply), model: 'f', usage: { inputTokens: 0, outputTokens: 0 } }) } satisfies ModelProvider]);
const text = 'B.Sc. Nursing, City College, 2025\nWard trainee at Sunrise Hospital\nSkills: C++, C#, Wound care\nProject: Hand hygiene audit';

it('drops everything the resume does not say', async () => {
  const { value } = await readResume(answering({
    education: [{ qualification: 'B.Sc. Nursing', institution: 'City  College', year: '2025' }, { qualification: 'PhD Nursing', institution: null, year: null }],
    experience: [{ title: 'Ward Trainee', organisation: 'Apollo Hospital', period: '2019-2024', description: 'Helped' }, { title: 'Head Nurse', organisation: null, period: null, description: '' }],
    projects: [{ name: 'Hand hygiene audit', description: '' }], skills: ['C++', 'Java', 'Wound care', 'C++'], certifications: ['CPR'], achievements: [],
  }), text);
  expect(value.education).toEqual([{ qualification: 'B.Sc. Nursing', institution: 'City  College', year: '2025' }]);
  expect(value.experience).toEqual([{ title: 'Ward Trainee', organisation: null, period: null, description: 'Helped' }]);
  expect(value).toMatchObject({ skills: ['C++', 'Wound care'], certifications: [], projects: [{ name: 'Hand hygiene audit' }] });
});

it('matches whole words, including symbols and Devanagari', () => {
  expect(mentions('Knows JavaScript', 'Java')).toBe(false);
  expect(mentions('C, C++ and C#', 'C#')).toBe(true);
  expect(mentions('Only C here', 'C++')).toBe(false);
  expect(mentions('कौशल्य: रुग्णसेवा', 'रुग्णसेवा')).toBe(true);
  expect(matchSkills(['Wound care', 'Excel'], text)).toEqual({ found: ['Wound care'], missing: ['Excel'] });
});

it('keeps only skills that a job description names', async () => {
  const { value } = await readJobDescription(answering({ responsibilities: ['Care'], requiredSkills: ['Wound care', 'Python'], preferredSkills: ['Wound care', 'C++'], experience: null }), text);
  expect(value).toMatchObject({ requiredSkills: ['Wound care'], preferredSkills: ['C++'] });
});

it('the simulator copies a skills line and invents nothing', async () => {
  const { value } = await readResume(new ModelRunner([new SimulatorProvider()]), text);
  expect(value).toMatchObject({ skills: ['C++', 'C#', 'Wound care'], experience: [], education: [] });
});

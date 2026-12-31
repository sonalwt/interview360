import { type Generated, type ModelRunner, UNTRUSTED_RULE, untrusted } from '@interview360/ai';
import { JobDescriptionData, ResumeData } from '@interview360/contracts';

export const DOCUMENT_VERSION = 'documents-1';
const MAX_CHARS = 30_000;
const plain = (text: string) => ` ${text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}+#]+/gu, ' ').trim()} `;

/** Whether the document really contains these words, ignoring case, spacing and punctuation. */
export function mentions(text: string, value: string): boolean {
  const needle = plain(value);
  return needle.trim().length > 0 && plain(text).includes(needle);
}

/** Drops every name, title and skill that the document does not contain, so nothing invented reaches the candidate. */
export function groundResume(data: ResumeData, text: string): ResumeData {
  const real = (value: string) => mentions(text, value);
  const orNull = (value: string | null) => (value !== null && real(value) ? value : null);
  const distinct = (values: string[]) => [...new Set(values)].filter(real);
  return {
    education: data.education.filter((e) => real(e.qualification)).map((e) => ({ ...e, institution: orNull(e.institution), year: orNull(e.year) })),
    experience: data.experience.filter((e) => real(e.title)).map((e) => ({ ...e, organisation: orNull(e.organisation), period: orNull(e.period) })),
    projects: data.projects.filter((p) => real(p.name)),
    skills: distinct(data.skills),
    certifications: distinct(data.certifications),
    achievements: distinct(data.achievements),
  };
}

const system = `You extract facts from documents for an interview practice service.\n\n${UNTRUSTED_RULE}`;
const limits = { effort: 'low', maxOutputTokens: 16_000, timeoutMs: 90_000, deadlineMs: 240_000 } as const;

/** The text must already be redacted. */
export async function readResume(runner: ModelRunner, fullText: string): Promise<Generated<ResumeData>> {
  const text = fullText.slice(0, MAX_CHARS);
  const result = await runner.generate({
    ...limits, system, task: 'resume.parse', schema: ResumeData, context: { text },
    messages: [{
      role: 'user',
      content: `${untrusted('resume', text)}\n\nExtract education, experience, projects, skills, certifications and achievements. Copy names, titles, skills, achievements and dates exactly as written. Use null or an empty list for anything the resume does not state. Never guess, complete or improve it. Include technologies under skills. Keep descriptions short and close to the original wording.`,
    }],
  });
  return { ...result, value: groundResume(result.value, text) };
}

export async function readJobDescription(runner: ModelRunner, fullText: string): Promise<Generated<JobDescriptionData>> {
  const text = fullText.slice(0, MAX_CHARS);
  const result = await runner.generate({
    ...limits, system, task: 'job.parse', schema: JobDescriptionData, context: { text },
    messages: [{
      role: 'user',
      content: `${untrusted('job_description', text)}\n\nExtract the responsibilities, required skills, preferred skills and stated experience. Copy skill names exactly as written, one skill per item. Use null or an empty list for anything that is not stated.`,
    }],
  });
  const real = (values: string[]) => [...new Set(values)].filter((value) => mentions(text, value));
  const requiredSkills = real(result.value.requiredSkills);
  return { ...result, value: { ...result.value, requiredSkills, preferredSkills: real(result.value.preferredSkills).filter((skill) => !requiredSkills.includes(skill)) } };
}

/** Splits required skills by whether the candidate's own words mention them. */
export function matchSkills(required: readonly string[], background: string) {
  return { found: required.filter((skill) => mentions(background, skill)), missing: required.filter((skill) => !mentions(background, skill)) };
}

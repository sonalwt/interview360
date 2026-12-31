import { type Generated, type ModelRunner, UNTRUSTED_RULE, untrusted } from '@interview360/ai';
import type { ExperienceLevel } from '@interview360/contracts';
import { z } from 'zod';

export interface CustomRole {
  roleTitle: string;
  industry: string;
  description: string | null;
  experienceLevel: ExperienceLevel;
  experienceMonths: number;
}
const FrameworkReply = z.object({
  competencies: z.array(z.object({
    name: z.string().trim().min(3).max(60),
    description: z.string().trim().min(10).max(240),
    importance: z.number().int().min(1).max(10),
  })).min(4).max(7),
  skills: z.array(z.string().trim().min(2).max(60)).min(3).max(12),
});
export interface Framework {
  competencies: { name: string; description: string; weight: number }[];
  skills: string[];
}

/** Converts importance to whole-number weights totalling 100, giving leftovers to the largest remainders. */
export function toWeights(importance: readonly number[]): number[] {
  const total = importance.reduce((sum, value) => sum + value, 0);
  const exact = importance.map((value) => (value / total) * 100);
  const weights = exact.map(Math.floor);
  const spare = 100 - weights.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, index) => ({ index, rest: value - Math.floor(value) })).sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order.slice(0, spare)) weights[index]! += 1;
  return weights;
}

/** Creates the competencies used to interview for a role the catalogue does not cover yet. */
export async function designFramework(runner: ModelRunner, role: CustomRole): Promise<Generated<Framework>> {
  const result = await runner.generate({
    task: 'catalog.framework',
    system: `You design competency frameworks for job interviews.\n\n${UNTRUSTED_RULE}`,
    messages: [{
      role: 'user',
      content: [
        untrusted('role', role),
        'List the 4 to 7 competencies that matter most for this role at this experience level, with importance from 1 to 10, and the 3 to 12 main skills.',
        'Be specific to the work. Each competency must be observable in an interview and different from the others. Do not use personality, appearance, accent or fluency as competencies, unless the job itself depends on language.',
        'For a student or fresher, weight fundamentals and learning ability. For leaders, weight strategy, people and decisions.',
      ].join('\n\n'),
    }],
    schema: FrameworkReply,
    check: ({ competencies }) => (new Set(competencies.map((c) => c.name.toLowerCase())).size < competencies.length ? 'Competency names must be different.' : null),
    effort: 'low',
    timeoutMs: 25_000,
    deadlineMs: 45_000,
    context: role,
  });
  const weights = toWeights(result.value.competencies.map((c) => c.importance));
  const competencies = result.value.competencies.map(({ name, description }, index) => ({ name, description, weight: weights[index]! }));
  return { ...result, value: { competencies, skills: [...new Set(result.value.skills)] } };
}

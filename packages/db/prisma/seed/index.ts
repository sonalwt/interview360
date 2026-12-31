import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createPrismaClient, type ExperienceLevel, type InterviewType, type Difficulty } from '../../dist/index.js';
import { baseWeights, competencies, questions, roles, weightsFor } from './catalog.ts';

const envFile = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const slugify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const db = createPrismaClient(process.env.DATABASE_URL ?? '');
const allLevels = Object.keys(baseWeights) as ExperienceLevel[];
const groups: Record<string, ExperienceLevel[]> = {
  all: allLevels,
  early: ['STUDENT', 'FRESHER'],
  experienced: allLevels.filter((level) => level !== 'STUDENT' && level !== 'FRESHER'),
  leading: ['LEAD', 'MANAGER', 'SENIOR_MANAGER', 'DIRECTOR', 'EXECUTIVE'],
};

// Existing rows are left as they are, so re-running never overwrites administrators' edits.
try {
  await db.$transaction(
    async (tx) => {
      const competencyIds = new Map<string, string>();
      for (const [slug, [name, description]] of Object.entries(competencies)) {
        const row = await tx.competency.upsert({ where: { slug }, create: { slug, name, description }, update: {} });
        competencyIds.set(slug, row.id);
      }
      const competencyId = (slug: string) => {
        const id = competencyIds.get(slug);
        if (!id) throw new Error(`Unknown competency ${slug}`);
        return id;
      };

      const skillNames = [...new Set(roles.flatMap((row) => row[5]))];
      await tx.skill.createMany({ data: skillNames.map((name) => ({ slug: slugify(name), name })), skipDuplicates: true });
      const skillIds = new Map((await tx.skill.findMany()).map((skill) => [skill.slug, skill.id]));

      const industryOrder = [...new Set(roles.map((row) => row[0]))];
      for (const [industryName, domainName, specialisationName, roleName, family, skills, supportsCoding = false] of roles) {
        const industry = await tx.industry.upsert({
          where: { slug: slugify(industryName) },
          create: { slug: slugify(industryName), name: industryName, sortOrder: industryOrder.indexOf(industryName) },
          update: {},
        });
        const domain = await tx.domain.upsert({
          where: { industryId_slug: { industryId: industry.id, slug: slugify(domainName) } },
          create: { industryId: industry.id, slug: slugify(domainName), name: domainName },
          update: {},
        });
        const specialisation = await tx.specialisation.upsert({
          where: { domainId_slug: { domainId: domain.id, slug: slugify(specialisationName) } },
          create: { domainId: domain.id, slug: slugify(specialisationName), name: specialisationName },
          update: {},
        });
        const key = { specialisationId: specialisation.id, slug: slugify(roleName) };
        if (await tx.jobRole.findUnique({ where: { specialisationId_slug: key } })) continue;
        const role = await tx.jobRole.create({ data: { ...key, name: roleName, supportsCoding } });
        await tx.jobRoleSkill.createMany({
          data: skills.map((name) => ({ jobRoleId: role.id, skillId: skillIds.get(slugify(name))! })),
        });
        await tx.roleCompetency.createMany({
          data: allLevels.flatMap((level) =>
            Object.entries(weightsFor(family, level)).map(([slug, weight]) => ({
              jobRoleId: role.id, competencyId: competencyId(slug), level, weight,
            })),
          ),
        });
      }

      for (const question of questions) {
        if (await tx.bankQuestion.findFirst({ where: { jobRoleId: null, text: question.text } })) continue;
        await tx.bankQuestion.create({
          data: {
            competencyId: competencyId(question.competency),
            levels: groups[question.levels] ?? [],
            types: question.types as InterviewType[],
            difficulty: question.difficulty as Difficulty,
            text: question.text,
            assumesEmployment: question.employment,
            expectedPoints: question.points,
          },
        });
      }
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
  const [industries, jobRoles, skills, weights, bank] = await Promise.all([
    db.industry.count(), db.jobRole.count(), db.skill.count(), db.roleCompetency.count(), db.bankQuestion.count(),
  ]);
  console.log({ industries, jobRoles, skills, weights, bank });
} finally {
  await db.$disconnect();
}

import { z } from 'zod';
import * as e from './enums.js';
import { experienceConflict, mayAssumeEmployment } from './experience.js';

const name = z.string().trim().min(2).max(120);
const experienceMonths = z.number().int().min(0).max(840);

const checkExperience = (
  value: { experienceMonths: number; experienceLevel: e.ExperienceLevel },
  ctx: z.RefinementCtx,
) => {
  const conflict = experienceConflict({ months: value.experienceMonths, level: value.experienceLevel });
  if (conflict) ctx.addIssue({ code: 'custom', path: ['experienceLevel'], message: conflict });
};

export const EducationEntry = z.object({
  qualification: name,
  institution: name.optional(),
  year: z.number().int().min(1950).max(2100).optional(),
});

export const ProfileInput = z
  .object({
    ageConfirmed: z.literal(true, 'You must be 18 or older to use this service.'),
    country: z.string().regex(/^[A-Z]{2}$/),
    uiLanguage: e.Language,
    interviewLanguage: e.Language,
    education: z.array(EducationEntry).max(10),
    skills: z.array(z.string().trim().min(1).max(60)).max(50),
    experienceMonths,
    experienceLevel: e.ExperienceLevel,
    hasLedPeople: z.boolean(),
    responsibilities: z.string().trim().max(2000).optional(),
    industryId: z.uuid(),
    specialisationId: z.uuid(),
    jobRoleId: z.uuid(),
  })
  .superRefine(checkExperience);
export type ProfileInput = z.infer<typeof ProfileInput>;

export const CustomRoleInput = z.object({
  industryId: z.uuid().optional(),
  industryName: name,
  domainName: name,
  specialisationName: name,
  roleName: name,
  description: z.string().trim().max(1000).optional(),
});
export type CustomRoleInput = z.infer<typeof CustomRoleInput>;

export const InterviewConfig = z
  .object({
    jobRoleId: z.uuid(),
    targetCompany: z.string().trim().max(120).optional(),
    experienceMonths,
    experienceLevel: e.ExperienceLevel,
    mode: z.enum(e.interviewModes),
    type: z.enum(e.interviewTypes),
    difficulty: z.enum(e.difficulties),
    operatingMode: z.enum(e.operatingModes),
    style: z.enum(e.interviewerStyles),
    language: e.Language,
    durationMinutes: z.literal(e.durations),
    resumeId: z.uuid().optional(),
    jobDescriptionId: z.uuid().optional(),
  })
  .superRefine((value, ctx) => {
    checkExperience(value, ctx);
    if (value.type === 'MULTI_ROUND' && value.durationMinutes < 30) {
      ctx.addIssue({ code: 'custom', path: ['durationMinutes'], message: 'A multi-round interview needs at least 30 minutes.' });
    }
    const employed = mayAssumeEmployment({ months: value.experienceMonths, level: value.experienceLevel });
    if (!employed && (value.type === 'MANAGERIAL' || value.type === 'LEADERSHIP')) {
      ctx.addIssue({ code: 'custom', path: ['type'], message: 'This interview type needs professional experience.' });
    }
  });
export type InterviewConfig = z.infer<typeof InterviewConfig>;

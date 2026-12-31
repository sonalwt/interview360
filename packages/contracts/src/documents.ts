import { z } from 'zod';

const line = z.string().trim().min(1).max(160);
const detail = z.string().trim().max(1500);
const list = z.array(line).max(60);

/** What a resume says. Candidates check and correct it before it is used. */
export const ResumeData = z.object({
  education: z.array(z.object({ qualification: line, institution: line.nullable(), year: z.string().trim().max(40).nullable() })).max(10),
  experience: z.array(z.object({ title: line, organisation: line.nullable(), period: z.string().trim().max(80).nullable(), description: detail })).max(20),
  projects: z.array(z.object({ name: line, description: detail })).max(20),
  skills: list,
  certifications: list,
  achievements: z.array(z.string().trim().min(1).max(400)).max(30),
});
export type ResumeData = z.infer<typeof ResumeData>;

export const JobDescriptionData = z.object({
  responsibilities: z.array(z.string().trim().min(1).max(400)).max(20),
  requiredSkills: z.array(line).max(30),
  preferredSkills: z.array(line).max(30),
  experience: z.string().trim().max(200).nullable(),
});
export type JobDescriptionData = z.infer<typeof JobDescriptionData>;

export const JobDescriptionInput = z.object({
  title: z.string().trim().min(2).max(160),
  company: z.string().trim().max(120).optional(),
  text: z.string().trim().min(80).max(30_000),
});
export type JobDescriptionInput = z.infer<typeof JobDescriptionInput>;

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export type DocumentStatus = 'PENDING' | 'PROCESSING' | 'READY' | 'FAILED';
export type DocumentError = 'INFECTED' | 'UNREADABLE' | 'NO_TEXT' | 'UNAVAILABLE';
export interface ResumeView {
  id: string;
  fileName: string;
  status: DocumentStatus;
  error: DocumentError | null;
  confirmed: boolean;
  createdAt: string;
  data: ResumeData | null;
}
export interface JobDescriptionView {
  id: string;
  title: string;
  company: string | null;
  status: DocumentStatus;
  error: DocumentError | null;
  createdAt: string;
  data: JobDescriptionData | null;
  /** Required skills found, or not found, in the candidate's profile and confirmed resumes. */
  match: { found: string[]; missing: string[] } | null;
}

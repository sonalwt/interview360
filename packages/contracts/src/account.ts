import { z } from 'zod';

export const contactTopics = ['QUESTION', 'PROBLEM', 'BILLING', 'PRIVACY', 'OTHER'] as const;
export const ContactInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(254),
  topic: z.enum(contactTopics),
  message: z.string().trim().min(20).max(4000),
});
export type ContactInput = z.infer<typeof ContactInput>;

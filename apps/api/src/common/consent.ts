import { AI_POLICY_VERSION } from '@interview360/contracts';
import type { PrismaClient } from '@interview360/db';

/** The latest choice counts, and only for the wording that is current. */
export async function hasAiConsent(db: PrismaClient, userId: string): Promise<boolean> {
  const latest = await db.userConsent.findFirst({ where: { userId, type: 'AI_PROCESSING' }, orderBy: { createdAt: 'desc' }, select: { granted: true, policyVersion: true } });
  return Boolean(latest?.granted && latest.policyVersion === AI_POLICY_VERSION);
}

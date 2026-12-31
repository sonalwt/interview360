import { ProfileInput } from '@interview360/contracts';
import type { PrismaClient } from '@interview360/db';
import { BadRequestException, Body, Controller, Get, Inject, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { type CurrentUser, User } from '../common/access.js';
import { ZodPipe } from '../common/http.js';
import { DB } from '../tokens.js';

const Consent = z.object({
  type: z.enum(['TERMS', 'PRIVACY', 'AI_PROCESSING', 'CAMERA', 'MICROPHONE', 'SPEECH_PROVIDER', 'RECORDING', 'MARKETING']),
  policyVersion: z.string().trim().min(1).max(40),
  granted: z.boolean(),
});

@ApiTags('Profile')
@Controller('v1')
export class ProfileController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  @Get('me')
  async me(@User() user: CurrentUser) {
    const profile = await this.db.userProfile.findUnique({
      where: { userId: user.id }, include: { jobRole: { select: { name: true } }, industry: { select: { name: true } } },
    });
    return { ...user, onboarded: Boolean(profile?.onboardedAt), profile };
  }

  @Put('profile')
  async save(@User() user: CurrentUser, @Body(new ZodPipe(ProfileInput)) input: ProfileInput) {
    const visible = { OR: [{ status: 'ACTIVE' as const }, { status: 'PENDING_REVIEW' as const, createdById: user.id }] };
    const role = await this.db.jobRole.findFirst({
      where: {
        id: input.jobRoleId,
        ...visible,
        specialisation: { id: input.specialisationId, ...visible, domain: { ...visible, industry: { id: input.industryId, ...visible } } },
      },
      select: { id: true },
    });
    if (!role) throw new BadRequestException('That role is not available in the selected industry.');

    const { ageConfirmed: _confirmed, responsibilities, education, ...fields } = input;
    const now = new Date();
    const data = {
      ...fields,
      education: education.map((entry) => ({ ...entry })),
      responsibilities: responsibilities || null,
    };
    return this.db.$transaction(async (tx) => {
      await tx.userProfile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, ...data, ageConfirmedAt: now, onboardedAt: now },
        update: data,
      });
      await tx.userProfile.updateMany({ where: { userId: user.id, onboardedAt: null }, data: { onboardedAt: now } });
      await tx.userProfile.updateMany({ where: { userId: user.id, ageConfirmedAt: null }, data: { ageConfirmedAt: now } });
      return tx.userProfile.findUniqueOrThrow({ where: { userId: user.id } });
    });
  }

  @Get('consents')
  consents(@User() user: CurrentUser) {
    return this.db.userConsent.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  @Post('consents')
  consent(@User() user: CurrentUser, @Body(new ZodPipe(Consent)) input: z.infer<typeof Consent>) {
    return this.db.userConsent.create({ data: { userId: user.id, ...input } });
  }
}

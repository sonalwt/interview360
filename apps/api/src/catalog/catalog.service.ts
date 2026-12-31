import type { CustomRoleInput } from '@interview360/contracts';
import { type CatalogStatus, type Prisma, type PrismaClient } from '@interview360/db';
import { ConflictException, HttpException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CurrentUser } from '../common/access.js';
import { DB } from '../tokens.js';

const MAX_PENDING_PER_USER = 20;
const summary = { id: true, name: true, status: true } as const;

/** Approved entries, plus the candidate's own entries that are still waiting for review. */
export const visibleTo = (userId: string) => ({
  OR: [{ status: 'ACTIVE' as const }, { status: 'PENDING_REVIEW' as const, createdById: userId }],
});

export function slugify(name: string): string {
  const slug = name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  if (!slug) throw new ConflictException('Please use letters or numbers in the name.');
  return slug;
}

@Injectable()
export class CatalogService {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  industries(userId: string) {
    return this.db.industry.findMany({
      where: visibleTo(userId),
      select: { ...summary, slug: true, description: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async industry(userId: string, id: string) {
    const visible = visibleTo(userId);
    const industry = await this.db.industry.findFirst({
      where: { id, ...visible },
      select: {
        ...summary,
        domains: {
          where: visible,
          orderBy: { name: 'asc' },
          select: {
            ...summary,
            specialisations: {
              where: visible,
              orderBy: { name: 'asc' },
              select: { ...summary, jobRoles: { where: visible, orderBy: { name: 'asc' }, select: { ...summary, supportsCoding: true } } },
            },
          },
        },
      },
    });
    if (!industry) throw new NotFoundException('Industry not found.');
    return industry;
  }

  searchRoles(userId: string, query: string) {
    const visible = visibleTo(userId);
    return this.db.jobRole.findMany({
      where: {
        AND: [
          visible,
          { specialisation: { AND: [visible, { domain: { AND: [visible, { industry: visible }] } }] } },
          { OR: [{ name: { contains: query, mode: 'insensitive' } }, { skills: { some: { skill: { name: { contains: query, mode: 'insensitive' } } } } }] },
        ],
      },
      select: {
        ...summary,
        supportsCoding: true,
        specialisation: { select: { id: true, name: true, domain: { select: { industry: { select: { id: true, name: true } } } } } },
      },
      orderBy: { name: 'asc' },
      take: 20,
    });
  }

  /** Reuses approved or own entries at each level, and creates only what is missing. */
  createCustomRole(userId: string, input: CustomRoleInput) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "users" WHERE "id" = ${userId} FOR UPDATE`;
      const pending = await tx.jobRole.count({ where: { createdById: userId, status: 'PENDING_REVIEW' } });
      if (pending >= MAX_PENDING_PER_USER) throw new HttpException('You have reached the limit for roles awaiting review.', 429);

      const visible = visibleTo(userId);
      const own = { createdById: userId, status: 'PENDING_REVIEW' as const };
      // Private entries carry the owner in their slug, so two people can propose the same name.
      const named = (name: string) => ({ name, slug: `${slugify(name)}~${userId}` });
      const matching = (name: string) => ({ ...visible, name: { equals: name, mode: 'insensitive' as const } });

      const industry =
        (await tx.industry.findFirst({ where: input.industryId ? { id: input.industryId, ...visible } : matching(input.industryName) })) ??
        (input.industryId ? null : await tx.industry.create({ data: { ...named(input.industryName), ...own, sortOrder: 1000 } }));
      if (!industry) throw new NotFoundException('Industry not found.');

      const domain =
        (await tx.domain.findFirst({ where: { industryId: industry.id, ...matching(input.domainName) } })) ??
        (await tx.domain.create({ data: { industryId: industry.id, ...named(input.domainName), ...own } }));
      const specialisation =
        (await tx.specialisation.findFirst({ where: { domainId: domain.id, ...matching(input.specialisationName) } })) ??
        (await tx.specialisation.create({ data: { domainId: domain.id, ...named(input.specialisationName), ...own } }));

      const select = { ...summary, specialisationId: true } as const;
      const existing = await tx.jobRole.findFirst({ where: { specialisationId: specialisation.id, ...matching(input.roleName) }, select });
      const role =
        existing ??
        (await tx.jobRole.create({
          data: { specialisationId: specialisation.id, ...named(input.roleName), description: input.description ?? null, ...own },
          select,
        }));
      return { ...role, industryId: industry.id };
    });
  }

  pendingRoles() {
    return this.db.jobRole.findMany({
      where: { status: 'PENDING_REVIEW' },
      select: {
        ...summary, description: true, createdAt: true,
        specialisation: { select: { ...summary, domain: { select: { ...summary, industry: { select: summary } } } } },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
  }

  /** Approving a role also approves its pending parents; rejecting it affects the role alone. */
  review(actor: CurrentUser, roleId: string, approve: boolean) {
    return this.db.$transaction(async (tx) => {
      const status: CatalogStatus = approve ? 'ACTIVE' : 'REJECTED';
      const { count } = await tx.jobRole.updateMany({ where: { id: roleId, status: 'PENDING_REVIEW' }, data: { status } });
      if (count === 0) throw new ConflictException('This role is not waiting for review.');
      const role = await tx.jobRole.findUniqueOrThrow({ where: { id: roleId }, include: { specialisation: { include: { domain: true } } } });
      if (approve) {
        const { specialisation } = role;
        const pending = { status: 'PENDING_REVIEW' as const };
        await tx.specialisation.updateMany({ where: { id: specialisation.id, ...pending }, data: { status } });
        await tx.domain.updateMany({ where: { id: specialisation.domainId, ...pending }, data: { status } });
        await tx.industry.updateMany({ where: { id: specialisation.domain.industryId, ...pending }, data: { status } });
      }
      const metadata: Prisma.InputJsonObject = { name: role.name, decision: status };
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'catalog.role.review', targetType: 'job_role', targetId: roleId, metadata } });
      return { id: role.id, name: role.name, status };
    });
  }
}

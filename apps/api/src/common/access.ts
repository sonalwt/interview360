import type { PrismaClient, UserRole } from '@interview360/db';
import {
  type CanActivate, type ExecutionContext, ForbiddenException, HttpException, Inject, Injectable,
  SetMetadata, UnauthorizedException, createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { fromNodeHeaders } from 'better-auth/node';
import type { Request, Response } from 'express';
import type { Auth } from '../auth.js';
import { AUTH, DB, LIMITER } from '../tokens.js';
import type { RateLimiter } from './rate-limiter.js';

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}
type AuthedRequest = Request & { user?: CurrentUser };

const PUBLIC = 'access:public';
const ROLES = 'access:roles';
export const Public = () => SetMetadata(PUBLIC, true);
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);
export const User = createParamDecorator((_: unknown, context: ExecutionContext): CurrentUser => {
  const user = context.switchToHttp().getRequest<AuthedRequest>().user;
  if (!user) throw new UnauthorizedException();
  return user;
});

/** Denies every route by default. Role and suspension are read from the database, so changes apply at once. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(DB) private readonly db: PrismaClient,
    @Inject(LIMITER) private readonly limiter: RateLimiter,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<AuthedRequest>();
    const session = await this.auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (!session) throw new UnauthorizedException('Please sign in.');

    const user = await this.db.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, name: true, email: true, role: true, emailVerified: true, suspendedAt: true, deletedAt: true },
    });
    if (!user || user.deletedAt) throw new UnauthorizedException('Please sign in.');
    if (user.suspendedAt) throw new ForbiddenException('This account is suspended. Please contact support.');
    if (!user.emailVerified) throw new ForbiddenException('Please verify your email address.');

    const limit = await this.limiter.consume(`api:${user.id}`, { window: 60, max: 180 });
    if (!limit.allowed) {
      http.getResponse<Response>().setHeader('Retry-After', String(limit.retryAfter));
      throw new HttpException('Too many requests. Please wait a moment.', 429);
    }

    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES, targets);
    if (roles && !roles.includes(user.role)) throw new ForbiddenException('You do not have access to this.');
    request.user = { id: user.id, name: user.name, email: user.email, role: user.role };
    return true;
  }
}

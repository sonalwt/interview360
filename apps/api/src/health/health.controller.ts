import type { PrismaClient } from '@interview360/db';
import { Controller, Get, Inject, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Redis } from 'ioredis';
import { Public } from '../common/access.js';
import { DB, REDIS } from '../tokens.js';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger('Health');

  constructor(@Inject(DB) private readonly db: PrismaClient, @Inject(REDIS) private readonly redis: Redis) {}

  @Get('live')
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready() {
    const [database, redis] = await Promise.allSettled([this.db.$queryRaw`SELECT 1`, this.redis.ping()]);
    const checks = { database: database.status === 'fulfilled', redis: redis.status === 'fulfilled' };
    if (checks.database && checks.redis) return { status: 'ok', checks };
    this.logger.error(`Not ready: ${JSON.stringify(checks)}`);
    throw new ServiceUnavailableException({ message: 'Not ready', checks });
  }
}

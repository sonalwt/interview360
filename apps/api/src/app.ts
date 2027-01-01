import type { ModelProvider } from '@interview360/ai';
import type { AppConfig } from '@interview360/config';
import { createPrismaClient, type PrismaClient } from '@interview360/db';
import { type DynamicModule, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { toNodeHandler } from 'better-auth/node';
import helmet from 'helmet';
import { Redis } from 'ioredis';
import { AccountController } from './account/account.controller.js';
import { AccountService } from './account/account.service.js';
import { AiService, createProviders } from './ai/ai.service.js';
import { type Auth, createAuth } from './auth.js';
import { CatalogAdminController, CatalogController } from './catalog/catalog.controller.js';
import { CatalogService } from './catalog/catalog.service.js';
import { AccessGuard } from './common/access.js';
import { ErrorFilter, requestContext, requireTrustedOrigin } from './common/http.js';
import { RateLimiter } from './common/rate-limiter.js';
import { HealthController } from './health/health.controller.js';
import { PublicController } from './health/public.controller.js';
import { JobDescriptionController, ResumeController } from './documents/document.controller.js';
import { DocumentService } from './documents/document.service.js';
import { ReportService } from './reports/report.service.js';
import { FileStore } from './documents/file-store.js';
import { InterviewController, TemplateController } from './interview/interview.controller.js';
import { InterviewService } from './interview/interview.service.js';
import { JobQueue } from './jobs/queue.js';
import type { SendMail } from './mailer.js';
import { ProfileController } from './profile/profile.controller.js';
import { AUTH, CONFIG, DB, FILES, JOBS, LIMITER, MAIL, MODEL_PROVIDERS, REDIS } from './tokens.js';

@Injectable()
class Connections implements OnApplicationShutdown {
  constructor(@Inject(DB) private readonly db: PrismaClient, @Inject(REDIS) private readonly redis: Redis, @Inject(JOBS) private readonly jobs: JobQueue) {}

  async onApplicationShutdown() {
    await this.jobs.close().catch(() => undefined);
    await Promise.allSettled([this.db.$disconnect(), this.redis.quit()]);
  }
}

export interface AppOverrides { sendMail?: SendMail; models?: ModelProvider[] }

@Module({})
class AppModule {
  static create(config: AppConfig, { sendMail, models = createProviders(config) }: AppOverrides): DynamicModule {
    const db = createPrismaClient(config.DATABASE_URL);
    const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2, connectTimeout: 5_000, commandTimeout: 3_000 });
    redis.on('error', (error: Error) => console.error(`Redis: ${error.message}`));
    const limiter = new RateLimiter(redis);
    const jobs = new JobQueue(redis);
    const mail = sendMail ?? jobs.mail;
    return {
      module: AppModule,
      controllers: [HealthController, PublicController, ProfileController, CatalogController, CatalogAdminController, InterviewController, TemplateController, ResumeController, JobDescriptionController, AccountController],
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: DB, useValue: db },
        { provide: REDIS, useValue: redis },
        { provide: LIMITER, useValue: limiter },
        { provide: FILES, useValue: new FileStore(config.STORAGE_DIR, config.AUTH_SECRET) },
        { provide: JOBS, useValue: jobs },
        { provide: MODEL_PROVIDERS, useValue: models },
        { provide: AUTH, useValue: createAuth(config, db, limiter, mail) },
        { provide: MAIL, useValue: mail },
        { provide: APP_GUARD, useClass: AccessGuard },
        { provide: APP_FILTER, useClass: ErrorFilter },
        CatalogService,
        AiService,
        InterviewService,
        DocumentService,
        ReportService,
        AccountService,
        Connections,
      ],
    };
  }
}

export async function createApp(config: AppConfig, overrides: AppOverrides = {}) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.create(config, overrides), {
    bodyParser: false,
    logger: config.NODE_ENV === 'test' ? ['error', 'fatal'] : ['log', 'warn', 'error', 'fatal'],
  });
  app.disable('x-powered-by');
  app.use(helmet());
  app.enableCors({ origin: config.WEB_URL, credentials: true, maxAge: 600 });
  app.use(requestContext);

  // The auth handler reads the raw body, so it is mounted ahead of the JSON parser.
  app.use('/api/auth', toNodeHandler(app.get<Auth>(AUTH)));
  app.use(requireTrustedOrigin(config.WEB_URL));
  app.useBodyParser('json', { limit: '256kb' });
  app.enableShutdownHooks();

  if (config.NODE_ENV !== 'production') {
    const options = new DocumentBuilder().setTitle(`${config.APP_NAME} API`).setVersion('1').addCookieAuth('i360.session_token').build();
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, options));
  }
  return app;
}

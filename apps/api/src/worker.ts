import type { ModelProvider } from '@interview360/ai';
import type { AppConfig } from '@interview360/config';
import { createPrismaClient } from '@interview360/db';
import { type Job, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { AiService, createProviders } from './ai/ai.service.js';
import { EvaluationService } from './interview/evaluation.service.js';
import { JobQueue, type Jobs, QUEUE } from './jobs/queue.js';
import { createMailer, type SendMail } from './mailer.js';

export interface WorkerOverrides { sendMail?: SendMail; models?: ModelProvider[] }

/** Runs background jobs in their own process, so slow assessments never hold up the API. */
export async function startWorker(config: AppConfig, { sendMail = createMailer(config), models = createProviders(config) }: WorkerOverrides = {}) {
  const db = createPrismaClient(config.DATABASE_URL, 5);
  const report = (error: Error) => console.error(`Redis: ${error.message}`);
  // Workers wait for new jobs with long blocking calls, which must not be cut off by a retry limit.
  const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null }).on('error', report);
  const queue = new JobQueue(redis);
  const evaluations = new EvaluationService(db, new AiService(models, db));

  const handlers: { [K in keyof Jobs]: (data: Jobs[K]) => Promise<void> } = {
    mail: sendMail,
    evaluate: ({ sessionId }) => evaluations.run(sessionId),
    sweep: async () => {
      for (const id of await evaluations.sweep()) await queue.evaluate(id);
    },
  };
  const worker = new Worker(QUEUE, (job: Job) => handlers[job.name as keyof Jobs](job.data as never), { connection: redis, concurrency: 4 });
  worker.on('error', (error) => console.error(`Worker: ${error.message}`));
  worker.on('failed', (job, error) => {
    if (!job) return;
    console.error(`Job ${job.name} failed on attempt ${job.attemptsMade}: ${error.message}`);
    const final = error.name === 'UnrecoverableError' || job.attemptsMade >= (job.opts.attempts ?? 1);
    if (final && job.name === 'evaluate') evaluations.fail((job.data as Jobs['evaluate']).sessionId).catch((reason: unknown) => console.error('Could not mark the assessment as failed', reason));
  });
  await worker.waitUntilReady();
  await queue.scheduleSweep();

  return {
    running: () => worker.isRunning(),
    sweep: handlers.sweep,
    /** Lets current jobs finish. Anything cut off is picked up again by the next worker. */
    async close() {
      await worker.close();
      await queue.close();
      await Promise.allSettled([db.$disconnect(), redis.quit()]);
    },
  };
}

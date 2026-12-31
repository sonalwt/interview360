import type { ModelProvider } from '@interview360/ai';
import type { AppConfig } from '@interview360/config';
import { createPrismaClient } from '@interview360/db';
import { type Job, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { AiService, createProviders } from './ai/ai.service.js';
import { DocumentProcessor } from './documents/document.processor.js';
import { FileStore } from './documents/file-store.js';
import { clamScanner } from './documents/scanner.js';
import { EvaluationService } from './interview/evaluation.service.js';
import { JobQueue, type Jobs, QUEUE } from './jobs/queue.js';
import { createMailer, type SendMail } from './mailer.js';
import { ReportPrinter } from './reports/report.printer.js';

export interface WorkerOverrides { sendMail?: SendMail; models?: ModelProvider[] }

/** Runs background jobs in their own process, so slow assessments never hold up the API. */
export async function startWorker(config: AppConfig, { sendMail = createMailer(config), models = createProviders(config) }: WorkerOverrides = {}) {
  const db = createPrismaClient(config.DATABASE_URL, 5);
  const report = (error: Error) => console.error(`Redis: ${error.message}`);
  // Workers wait for new jobs with long blocking calls, which must not be cut off by a retry limit.
  const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null }).on('error', report);
  const queue = new JobQueue(redis);
  const ai = new AiService(models, db);
  const evaluations = new EvaluationService(db, ai);
  const scanner = config.CLAMAV_HOST ? clamScanner(config.CLAMAV_HOST, config.CLAMAV_PORT) : null;
  const files = new FileStore(config.STORAGE_DIR, config.AUTH_SECRET);
  const documents = new DocumentProcessor(db, ai, files, scanner);
  const reports = new ReportPrinter(db, files, config);

  const handlers: { [K in keyof Jobs]: (data: Jobs[K]) => Promise<void> } = {
    mail: sendMail,
    evaluate: ({ sessionId }) => evaluations.run(sessionId),
    document: ({ kind, id }) => documents.run(kind, id),
    report: ({ key, locale }) => reports.run(key, locale),
    sweep: async () => {
      for (const [kind, id] of await documents.sweep()) await queue.document(kind, id);
      for (const id of await evaluations.sweep()) await queue.evaluate(id);
    },
  };
  const worker = new Worker(QUEUE, (job: Job) => handlers[job.name as keyof Jobs](job.data as never), { connection: redis, concurrency: 4 });
  worker.on('error', (error) => console.error(`Worker: ${error.message}`));
  worker.on('failed', (job, error) => {
    if (!job) return;
    console.error(`Job ${job.name} failed on attempt ${job.attemptsMade}: ${error.message}`);
    const final = error.name === 'UnrecoverableError' || job.attemptsMade >= (job.opts.attempts ?? 1);
    if (!final) return;
    const unmarked = (reason: unknown) => console.error(`Could not mark the ${job.name} job as failed`, reason);
    if (job.name === 'evaluate') evaluations.fail((job.data as Jobs['evaluate']).sessionId).catch(unmarked);
    if (job.name === 'report') reports.fail((job.data as Jobs['report']).key).catch(unmarked);
    if (job.name === 'document') documents.fail((job.data as Jobs['document']).kind, (job.data as Jobs['document']).id).catch(unmarked);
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

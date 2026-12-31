import type { UiLocale } from '@interview360/contracts';
import { type JobsOptions, Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import type { DocumentKind } from '../documents/document.processor.js';
import type { Mail } from '../mailer.js';

export const QUEUE = 'interview360';
export interface Jobs {
  mail: Mail;
  evaluate: { sessionId: string };
  document: { kind: DocumentKind; id: string };
  report: { key: string; locale: UiLocale };
  sweep: Record<string, never>;
}

/** Work that must survive a restart or be retried. Finished jobs are removed at once because they can hold personal data. */
export class JobQueue {
  private readonly queue: Queue;

  constructor(redis: Redis) {
    this.queue = new Queue(QUEUE, { connection: redis, defaultJobOptions: { removeOnComplete: true, removeOnFail: true } });
    this.queue.on('error', (error) => console.error(`Queue: ${error.message}`));
  }

  private add<K extends keyof Jobs>(name: K, data: Jobs[K], options: JobsOptions) {
    return this.queue.add(name, data, options);
  }
  mail = async (mail: Mail): Promise<void> => {
    await this.add('mail', mail, { attempts: 6, backoff: { type: 'exponential', delay: 5_000 } });
  };
  /** Asking twice for the same interview adds one job. */
  evaluate = async (sessionId: string): Promise<void> => {
    await this.add('evaluate', { sessionId }, { jobId: `evaluate-${sessionId}`, attempts: 5, backoff: { type: 'exponential', delay: 20_000 } });
  };
  document = async (kind: DocumentKind, id: string): Promise<void> => {
    await this.add('document', { kind, id }, { jobId: `document-${id}`, attempts: 4, backoff: { type: 'exponential', delay: 15_000 } });
  };
  report = async (key: string, locale: UiLocale): Promise<void> => {
    await this.add('report', { key, locale }, { jobId: `report-${key}`, attempts: 2, backoff: { type: 'fixed', delay: 3_000 } });
  };
  async scheduleSweep(): Promise<void> {
    await this.queue.upsertJobScheduler('sweep', { every: 5 * 60_000 }, { name: 'sweep', data: {} });
  }
  close = () => this.queue.close();
}

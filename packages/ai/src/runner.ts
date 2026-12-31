import type { z } from 'zod';
import { ModelError, type FailureKind, type ModelMessage, type ModelProvider, type Usage } from './model.js';
import { toModelSchema } from './schema.js';

export interface UsageRecord extends Usage {
  task: string;
  provider: string;
  model: string;
  latencyMs: number;
  succeeded: boolean;
  errorCode: FailureKind | null;
}
export interface GenerateOptions<T extends z.ZodType> {
  task: string;
  system: string;
  messages: readonly ModelMessage[];
  schema: T;
  /** Extra rule for the reply. Return a reason to reject it, which is given back to the model once. */
  check?: (value: z.output<T>) => string | null;
  maxOutputTokens?: number;
  effort?: 'low' | 'medium' | 'high';
  /** Limit for one attempt. */
  timeoutMs?: number;
  /** Limit for all attempts and providers together. */
  deadlineMs?: number;
  signal?: AbortSignal;
  context?: unknown;
}
export interface Generated<T> {
  value: T;
  provider: string;
  model: string;
  simulated: boolean;
}

const ATTEMPTS = 3;
const NO_USAGE: Usage = { inputTokens: 0, outputTokens: 0 };

/** Runs one structured request with timeouts, retries and provider fallback. Every attempt is metered. */
export class ModelRunner {
  constructor(
    private readonly providers: readonly ModelProvider[],
    private readonly record: (usage: UsageRecord) => void = () => {},
    private readonly backoffMs = 400,
  ) {
    if (providers.length === 0) throw new Error('At least one model provider is required');
    // A scripted reply must never stand in for a real assessment.
    if (providers.length > 1 && providers.some((provider) => provider.simulated)) throw new Error('The simulator cannot be mixed with real providers');
  }

  async generate<T extends z.ZodType>(options: GenerateOptions<T>): Promise<Generated<z.output<T>>> {
    const { timeoutMs = 30_000, deadlineMs = 60_000, signal } = options;
    const schema = toModelSchema(options.schema);
    const deadline = Date.now() + deadlineMs;
    let last = new ModelError('unavailable', 'No provider was tried');

    for (const provider of this.providers) {
      let correction = '';
      for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        const remaining = deadline - Date.now();
        if (signal?.aborted) throw new ModelError('cancelled', 'The request was cancelled');
        if (remaining <= 0) throw last.kind === 'unavailable' ? new ModelError('timeout', 'The deadline passed') : last;

        const started = Date.now();
        const timeout = AbortSignal.timeout(Math.min(timeoutMs, remaining));
        let usage = NO_USAGE;
        let model = provider.model;
        let failure: ModelError;
        try {
          const reply = await provider.complete({
            task: options.task,
            system: options.system,
            messages: correction ? withCorrection(options.messages, correction) : options.messages,
            schema,
            maxOutputTokens: options.maxOutputTokens ?? 8_000,
            effort: options.effort ?? 'medium',
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
            context: options.context,
          });
          ({ usage, model } = reply);
          const value = parse(options, reply.text);
          this.meter(options.task, provider, model, usage, started, null);
          return { value, provider: provider.name, model, simulated: provider.simulated };
        } catch (error) {
          failure = signal?.aborted
            ? new ModelError('cancelled', 'The request was cancelled')
            : timeout.aborted
              ? new ModelError('timeout', `${provider.name} timed out`)
              : error instanceof ModelError
                ? error
                : new ModelError('unavailable', `${provider.name} failed unexpectedly`);
          this.meter(options.task, provider, model, usage, started, failure.kind);
        }
        if (failure.kind === 'cancelled') throw failure;
        last = failure;
        correction = failure.kind === 'invalid_output' ? failure.message : '';
        if (!failure.retryable || attempt === ATTEMPTS) break;

        const wait = failure.kind === 'invalid_output' ? 0 : (failure.retryAfterMs ?? this.backoffMs * 2 ** (attempt - 1) * (0.5 + Math.random()));
        if (wait >= deadline - Date.now()) break;
        await pause(wait, signal);
      }
    }
    throw last;
  }

  private meter(task: string, provider: ModelProvider, model: string, usage: Usage, started: number, errorCode: FailureKind | null) {
    this.record({ task, provider: provider.name, model, ...usage, latencyMs: Date.now() - started, succeeded: errorCode === null, errorCode });
  }
}

function parse<T extends z.ZodType>(options: GenerateOptions<T>, text: string): z.output<T> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ModelError('invalid_output', 'The reply was not valid JSON.');
  }
  const result = options.schema.safeParse(data);
  if (!result.success) {
    const problems = result.error.issues.slice(0, 5).map((issue) => `${issue.path.join('.') || 'reply'}: ${issue.message}`);
    throw new ModelError('invalid_output', problems.join('; '));
  }
  const reason = options.check?.(result.data);
  if (reason) throw new ModelError('invalid_output', reason);
  return result.data;
}

function withCorrection(messages: readonly ModelMessage[], problem: string): ModelMessage[] {
  return [...messages, { role: 'user', content: `Your previous reply was rejected: ${problem} Reply again and correct this.` }];
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });
}

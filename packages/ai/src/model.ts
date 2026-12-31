export type FailureKind =
  | 'rate_limit' | 'timeout' | 'unavailable' | 'auth' | 'refused' | 'truncated' | 'invalid_request' | 'invalid_output' | 'cancelled';

const retryable: ReadonlySet<FailureKind> = new Set(['rate_limit', 'timeout', 'unavailable', 'invalid_output', 'truncated']);

/** Messages are safe to log: they never contain prompts, replies or credentials. */
export class ModelError extends Error {
  readonly retryable: boolean;

  constructor(readonly kind: FailureKind, message: string, readonly retryAfterMs?: number) {
    super(message);
    this.name = 'ModelError';
    this.retryable = retryable.has(kind);
  }
}

export interface ModelMessage {
  role: 'user' | 'assistant';
  content: string;
}
export type JsonSchema = Record<string, unknown>;
export interface ModelRequest {
  /** Stable name of the capability, used for metering and by the simulator. */
  task: string;
  system: string;
  messages: readonly ModelMessage[];
  schema: JsonSchema;
  maxOutputTokens: number;
  effort: 'low' | 'medium' | 'high';
  signal: AbortSignal;
  /** Structured input for the simulator. Real providers never receive it. */
  context?: unknown;
}
export interface Usage {
  inputTokens: number;
  outputTokens: number;
}
export interface ModelReply {
  text: string;
  model: string;
  usage: Usage;
}
export interface ModelProvider {
  readonly name: string;
  readonly model: string;
  /** True only for the scripted development provider. */
  readonly simulated: boolean;
  complete(request: ModelRequest): Promise<ModelReply>;
}

/** Maps an HTTP status to a failure. Provider bodies are left out because they can echo the prompt. */
export function httpFailure(provider: string, status: number | undefined, retryAfter?: string | null): ModelError {
  const seconds = Number(retryAfter);
  const wait = retryAfter && Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : undefined;
  if (status === undefined) return new ModelError('unavailable', `${provider} could not be reached`);
  if (status === 429) return new ModelError('rate_limit', `${provider} rate limit reached`, wait);
  if (status === 401 || status === 403) return new ModelError('auth', `${provider} rejected the credentials (${status})`);
  if (status === 408) return new ModelError('timeout', `${provider} timed out`);
  if (status >= 500 || status === 409) return new ModelError('unavailable', `${provider} is unavailable (${status})`, wait);
  return new ModelError('invalid_request', `${provider} rejected the request (${status})`);
}

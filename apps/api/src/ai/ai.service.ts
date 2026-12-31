import { AnthropicProvider, GeminiProvider, type ModelProvider, ModelRunner, OllamaProvider, OpenAIProvider } from '@interview360/ai';
import type { AppConfig } from '@interview360/config';
import type { PrismaClient } from '@interview360/db';
import { PROMPT_VERSION, SimulatorProvider } from '@interview360/interview';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { DB, MODEL_PROVIDERS } from '../tokens.js';

/** Builds the main provider and its fallbacks. The configuration has already checked that their settings exist. */
export function createProviders(config: AppConfig): ModelProvider[] {
  const build: Record<AppConfig['AI_PROVIDER'], () => ModelProvider> = {
    simulator: () => new SimulatorProvider(),
    gemini: () => new GeminiProvider(config.GEMINI_MODEL!, config.GEMINI_API_KEY!),
    ollama: () => new OllamaProvider(config.OLLAMA_MODEL!, config.OLLAMA_URL),
    anthropic: () => new AnthropicProvider(config.ANTHROPIC_MODEL, config.ANTHROPIC_API_KEY!),
    openai: () => new OpenAIProvider(config.OPENAI_MODEL!, config.OPENAI_API_KEY!),
  };
  return [config.AI_PROVIDER, ...config.AI_FALLBACKS].map((name) => build[name]());
}

@Injectable()
export class AiService {
  private readonly logger = new Logger('Ai');

  constructor(@Inject(MODEL_PROVIDERS) private readonly providers: ModelProvider[], @Inject(DB) private readonly db: PrismaClient) {}

  get simulated() {
    return this.providers.some((provider) => provider.simulated);
  }
  get names() {
    return this.providers.map((provider) => provider.name);
  }

  /** Every attempt is logged against the person and interview it was made for. */
  runner(userId: string, sessionId: string | null, promptVersion = PROMPT_VERSION): ModelRunner {
    return new ModelRunner(this.providers, ({ task, ...usage }) => {
      this.db.aiUsageLog
        .create({ data: { ...usage, capability: task, userId, sessionId, promptVersion } })
        .catch((error: unknown) => this.logger.error('Usage could not be recorded', error instanceof Error ? error.stack : undefined));
    });
  }
}

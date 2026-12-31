import Anthropic from '@anthropic-ai/sdk';
import { httpFailure, ModelError, type ModelProvider, type ModelReply, type ModelRequest } from '../model.js';

export class AnthropicProvider implements ModelProvider {
  readonly name = 'anthropic';
  readonly simulated = false;
  private readonly client: Anthropic;

  constructor(readonly model: string, apiKey: string, baseURL?: string) {
    // Retries and fallback belong to the runner, so the SDK's own are off.
    this.client = new Anthropic({ apiKey, maxRetries: 0, ...(baseURL ? { baseURL } : {}) });
  }

  async complete(request: ModelRequest): Promise<ModelReply> {
    const message = await this.client.messages
      .stream(
        {
          model: this.model,
          max_tokens: request.maxOutputTokens,
          system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
          messages: request.messages.map(({ role, content }) => ({ role, content })),
          output_config: { effort: request.effort, format: { type: 'json_schema', schema: request.schema } },
        },
        { signal: request.signal },
      )
      .finalMessage()
      .catch((error: unknown) => {
        if (error instanceof Anthropic.APIError) throw httpFailure(this.name, error.status, error.headers?.get('retry-after'));
        throw httpFailure(this.name, undefined);
      });
    const stop: string | null = message.stop_reason;
    if (stop === 'refusal') throw new ModelError('refused', 'anthropic declined the request');
    if (stop === 'max_tokens') throw new ModelError('truncated', 'anthropic reached the output limit');
    if (stop === 'schema_enforcement_failed') throw new ModelError('invalid_output', 'anthropic could not match the schema');
    const { usage } = message;
    return {
      text: message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join(''),
      model: message.model,
      usage: {
        inputTokens: usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
        outputTokens: usage.output_tokens,
      },
    };
  }
}

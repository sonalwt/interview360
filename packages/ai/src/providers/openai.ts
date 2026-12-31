import OpenAI from 'openai';
import { httpFailure, ModelError, type ModelProvider, type ModelReply, type ModelRequest } from '../model.js';

export class OpenAIProvider implements ModelProvider {
  readonly name = 'openai';
  readonly simulated = false;
  private readonly client: OpenAI;

  constructor(readonly model: string, apiKey: string, baseURL?: string) {
    this.client = new OpenAI({ apiKey, maxRetries: 0, ...(baseURL ? { baseURL } : {}) });
  }

  async complete(request: ModelRequest): Promise<ModelReply> {
    const response = await this.client.responses
      .create(
        {
          model: this.model,
          instructions: request.system,
          input: request.messages.map(({ role, content }) => ({ role, content })),
          max_output_tokens: request.maxOutputTokens,
          store: false,
          text: { format: { type: 'json_schema', name: 'reply', strict: true, schema: request.schema } },
        },
        { signal: request.signal },
      )
      .catch((error: unknown) => {
        if (error instanceof OpenAI.APIError) throw httpFailure(this.name, error.status, error.headers?.get('retry-after'));
        throw httpFailure(this.name, undefined);
      });
    const refused = response.output.some((item) => item.type === 'message' && item.content.some((part) => part.type === 'refusal'));
    if (refused || response.incomplete_details?.reason === 'content_filter') throw new ModelError('refused', 'openai declined the request');
    if (response.status === 'incomplete') throw new ModelError('truncated', 'openai reached the output limit');
    if (response.status === 'failed') throw new ModelError('unavailable', 'openai failed to complete the request');
    return {
      text: response.output_text,
      model: response.model,
      usage: { inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0 },
    };
  }
}

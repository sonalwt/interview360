import { z } from 'zod';
import { httpFailure, ModelError, type ModelProvider, type ModelReply, type ModelRequest } from '../model.js';

const Reply = z.object({
  model: z.string(),
  message: z.object({ content: z.string() }),
  done_reason: z.string().optional(),
  prompt_eval_count: z.number().default(0),
  eval_count: z.number().default(0),
});

export class OllamaProvider implements ModelProvider {
  readonly name = 'ollama';
  readonly simulated = false;

  constructor(readonly model: string, private readonly baseUrl: string) {}

  async complete(request: ModelRequest): Promise<ModelReply> {
    let response: Response;
    let body: unknown;
    try {
      response = await fetch(new URL('/api/chat', this.baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: request.signal,
        body: JSON.stringify({
          model: this.model,
          stream: false,
          format: request.schema,
          options: { num_predict: request.maxOutputTokens },
          messages: [{ role: 'system', content: request.system }, ...request.messages],
        }),
      });
      body = await response.json().catch(() => null);
    } catch {
      throw httpFailure(this.name, undefined);
    }
    if (response.status === 404) throw new ModelError('invalid_request', `ollama model ${this.model} is not installed`);
    if (!response.ok) throw httpFailure(this.name, response.status);
    const reply = Reply.safeParse(body);
    if (!reply.success) throw new ModelError('invalid_output', 'ollama returned an unexpected response');
    const { data } = reply;
    if (data.done_reason === 'length') throw new ModelError('truncated', 'ollama reached the output limit');
    return { text: data.message.content, model: data.model, usage: { inputTokens: data.prompt_eval_count, outputTokens: data.eval_count } };
  }
}

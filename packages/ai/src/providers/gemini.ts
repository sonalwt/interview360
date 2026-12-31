import { ApiError, FinishReason, GoogleGenAI } from '@google/genai';
import { httpFailure, ModelError, type ModelProvider, type ModelReply, type ModelRequest } from '../model.js';

const blocked: ReadonlySet<string> = new Set([
  FinishReason.SAFETY, FinishReason.RECITATION, FinishReason.BLOCKLIST, FinishReason.PROHIBITED_CONTENT, FinishReason.SPII,
]);

export class GeminiProvider implements ModelProvider {
  readonly name = 'gemini';
  readonly simulated = false;
  private readonly client: GoogleGenAI;

  constructor(readonly model: string, apiKey: string, baseUrl?: string) {
    this.client = new GoogleGenAI({ apiKey, ...(baseUrl ? { httpOptions: { baseUrl } } : {}) });
  }

  async complete(request: ModelRequest): Promise<ModelReply> {
    const response = await this.client.models
      .generateContent({
        model: this.model,
        contents: request.messages.map(({ role, content }) => ({ role: role === 'assistant' ? 'model' : 'user', parts: [{ text: content }] })),
        config: {
          systemInstruction: request.system,
          responseMimeType: 'application/json',
          responseJsonSchema: request.schema,
          maxOutputTokens: request.maxOutputTokens,
          abortSignal: request.signal,
        },
      })
      .catch((error: unknown) => {
        throw httpFailure(this.name, error instanceof ApiError ? error.status : undefined);
      });
    const reason = response.candidates?.[0]?.finishReason;
    if (response.promptFeedback?.blockReason || (reason && blocked.has(reason))) throw new ModelError('refused', 'gemini declined the request');
    if (reason === FinishReason.MAX_TOKENS) throw new ModelError('truncated', 'gemini reached the output limit');
    const usage = response.usageMetadata;
    return {
      text: response.text ?? '',
      model: response.modelVersion ?? this.model,
      usage: {
        inputTokens: usage?.promptTokenCount ?? 0,
        outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
      },
    };
  }
}

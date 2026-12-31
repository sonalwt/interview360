import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ModelProvider, ModelRequest } from '../model.js';
import { AnthropicProvider } from './anthropic.js';
import { GeminiProvider } from './gemini.js';
import { OllamaProvider } from './ollama.js';
import { OpenAIProvider } from './openai.js';

// Each real SDK talks to a local server that speaks the provider's wire format.
let server: Server;
let base: string;
let respond: { status: number; body: unknown; headers?: Record<string, string> };
let seen: { url: string; headers: IncomingHttpHeaders; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

beforeAll(async () => {
  server = createServer((request, response) => {
    let raw = '';
    request.on('data', (chunk) => (raw += chunk));
    request.on('end', () => {
      seen = { url: request.url ?? '', headers: request.headers, body: JSON.parse(raw) };
      const stream = Array.isArray(respond.body);
      response.writeHead(respond.status, { 'content-type': stream ? 'text/event-stream' : 'application/json', ...respond.headers });
      response.end(stream ? (respond.body as { type: string }[]).map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('') : JSON.stringify(respond.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false };
const request = (): ModelRequest => ({
  task: 'test', system: 'SYSTEM', messages: [{ role: 'user', content: 'Q' }, { role: 'assistant', content: 'A' }, { role: 'user', content: 'Q2' }],
  schema, maxOutputTokens: 500, effort: 'low', signal: AbortSignal.timeout(5_000),
});
const text = '{"ok":true}';
const anthropic = (stop: string) => [
  { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'served', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 3, cache_read_input_tokens: 4, cache_creation_input_tokens: 0, output_tokens: 1 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } },
  { type: 'message_stop' },
];
const gemini = (finishReason: string) => ({
  candidates: [{ finishReason, content: { role: 'model', parts: [{ text }] } }], modelVersion: 'served',
  usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 3, thoughtsTokenCount: 2 },
});
const openai = (status: string, content: unknown = { type: 'output_text', text, annotations: [] }) => ({
  id: 'r', object: 'response', model: 'served', status, incomplete_details: status === 'incomplete' ? { reason: 'max_output_tokens' } : null,
  output: [{ type: 'message', id: 'x', role: 'assistant', status: 'completed', content: [content] }], usage: { input_tokens: 7, output_tokens: 5, total_tokens: 12 },
});
const ollama = (done_reason: string) => ({ model: 'served', message: { role: 'assistant', content: text }, done: true, done_reason, prompt_eval_count: 7, eval_count: 5 });

const cases: [string, () => ModelProvider, unknown, unknown, unknown, (body: typeof seen) => void][] = [
  ['gemini', () => new GeminiProvider('m1', 'secret-key', base), gemini('STOP'), gemini('MAX_TOKENS'), gemini('SAFETY'), ({ url, headers, body }) => {
    expect(url).toContain('models/m1:generateContent');
    expect(url).not.toContain('secret-key');
    expect(headers['x-goog-api-key']).toBe('secret-key');
    expect(body.systemInstruction.parts[0].text).toBe('SYSTEM');
    expect(body.contents.map((c: { role: string }) => c.role)).toEqual(['user', 'model', 'user']);
    expect(body.generationConfig).toMatchObject({ responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: 500 });
  }],
  ['anthropic', () => new AnthropicProvider('m1', 'secret-key', base), anthropic('end_turn'), anthropic('max_tokens'), anthropic('refusal'), ({ headers, body }) => {
    expect([headers['x-api-key'], headers.authorization]).toContain('Bearer secret-key');
    expect(body).toMatchObject({ model: 'm1', max_tokens: 500, stream: true, output_config: { effort: 'low', format: { type: 'json_schema', schema } } });
    expect(body.system[0].text).toBe('SYSTEM');
  }],
  ['openai', () => new OpenAIProvider('m1', 'secret-key', base), openai('completed'), openai('incomplete'), openai('completed', { type: 'refusal', refusal: 'no' }), ({ headers, body }) => {
    expect(headers.authorization).toBe('Bearer secret-key');
    expect(body).toMatchObject({ model: 'm1', instructions: 'SYSTEM', store: false, text: { format: { type: 'json_schema', strict: true, schema } } });
  }],
  ['ollama', () => new OllamaProvider('m1', base), ollama('stop'), ollama('length'), null, ({ url, body }) => {
    expect(url).toBe('/api/chat');
    expect(body).toMatchObject({ model: 'm1', stream: false, format: schema });
    expect(body.messages[0]).toEqual({ role: 'system', content: 'SYSTEM' });
  }],
];

describe.each(cases)('%s', (_name, create, success, truncated, refused, inspect) => {
  it('sends the schema and reads the reply and token counts', async () => {
    respond = { status: 200, body: success };
    expect(await create().complete(request())).toEqual({ text, model: 'served', usage: { inputTokens: 7, outputTokens: 5 } });
    inspect(seen);
  });

  it('distinguishes truncated and declined replies', async () => {
    respond = { status: 200, body: truncated };
    await expect(create().complete(request())).rejects.toMatchObject({ kind: 'truncated' });
    if (!refused) return;
    respond = { status: 200, body: refused };
    await expect(create().complete(request())).rejects.toMatchObject({ kind: 'refused', retryable: false });
  });

  it.each([[429, 'rate_limit'], [401, 'auth'], [400, 'invalid_request'], [503, 'unavailable']])('maps status %i without leaking the body', async (status, kind) => {
    respond = { status, body: { error: { code: status, message: 'echoed PROMPT text', type: 'x' } } };
    const error = await create().complete(request()).catch((e: Error) => e);
    expect(error).toMatchObject({ kind });
    expect(String(error)).not.toContain('PROMPT');
  });
});

it('reports an unreachable provider', async () => {
  await expect(new OllamaProvider('m1', 'http://127.0.0.1:1').complete(request())).rejects.toMatchObject({ kind: 'unavailable' });
});

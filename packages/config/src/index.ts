import { z } from 'zod';

const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);
const secret = z.string().min(32);
const httpUrl = z.url({ protocol: /^https?$/ });

const aiProviders = ['simulator', 'gemini', 'ollama', 'anthropic', 'openai'] as const;

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_NAME: z.string().trim().min(1).default('Interview360 AI'),
    WEB_URL: httpUrl,
    API_URL: httpUrl,
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    AUTH_SECRET: secret,
    /** Holds uploads until they are read. Shared by the API and the worker. */
    STORAGE_DIR: z.string().min(1).default('../../.data/files'),
    CLAMAV_HOST: optional,
    CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    /** Prints PDF reports: `chrome`, `msedge`, or the path of a Chromium program. */
    PDF_BROWSER: optional,
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535),
    MAIL_FROM: z.string().min(3),
    /** Receives a copy of contact form messages. */
    SUPPORT_EMAIL: z.union([z.literal('').transform(() => undefined), z.email()]).optional(),
    AI_PROVIDER: z.enum(aiProviders).default('simulator'),
    AI_FALLBACKS: z
      .string()
      .default('')
      .transform((value) => value.split(',').map((name) => name.trim()).filter(Boolean))
      .pipe(z.array(z.enum(aiProviders))),
    GEMINI_TIER: z.enum(['free', 'paid']).default('free'),
    GEMINI_API_KEY: optional,
    GEMINI_MODEL: optional,
    OLLAMA_URL: httpUrl.default('http://localhost:11434'),
    OLLAMA_MODEL: optional,
    ANTHROPIC_API_KEY: optional,
    ANTHROPIC_MODEL: z.string().min(1).default('claude-opus-5-6'),
    OPENAI_API_KEY: optional,
    OPENAI_MODEL: optional,
    RAZORPAY_KEY_ID: optional,
    RAZORPAY_KEY_SECRET: optional,
    RAZORPAY_WEBHOOK_SECRET: optional,
    STRIPE_SECRET_KEY: optional,
    STRIPE_WEBHOOK_SECRET: optional,
  })
  .superRefine((env, ctx) => {
    const fail = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });

    const groups = [
      ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
      ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'],
      ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
    ] as const;
    for (const group of groups) {
      if (!group.some((key) => env[key])) continue;
      for (const key of group) if (!env[key]) fail(key, `required together with ${group.join(', ')}`);
    }

    const required = {
      simulator: [],
      gemini: ['GEMINI_API_KEY', 'GEMINI_MODEL'],
      ollama: ['OLLAMA_MODEL'],
      anthropic: ['ANTHROPIC_API_KEY'],
      openai: ['OPENAI_API_KEY', 'OPENAI_MODEL'],
    } as const;
    const chain = [env.AI_PROVIDER, ...env.AI_FALLBACKS];
    if (new Set(chain).size !== chain.length) fail('AI_FALLBACKS', 'must not repeat a provider');
    if (chain.length > 1 && chain.includes('simulator')) fail('AI_FALLBACKS', 'the simulator cannot be combined with real providers');
    for (const provider of new Set(chain)) {
      for (const key of required[provider]) if (!env[key]) fail(key, `required to use ${provider}`);
    }

    if (env.NODE_ENV !== 'production') return;
    if (env.AI_PROVIDER === 'simulator') fail('AI_PROVIDER', 'the simulator cannot run in production');
    if (!env.SUPPORT_EMAIL) fail('SUPPORT_EMAIL', 'contact messages must reach someone in production');
    if (!env.CLAMAV_HOST) fail('CLAMAV_HOST', 'uploads must be scanned for malware in production');
    // Unpaid Gemini terms allow human review of prompts and forbid personal data.
    if (env.GEMINI_API_KEY && env.GEMINI_TIER === 'free') {
      fail('GEMINI_TIER', 'the free tier cannot process real candidate data');
    }
    for (const key of ['WEB_URL', 'API_URL'] as const) {
      if (!env[key].startsWith('https://')) fail(key, 'must use https in production');
    }
  });

export type AppConfig = Readonly<z.infer<typeof schema>>;

/** Validates the environment. Errors name the variables but never include their values. */
export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const result = schema.safeParse(env);
  if (result.success) return Object.freeze(result.data);
  const details = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid configuration:\n${details.join('\n')}`);
}

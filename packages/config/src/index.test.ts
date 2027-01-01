import { describe, expect, it } from 'vitest';
import { loadConfig } from './index.js';

const base = {
  WEB_URL: 'http://localhost:3000',
  API_URL: 'http://localhost:4000',
  DATABASE_URL: 'postgresql://u:p@localhost:5434/db',
  REDIS_URL: 'redis://:p@localhost:6381',
  AUTH_SECRET: 'a'.repeat(64),
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  MAIL_FROM: 'Test <test@example.test>',
};
const production = {
  ...base,
  NODE_ENV: 'production',
  WEB_URL: 'https://example.test',
  API_URL: 'https://api.example.test',
  AI_PROVIDER: 'gemini',
  GEMINI_API_KEY: 'key',
  GEMINI_MODEL: 'model',
  GEMINI_TIER: 'paid',
  CLAMAV_HOST: 'clamav',
  SUPPORT_EMAIL: 'support@example.com',
};

describe('loadConfig', () => {
  it('starts locally without any provider credentials', () => {
    const config = loadConfig({ ...base, GEMINI_API_KEY: '', STRIPE_SECRET_KEY: '' });
    expect(config.AI_PROVIDER).toBe('simulator');
    expect(config.GEMINI_API_KEY).toBeUndefined();
    expect(config.SMTP_PORT).toBe(1025);
  });

  it('accepts a complete production configuration', () => {
    expect(loadConfig(production).NODE_ENV).toBe('production');
  });

  it.each([
    ['the simulator', { AI_PROVIDER: 'simulator' }, 'AI_PROVIDER'],
    ['the free Gemini tier', { GEMINI_TIER: 'free' }, 'GEMINI_TIER'],
    ['the default Gemini tier', { GEMINI_TIER: undefined }, 'GEMINI_TIER'],
    ['a free Gemini key kept as a fallback', { AI_PROVIDER: 'openai', OPENAI_API_KEY: 'k', OPENAI_MODEL: 'm', GEMINI_TIER: 'free' }, 'GEMINI_TIER'],
    ['unscanned uploads', { CLAMAV_HOST: '' }, 'CLAMAV_HOST'],
    ['no support address', { SUPPORT_EMAIL: '' }, 'SUPPORT_EMAIL'],
    ['plain http', { API_URL: 'http://api.example.test' }, 'API_URL'],
  ])('refuses %s in production', (_name, override, key) => {
    expect(() => loadConfig({ ...production, ...override })).toThrow(key);
  });

  it('rejects half-configured credentials', () => {
    expect(() => loadConfig({ ...base, STRIPE_SECRET_KEY: 'sk' })).toThrow('STRIPE_WEBHOOK_SECRET');
    expect(() => loadConfig({ ...base, AI_PROVIDER: 'gemini' })).toThrow('GEMINI_API_KEY');
  });

  it('checks the fallback chain', () => {
    const gemini = { ...base, AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'k', GEMINI_MODEL: 'm' };
    expect(loadConfig({ ...gemini, AI_FALLBACKS: 'ollama, anthropic', OLLAMA_MODEL: 'm', ANTHROPIC_API_KEY: 'k' }).AI_FALLBACKS).toEqual(['ollama', 'anthropic']);
    expect(() => loadConfig({ ...gemini, AI_FALLBACKS: 'openai' })).toThrow('OPENAI_API_KEY');
    expect(() => loadConfig({ ...gemini, AI_FALLBACKS: 'simulator' })).toThrow('AI_FALLBACKS');
    expect(() => loadConfig({ ...gemini, AI_FALLBACKS: 'gemini' })).toThrow('AI_FALLBACKS');
  });

  it('never puts secret values in error messages', () => {
    let message = '';
    try {
      loadConfig({ ...base, AUTH_SECRET: 'short-secret' });
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain('AUTH_SECRET');
    expect(message).not.toContain('short-secret');
  });
});

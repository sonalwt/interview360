import type { Redis } from 'ioredis';

export interface LimitResult {
  allowed: boolean;
  retryAfter: number | null;
}

// Counting and expiry happen in one script so concurrent requests cannot slip past the limit.
const script = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('PTTL', KEYS[1]) }`;

export class RateLimiter {
  constructor(private readonly redis: Redis) {}

  consume = async (key: string, rule: { window: number; max: number }): Promise<LimitResult> => {
    const [count, ttl] = (await this.redis.eval(script, 1, `limit:${key}`, rule.window * 1000)) as [number, number];
    return count <= rule.max
      ? { allowed: true, retryAfter: null }
      : { allowed: false, retryAfter: Math.max(1, Math.ceil(ttl / 1000)) };
  };
}

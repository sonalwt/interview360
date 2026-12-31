import { ConflictException } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';

// Deletes the lock only while this caller still owns it.
const release = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;

/** Runs work that must not overlap. The lock expires on its own if this process stops. */
export async function withLock<T>(redis: Redis, name: string, ttlMs: number, work: () => Promise<T>): Promise<T> {
  const key = `lock:${name}`;
  const token = randomUUID();
  if ((await redis.set(key, token, 'PX', ttlMs, 'NX')) !== 'OK') {
    throw new ConflictException({ code: 'BUSY', message: 'Your last request is still being processed.' });
  }
  try {
    return await work();
  } finally {
    await redis.eval(release, 1, key, token).catch(() => undefined);
  }
}

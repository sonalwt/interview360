import { createPrismaClient } from '@interview360/db';
import { Redis } from 'ioredis';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Runs the browser tests against a throwaway database, which is dropped even when they fail.
const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
if (existsSync(path('../../.env'))) process.loadEnvFile(path('../../.env'));

const name = `i360_e2e_${process.pid}`;
const databaseUrl = new URL(process.env.DATABASE_URL);
const redisUrl = new URL(process.env.REDIS_URL);
const admin = createPrismaClient(databaseUrl.href, 1);
databaseUrl.pathname = `/${name}`;
redisUrl.pathname = '/14';
const env = { ...process.env, DATABASE_URL: databaseUrl.href, REDIS_URL: redisUrl.href, WEB_URL: 'http://localhost:3100', API_URL: 'http://localhost:4100' };
const run = (command, cwd, stdio = 'inherit') => spawnSync(command, { cwd: path(cwd), env, stdio, shell: true }).status ?? 1;

await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
const redis = new Redis(redisUrl.href);
let status;
try {
  await redis.flushdb();
  status =
    run('pnpm exec prisma migrate deploy', '../../packages/db', ['ignore', 'ignore', 'inherit']) ||
    run('node prisma/seed/index.ts', '../../packages/db', ['ignore', 'ignore', 'inherit']) ||
    run(`pnpm exec playwright test ${process.argv.slice(2).map((arg) => JSON.stringify(arg)).join(' ')}`, '.');
} finally {
  await redis.flushdb();
  await redis.quit();
  await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await admin.$disconnect();
}
process.exit(status ?? 1);

import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createPrismaClient } from '@interview360/db';

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));

/** Uses a separate database that is dropped afterwards; the development database is never touched. */
export default async function setup() {
  if (!process.env.DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
  const url = new URL(process.env.DATABASE_URL ?? '');
  const name = `i360_test_${process.pid}`;
  const admin = createPrismaClient(url.href, 1);
  await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
  url.pathname = `/${name}`;
  process.env.TEST_DATABASE_URL = url.href;
  const drop = async () => {
    await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.$disconnect();
  };
  try {
    execSync('pnpm exec prisma migrate deploy', {
      cwd: fileURLToPath(new URL('../../../packages/db', import.meta.url)),
      env: { ...process.env, DATABASE_URL: url.href },
      stdio: 'pipe',
    });
  } catch (error) {
    await drop();
    throw error;
  }
  return drop;
}

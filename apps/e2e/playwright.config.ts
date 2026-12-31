import { defineConfig, devices } from '@playwright/test';

const channel = process.env.CI ? {} : { channel: process.env.PW_CHANNEL ?? 'msedge' };
const server = { reuseExistingServer: false, timeout: 60_000 };

export default defineConfig({
  testDir: 'tests',
  workers: 2,
  timeout: 45_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: 'http://localhost:3100', locale: 'en-IN', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...channel } },
    { name: 'phone', use: { ...devices['Pixel 7'], ...channel } },
  ],
  webServer: [
    { ...server, command: 'node dist/main.js', cwd: '../api', url: 'http://localhost:4100/health/ready' },
    { ...server, command: 'node dist/worker-main.js', cwd: '../api', url: 'http://localhost:4101', env: { WORKER_PORT: '4101' } },
    { ...server, command: 'pnpm exec next start --port 3100', cwd: '../web', url: 'http://localhost:3100/login', env: { NODE_ENV: 'production' } },
  ],
});

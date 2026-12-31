import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const target = fileURLToPath(new URL('.env', root));
const values = {};

const output = readFileSync(new URL('.env.example', root), 'utf8')
  .split(/\r?\n/)
  .map((line) => {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (!match) return line;
    const [, key, raw] = match;
    const value =
      raw === '__GENERATE__'
        ? randomBytes(32).toString('hex')
        : raw.replace(/__([A-Z0-9_]+?)__/g, (_, name) => {
            if (!(name in values)) throw new Error(`${key} references undefined ${name}`);
            return values[name];
          });
    values[key] = value;
    return `${key}=${value}`;
  })
  .join('\n');

try {
  writeFileSync(target, output, { flag: 'wx', mode: 0o600 });
  console.log('Created .env with random local secrets.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('.env already exists; left unchanged.');
}

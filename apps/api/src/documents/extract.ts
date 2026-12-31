import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export type FileKind = 'pdf' | 'docx';
const MAX_UNPACKED = 50 * 1024 * 1024;
const MAX_OUTPUT = 1024 * 1024;
const TIMEOUT_MS = 30_000;
const child = fileURLToPath(new URL(`./extract-child.${import.meta.url.endsWith('.ts') ? 'ts' : 'js'}`, import.meta.url));

/** The parser's own code and its libraries. Settings, uploads and everything else stay out of its reach. */
const readable = (() => {
  const require = createRequire(import.meta.url);
  const folders = ['unpdf', 'mammoth'].flatMap((name) => {
    const real = realpathSync(require.resolve(name));
    return real.slice(0, real.indexOf(`${sep}node_modules${sep}`) + sep.length + 'node_modules'.length);
  });
  const app = join(dirname(child), '..', '..');
  return [...new Set([dirname(child), join(app, 'node_modules'), join(app, 'package.json'), ...folders])].map((path) => `--allow-fs-read=${path}`);
})();

/** Decides the type from the content. The name and type sent by a browser prove nothing. */
export function detectKind(content: Buffer): FileKind | null {
  if (content.subarray(0, 1024).includes('%PDF-')) return 'pdf';
  if (content.readUInt32LE(0) !== 0x04034b50) return null;
  const entries = zipEntries(content);
  if (!entries?.some((entry) => entry.name === 'word/document.xml')) return null;
  return entries.reduce((sum, entry) => sum + entry.size, 0) <= MAX_UNPACKED ? 'docx' : null;
}

/** Reads names and unpacked sizes from the archive's index without unpacking anything. */
function zipEntries(content: Buffer): { name: string; size: number }[] | null {
  const end = content.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || end + 22 > content.length) return null;
  const count = content.readUInt16LE(end + 10);
  let at = content.readUInt32LE(end + 16);
  const entries: { name: string; size: number }[] = [];
  for (let index = 0; index < count; index++) {
    if (at + 46 > content.length || content.readUInt32LE(at) !== 0x02014b50) return null;
    const nameLength = content.readUInt16LE(at + 28);
    entries.push({ size: content.readUInt32LE(at + 24), name: content.toString('utf8', at + 46, at + 46 + nameLength) });
    at += 46 + nameLength + content.readUInt16LE(at + 30) + content.readUInt16LE(at + 32);
  }
  return entries;
}

/** Returns the text, or rejects when the file is damaged, protected, too large or too slow to read. */
export function extractDocument(content: Buffer, kind: FileKind): Promise<string> {
  return new Promise((resolve, reject) => {
    const process_ = spawn(process.execPath, ['--permission', ...readable, '--no-warnings', '--max-old-space-size=256', child, kind], {
      env: {}, stdio: ['pipe', 'pipe', 'ignore'], timeout: TIMEOUT_MS, killSignal: 'SIGKILL', windowsHide: true,
    });
    const output: Buffer[] = [];
    let size = 0;
    process_.stdout.on('data', (data: Buffer) => {
      size += data.length;
      if (size > MAX_OUTPUT) process_.kill('SIGKILL');
      else output.push(data);
    });
    process_.on('error', reject);
    process_.on('close', (code) => (code === 0 ? resolve(Buffer.concat(output).toString('utf8').replace(/\0/g, '').trim()) : reject(new Error('The document could not be read'))));
    // The child may stop before reading everything. Its exit code already reports that.
    process_.stdin.on('error', () => undefined);
    process_.stdin.end(content);
  });
}

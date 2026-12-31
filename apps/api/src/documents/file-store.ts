import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ID = /^[0-9a-f-]{36}$/;
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

/** Keeps uploads encrypted on disk for the short time between receiving and reading them. */
export class FileStore {
  private readonly directory: string;
  private readonly key: Buffer;

  constructor(directory: string, secret: string) {
    this.directory = resolve(directory);
    this.key = Buffer.from(hkdfSync('sha256', secret, '', 'interview360 file store', 32));
  }

  private path(id: string) {
    if (!ID.test(id)) throw new Error('Invalid file id');
    return join(this.directory, id);
  }

  async write(id: string, content: Buffer): Promise<void> {
    const path = this.path(id);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    // The id is authenticated too, so one stored file cannot stand in for another.
    cipher.setAAD(Buffer.from(id));
    const body = Buffer.concat([cipher.update(content), cipher.final()]);
    await mkdir(this.directory, { recursive: true });
    // Written beside the target first, so a crash never leaves a half-written file under the real name.
    await writeFile(`${path}.part`, Buffer.concat([iv, cipher.getAuthTag(), body]), { mode: 0o600 });
    await rename(`${path}.part`, path);
  }

  async read(id: string): Promise<Buffer | null> {
    let stored: Buffer;
    try {
      stored = await readFile(this.path(id));
    } catch (error) {
      if (missing(error)) return null;
      throw error;
    }
    const decipher = createDecipheriv('aes-256-gcm', this.key, stored.subarray(0, 12));
    decipher.setAAD(Buffer.from(id));
    decipher.setAuthTag(stored.subarray(12, 28));
    return Buffer.concat([decipher.update(stored.subarray(28)), decipher.final()]);
  }

  remove = (id: string): Promise<void> => rm(this.path(id), { force: true });

  /** Deletes anything left behind by a failure. */
  async removeOlderThan(time: Date): Promise<void> {
    let names: string[];
    try {
      names = await readdir(this.directory);
    } catch (error) {
      if (missing(error)) return;
      throw error;
    }
    for (const name of names) {
      const path = join(this.directory, name);
      const info = await stat(path).catch(() => null);
      if (info?.isFile() && info.mtime < time) await rm(path, { force: true });
    }
  }
}

import { connect } from 'node:net';

export type Scan = (content: Buffer) => Promise<'CLEAN' | 'INFECTED'>;

/** Streams a file to a ClamAV daemon. Any unclear answer is an error, never a pass. */
export function clamScanner(host: string, port: number, timeoutMs = 30_000): Scan {
  return (content) =>
    new Promise((resolve, reject) => {
      let reply = '';
      const socket = connect({ host, port });
      socket.setTimeout(timeoutMs, () => socket.destroy(new Error('The malware scanner timed out')));
      socket.on('connect', () => {
        const size = Buffer.alloc(4);
        size.writeUInt32BE(content.length);
        socket.write(Buffer.concat([Buffer.from('zINSTREAM\0'), size, content, Buffer.alloc(4)]));
      });
      socket.on('data', (data) => { reply += data.toString('utf8'); });
      socket.on('error', reject);
      socket.on('close', () => {
        const text = reply.replace(/\0/g, '').trim();
        if (text === 'stream: OK') resolve('CLEAN');
        else if (text.endsWith('FOUND')) resolve('INFECTED');
        else reject(new Error('The malware scanner gave no clear answer'));
      });
    });
}

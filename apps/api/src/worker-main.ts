import { loadConfig } from '@interview360/config';
import { createServer } from 'node:http';
import { startWorker } from './worker.js';

const worker = await startWorker(loadConfig());
const health = createServer((_request, response) => {
  response.writeHead(worker.running() ? 200 : 503).end();
}).listen(Number(process.env.WORKER_PORT) || 4001);

let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    health.close();
    worker.close().then(() => process.exit(0), () => process.exit(1));
  });
}

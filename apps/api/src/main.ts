import { loadConfig } from '@interview360/config';
import { createApp } from './app.js';

const config = loadConfig();
const app = await createApp(config);
await app.listen(Number(process.env.PORT) || Number(new URL(config.API_URL).port) || 4000);

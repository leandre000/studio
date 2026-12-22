// Vercel starts the file that imports Nest, and runs it as it is.
import '@nestjs/core';
import { pino } from 'pino';
import { createApp } from './create-app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig(process.env);
const logger = pino({ level: config.LOG_LEVEL });
const app = await createApp({ config, logger });
await app.listen(config.PORT, '0.0.0.0');
logger.info({ port: config.PORT }, 'API is listening');

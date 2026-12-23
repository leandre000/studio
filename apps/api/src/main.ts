// Vercel starts the file that imports Nest, and runs it as it is.
import '@nestjs/core';
import { pino } from 'pino';
import { createApp } from './create-app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig(process.env);
const logger = pino({ level: config.LOG_LEVEL });
const app = await createApp({ config, logger });
// Not awaited: Vercel only answers once this file has run to its end, and never says that the
// server is listening. If listening fails, the process still stops.
void app.listen(config.PORT, '0.0.0.0').then(() => {
  logger.info({ port: config.PORT }, 'API is listening');
});

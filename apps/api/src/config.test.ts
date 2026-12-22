import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';

const valid = {
  DATABASE_URL: 'postgres://studio_app:hunter2@localhost/studio',
  APP_ORIGIN: 'https://studio.example',
};

describe('loadConfig', () => {
  it('fills in safe defaults', () => {
    expect(loadConfig(valid)).toMatchObject({
      NODE_ENV: 'development',
      TRUSTED_PROXIES: 0,
      LIVE_ENABLED: false,
      CHAT_ENABLED: false,
      AI_ENABLED: 'false',
    });
  });

  it('names every bad setting without showing its value', () => {
    const load = () =>
      loadConfig({ DATABASE_URL: 'mysql://hunter2', APP_ORIGIN: 'https://a.example/x' });
    expect(load).toThrow(/DATABASE_URL[\s\S]*APP_ORIGIN/);
    expect(load).not.toThrow(/hunter2/);
  });

  it('[FR-AIR-001] refuses to start with AI turned on', () => {
    expect(() => loadConfig({ ...valid, AI_ENABLED: 'true' })).toThrow(/AI_ENABLED/);
  });
});

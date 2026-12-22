import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.ts';

const valid = {
  DATABASE_URL: 'postgres://studio_app:hunter2@localhost/studio',
  APP_ORIGIN: 'https://studio.example',
  ENCRYPTION_KEYS: `now:${Buffer.alloc(32).toString('base64')}`,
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

  it.each(['', 'nokey', 'now:dG9vc2hvcnQ=', `a:${Buffer.alloc(32).toString('base64')},b:x`])(
    'refuses the encryption keys "%s"',
    (keys) => {
      expect(() => loadConfig({ ...valid, ENCRYPTION_KEYS: keys })).toThrow(/ENCRYPTION_KEYS/);
    },
  );

  it('[FR-AIR-001] refuses to start with AI turned on', () => {
    expect(() => loadConfig({ ...valid, AI_ENABLED: 'true' })).toThrow(/AI_ENABLED/);
  });
});

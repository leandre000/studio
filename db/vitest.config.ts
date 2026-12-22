import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Database roles belong to the whole server, so the files take turns creating them.
  test: { fileParallelism: false, hookTimeout: 60_000 },
});

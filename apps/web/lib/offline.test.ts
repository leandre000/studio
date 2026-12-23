import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const page = new EventTarget();
const cache = { put: vi.fn(), delete: vi.fn(), match: vi.fn() };
const stopped = new TypeError('Context is stopped');

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('window', page);
  vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
  vi.stubGlobal('caches', { open: () => Promise.resolve(cache) });
  cache.put.mockReset().mockRejectedValue(stopped);
  cache.delete.mockReset().mockResolvedValue(true);
});
afterEach(() => vi.unstubAllGlobals());

test('[FR-ENG-007] a copy that cannot be renewed is removed', async () => {
  const { keepOnDevice } = await import('./offline.ts');
  await keepOnDevice('/auth/session', {});
  expect(cache.delete).toHaveBeenCalledWith('/auth/session');
});

test('[FR-ENG-007] a page that was left does not remove the copy of the next page', async () => {
  const { keepOnDevice } = await import('./offline.ts');
  page.dispatchEvent(new Event('pagehide'));
  const keeping = keepOnDevice('/auth/session', {});
  await vi.waitFor(() => {
    expect(cache.put).toHaveBeenCalled();
  });
  await new Promise((resolve) => setTimeout(resolve));
  expect(cache.delete).not.toHaveBeenCalled();

  page.dispatchEvent(new Event('pageshow'));
  await keeping;
  expect(cache.delete).toHaveBeenCalledWith('/auth/session');
});

test('[FR-ENG-007] a page that is being left says nothing about its copies', async () => {
  const { getOrKept, keepOnDevice } = await import('./offline.ts');
  cache.delete.mockRejectedValue(stopped);
  await expect(keepOnDevice('/auth/session', {})).resolves.toBeUndefined();

  cache.match.mockRejectedValue(stopped);
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Load failed')));
  await expect(getOrKept('/auth/session')).rejects.toMatchObject({ code: 'UNREACHABLE' });
});

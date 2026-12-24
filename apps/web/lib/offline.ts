import { ApiError, callApi } from './api.ts';

/** This person's own answers from the API. Signing out removes them. */
const OWN = 'own';

/** Some browsers and private windows keep nothing. Then the studio needs a connection. */
const open = async () => {
  try {
    return await caches.open(OWN);
  } catch {
    return undefined;
  }
};

let isShown = true;
if (typeof window !== 'undefined') {
  addEventListener('pagehide', () => (isShown = false));
  addEventListener('pageshow', () => (isShown = true));
}

/** Never comes for a page that was left for good. */
const untilShown = () =>
  new Promise<void>((resolve) => {
    if (isShown) resolve();
    else
      addEventListener(
        'pageshow',
        () => {
          resolve();
        },
        { once: true },
      );
  });

export async function keepOnDevice(path: string, answer: unknown): Promise<void> {
  const cache = await open();
  try {
    await cache?.put(path, Response.json(answer));
  } catch {
    // Safari also ends up here, late, when the page was left while it wrote. The next page has
    // then kept a copy of its own, which has to stay.
    await untilShown();
    // An old copy would look like lost work, so rather none. While a page is being left, Safari
    // can refuse this too, before it says that the page is left.
    await cache?.delete(path).catch(() => undefined);
  }
}

async function onDevice<T>(path: string): Promise<T | undefined> {
  try {
    const found = await (await open())?.match(path);
    return found && ((await found.json()) as T);
  } catch {
    // It cannot be read, for example because the page is being left. That is the same as none.
    return undefined;
  }
}

export async function forgetOnDevice(): Promise<void> {
  try {
    await caches.delete(OWN);
  } catch {
    // Nothing was kept either.
  }
}

/** Asks the API, or this device when the API cannot be reached. */
export async function getOrKept<T>(path: string): Promise<T> {
  try {
    return await callApi<T>('GET', path);
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'UNREACHABLE') throw error;
    const kept = await onDevice<T>(path);
    if (kept === undefined) throw error;
    return kept;
  }
}

export async function changeOnDevice<T>(path: string, change: (kept: T) => T): Promise<void> {
  const kept = await onDevice<T>(path);
  if (kept !== undefined) await keepOnDevice(path, change(kept));
}

/** Everything kept whose path starts like this. */
export async function allOnDevice<T>(start: string): Promise<T[]> {
  const cache = await open();
  // As in onDevice: what cannot be read counts as none.
  const kept = (await cache?.keys().catch(() => undefined)) ?? [];
  const paths = kept.map(({ url }) => new URL(url).pathname);
  const found = await Promise.all(
    paths.filter((path) => path.startsWith(start)).map((path) => onDevice<T>(path)),
  );
  return found.filter((one) => one !== undefined);
}

/**
 * Lets the studio open without a connection from now on. With `isComplete`, everything a
 * workbook needs has been loaded by this page.
 */
export async function prepareForOffline(isComplete: boolean): Promise<void> {
  if (process.env.NODE_ENV === 'development' || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('/sw.js');
    const { active } = await navigator.serviceWorker.ready;
    const files = performance
      .getEntriesByType('resource')
      .map(({ name }) => new URL(name))
      .filter(
        ({ origin, pathname }) =>
          origin === location.origin &&
          // It finds the fonts itself, because not every browser lists them here.
          !pathname.endsWith('.woff2') &&
          /^\/(_next\/static\/|pictures\/|theme\.js$|\w+\.svg$)/.test(pathname),
      )
      .map(({ pathname }) => pathname);
    active?.postMessage({ files: [...new Set(files)], isComplete });
  } catch {
    // The browser does not allow it here. The studio then needs a connection.
  }
}

/** For staff and funders, whose pages need a connection: at least a page that says so. */
export async function prepareForNoConnection(): Promise<void> {
  if (process.env.NODE_ENV === 'development' || !('serviceWorker' in navigator)) return;
  // The browser may not allow it here.
  await navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}

/* global clients, skipWaiting */
// Opens the studio without a connection (FR-ENG-007). lib/offline.ts says what to keep.
// Answers of the API are not kept here: that file keeps the few that are needed.
const FILES = 'files';
const OFFLINE_PAGE = '/studio/offline';
const DIGITS = '/digits.woff2';
/** For everybody who does not write here: only says that there is no connection. */
const NO_CONNECTION = '/no-connection.html';
const PLAIN = [NO_CONNECTION, '/no-connection.css', '/theme.js', '/icon-192.png'];
const isBuilt = (path) => path.startsWith('/_next/static/');

/** The fonts for our letters. Browsers do not always tell the page which ones they loaded. */
async function fontsOf(cache, paths) {
  const styles = await Promise.all(
    paths
      .filter((path) => path.endsWith('.css'))
      .map(async (path) => ({ path, text: await (await cache.match(path)).text() })),
  );
  return styles.flatMap(({ path, text }) =>
    [...text.matchAll(/url\(["']?([^"')]+-latin-(?!ext)[^"')]+\.woff2)["']?\)/g)].map(
      ([, address]) => new URL(address, new URL(path, location.origin)).pathname,
    ),
  );
}

/** The page for "no connection", with everything it loads. */
async function keep({ files, isComplete }) {
  const cache = await caches.open(FILES);
  // A page without the editor would swap a complete set for one that cannot open a workbook.
  if (!isComplete && (await cache.match(OFFLINE_PAGE))) return;
  const page = await fetch(OFFLINE_PAGE);
  if (!page.ok || page.redirected) return;
  const text = await page.clone().text();
  const own = text.match(/\/_next\/static\/[\w./~%()-]+\.(?:js|css|woff2)/g) ?? [];
  const wanted = new Set([DIGITS, ...files, ...own]);
  const add = (paths) =>
    Promise.all(
      paths.map(async (path) => {
        if (!isBuilt(path) || !(await cache.match(path))) await cache.add(path);
      }),
    );
  await add([...wanted]);
  const fonts = await fontsOf(cache, [...wanted]);
  await add(fonts);
  for (const font of fonts) wanted.add(font);
  // Last, so that the page is only there when all it needs is.
  await cache.put(OFFLINE_PAGE, page);
  if (!isComplete) return;
  for (const { url } of await cache.keys()) {
    const { pathname } = new URL(url);
    if (isBuilt(pathname) && !wanted.has(pathname)) await cache.delete(url);
  }
}

addEventListener('install', (event) => {
  event.waitUntil(caches.open(FILES).then((cache) => cache.addAll(PLAIN)));
  skipWaiting();
});
addEventListener('activate', (event) => event.waitUntil(clients.claim()));
addEventListener('message', (event) => {
  // Without a connection there is nothing to fetch, and the next visit asks again.
  event.waitUntil(keep(event.data).catch(() => undefined));
});

addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== location.origin) return;
  if (request.mode === 'navigate') {
    if (!/^\/studio(\/|$)/.test(pathname)) {
      event.respondWith(
        fetch(request).catch(async () => (await caches.match(NO_CONNECTION)) ?? Response.error()),
      );
      return;
    }
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(OFFLINE_PAGE)) ?? Response.error()),
    );
  } else if (isBuilt(pathname)) {
    // Their names change with their contents, so a kept one is never out of date.
    event.respondWith(caches.match(request).then((file) => file ?? fetch(request)));
  } else if (
    /^\/(theme\.js|no-connection\.css|icon-192\.png|digits\.woff2|\w+\.svg|pictures\/.*)$/.test(
      pathname,
    )
  ) {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(request)) ?? Response.error()),
    );
  }
});

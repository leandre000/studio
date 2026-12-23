/* global clients, skipWaiting */
// Opens the studio without a connection (FR-ENG-007). lib/offline.ts says what to keep.
// Answers of the API are not kept here: that file keeps the few that are needed.
const FILES = 'files';
const OFFLINE_PAGE = '/studio/offline';
const isBuilt = (path) => path.startsWith('/_next/static/');

/** The page for "no connection", with everything it loads. */
async function keep({ files, isComplete }) {
  const cache = await caches.open(FILES);
  // A page without the editor would swap a complete set for one that cannot open a workbook.
  if (!isComplete && (await cache.match(OFFLINE_PAGE))) return;
  const page = await fetch(OFFLINE_PAGE);
  if (!page.ok || page.redirected) return;
  const text = await page.clone().text();
  const own = text.match(/\/_next\/static\/[\w./~%()-]+\.(?:js|css|woff2)/g) ?? [];
  const wanted = new Set([...files, ...own]);
  await Promise.all(
    [...wanted].map(async (path) => {
      if (!isBuilt(path) || !(await cache.match(path))) await cache.add(path);
    }),
  );
  // Last, so that the page is only there when all it needs is.
  await cache.put(OFFLINE_PAGE, page);
  if (!isComplete) return;
  for (const { url } of await cache.keys()) {
    const { pathname } = new URL(url);
    if (isBuilt(pathname) && !wanted.has(pathname)) await cache.delete(url);
  }
}

addEventListener('install', () => skipWaiting());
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
    if (!/^\/studio(\/|$)/.test(pathname)) return;
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(OFFLINE_PAGE)) ?? Response.error()),
    );
  } else if (isBuilt(pathname)) {
    // Their names change with their contents, so a kept one is never out of date.
    event.respondWith(caches.match(request).then((file) => file ?? fetch(request)));
  } else if (/^\/(theme\.js|\w+\.svg|pictures\/.*)$/.test(pathname)) {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(request)) ?? Response.error()),
    );
  }
});

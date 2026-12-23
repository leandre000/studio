/** The same ports as in development, so stop `pnpm dev:web` and `pnpm dev:api` first. */
export const WEB_PORT = 3000;
export const API_PORT = 4000;

/** Over HTTPS as on a real site, since Safari refuses the session cookie without it. */
export const HTTPS_PORT = 3443;
export const APP_ORIGIN = `https://localhost:${HTTPS_PORT}`;

/** Files are kept on another address than the site, as on the real one. */
export const STORAGE_PORT = 3444;
export const STORAGE_ORIGIN = `https://localhost:${STORAGE_PORT}`;

export const ENCRYPTION_KEY = Buffer.alloc(32, 7);

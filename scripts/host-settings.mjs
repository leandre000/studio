// Gives the API on Vercel its secrets. Everything else it needs is listed in docs/infra.md.
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';

// Pasting a secret into GitHub easily adds a line break.
const read = (/** @type {string} */ name) => process.env[name]?.trim();
const need = (/** @type {string} */ name) => {
  const value = read(name);
  if (!value) throw new Error(`${name} is missing`);
  return value;
};

const project = `https://api.vercel.com/v10/projects/${need('VERCEL_PROJECT_ID')}/env`;
const team = `teamId=${need('VERCEL_ORG_ID')}`;
const headers = {
  Authorization: `Bearer ${need('VERCEL_TOKEN')}`,
  'Content-Type': 'application/json',
};

/** @param {string} url @param {RequestInit} [init] */
async function call(url, init = {}) {
  const response = await fetch(url, { ...init, headers });
  if (!response.ok) throw new Error(`Vercel answered ${response.status}`);
  return response.json();
}

/** @type {{ envs: { key: string }[] }} */
const { envs } = await call(`${project}?${team}`);
const isSet = (/** @type {string} */ key) => envs.some((env) => env.key === key);

const target = ['production'];
// eslint-disable-next-line security/detect-non-literal-fs-filename -- chosen by the pipeline
const databaseUrl = await readFile(need('APP_DATABASE_URL_FILE'), 'utf8');
const settings = [
  {
    key: 'DATABASE_URL',
    value: databaseUrl,
    type: 'sensitive',
    target,
  },
];
// Each of these switches a part of the site on, and may still be missing.
for (const key of ['RESEND_API_KEY', 'STORAGE_ACCESS_KEY_ID', 'STORAGE_SECRET_ACCESS_KEY']) {
  const value = read(key);
  if (value) settings.push({ key, value, type: 'sensitive', target });
}
// Made once and never replaced: what it encrypted could not be read any more. It stays
// readable in Vercel, so that a copy can be kept somewhere safe.
if (!isSet('ENCRYPTION_KEYS')) {
  const value = `key1:${randomBytes(32).toString('base64')}`;
  settings.push({ key: 'ENCRYPTION_KEYS', value, type: 'encrypted', target });
}
/** @type {{ failed?: unknown[] }} */
const { failed = [] } = await call(`${project}?${team}&upsert=true`, {
  method: 'POST',
  body: JSON.stringify(settings),
});
if (failed.length > 0) throw new Error(`Vercel refused ${failed.length} settings`);
console.log(`Set ${settings.map(({ key }) => key).join(', ')}`);

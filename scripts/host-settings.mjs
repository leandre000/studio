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
// Brevo sends from an address that its owner has confirmed there, so it needs no domain.
const brevo = read('BREVO_API_KEY');
if (brevo) {
  const response = await fetch('https://api.brevo.com/v3/senders', {
    headers: { 'api-key': brevo },
  });
  /** @type {{ senders?: { email: string, active: boolean }[] }} */
  const { senders = [] } = response.ok ? await response.json() : {};
  const sender = senders.find(({ active }) => active)?.email;
  if (sender) {
    settings.push({ key: 'BREVO_API_KEY', value: brevo, type: 'sensitive', target });
    // What somebody has entered in Vercel by hand stays as it is.
    if (!isSet('EMAIL_FROM')) {
      const value = `RCIL Learning Studio <${sender}>`;
      settings.push({ key: 'EMAIL_FROM', value, type: 'encrypted', target });
    }
    if (!isSet('FIRST_ADMIN_EMAIL')) {
      settings.push({ key: 'FIRST_ADMIN_EMAIL', value: sender, type: 'encrypted', target });
    }
  } else {
    console.log(
      `::warning::Brevo is not used yet. It answered ${response.status} and has no confirmed sender for us. See docs/runbooks/email-not-arriving.md`,
    );
  }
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

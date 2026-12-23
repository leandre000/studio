// Lets only our site use the file storage from a browser, then proves that uploading works.
// Run by the deployment. It leaves nothing behind.
import { AwsV4Signer } from 'aws4fetch';
import { createHash, randomUUID } from 'node:crypto';
import { fetchAllowed } from '../src/egress.ts';
import { FileStorage } from '../src/evidence/storage.ts';

// Pasting a secret into GitHub easily adds a line break.
const need = (name: string) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is missing`);
  return value;
};
const settings = {
  endpoint: need('STORAGE_ENDPOINT'),
  region: need('STORAGE_REGION'),
  bucket: need('STORAGE_BUCKET'),
  accessKeyId: need('STORAGE_ACCESS_KEY_ID'),
  secretAccessKey: need('STORAGE_SECRET_ACCESS_KEY'),
};
const site = need('SITE');
const sites = [site, ...(process.env['OTHER_SITES']?.split(',') ?? [])]
  .map((address) => address.trim())
  .filter(Boolean);
const hosts = new Set([new URL(settings.endpoint).hostname]);

const expect = (what: string, answer: Response, wanted: boolean) => {
  if (answer.ok !== wanted) throw new Error(`${what}: storage answered ${answer.status}`);
  console.log(`${what}: ${answer.status}, as it should`);
};

const rules =
  `<CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><CORSRule>` +
  `${sites.map((address) => `<AllowedOrigin>${address}</AllowedOrigin>`).join('')}<AllowedMethod>PUT</AllowedMethod><AllowedMethod>GET</AllowedMethod>` +
  // The PDF reader asks for a file page by page, if storage says that it can.
  ['Accept-Ranges', 'Content-Length', 'Content-Range']
    .map((name) => `<ExposeHeader>${name}</ExposeHeader>`)
    .join('') +
  `<AllowedHeader>*</AllowedHeader><MaxAgeSeconds>3600</MaxAgeSeconds></CORSRule></CORSConfiguration>`;
const signed = await new AwsV4Signer({
  method: 'PUT',
  url: `${settings.endpoint}/${settings.bucket}?cors`,
  headers: {
    'content-type': 'application/xml',
    'content-md5': createHash('md5').update(rules).digest('base64'),
  },
  body: rules,
  accessKeyId: settings.accessKeyId,
  secretAccessKey: settings.secretAccessKey,
  region: settings.region,
  service: 's3',
}).sign();
expect(
  'Only our site may use it from a browser',
  await fetchAllowed(
    signed.url.href,
    { method: 'PUT', headers: signed.headers, body: rules },
    hosts,
  ),
  true,
);

const ask = (url: string, origin: string, method = 'PUT') =>
  fetchAllowed(
    url,
    { method: 'OPTIONS', headers: { origin, 'access-control-request-method': method } },
    hosts,
  );
const send = (url: string, text: string) =>
  fetchAllowed(url, { method: 'PUT', headers: { origin: site }, body: text }, hosts);

const storage = new FileStorage(settings, fetchAllowed);
const key = `checks/${randomUUID()}`;
const { url } = await storage.uploadLink(key, 5);
try {
  for (const address of sites) {
    expect(`A browser on ${address}`, await ask(url, address), true);
    expect(`Reading on ${address}`, await ask(url, address, 'GET'), true);
  }
  expect('A browser on another site', await ask(url, 'https://example.org'), false);
  expect('A larger file than announced', await send(url, 'too large'), false);
  expect('Without a link', await send(url.replace(/\?.*/, ''), 'hello'), false);
  expect('The announced file', await send(url, 'hello'), true);
  if ((await storage.read(key)).toString() !== 'hello') throw new Error('The file came back wrong');
  const saved = await fetchAllowed(await storage.downloadLink(key, 'check.csv'), {}, hosts);
  const isSaved =
    saved.headers.get('content-disposition')?.startsWith('attachment') &&
    saved.headers.get('content-type') === 'application/octet-stream';
  // Worth knowing, but no reason to hold back a release.
  if (!isSaved) console.log('::warning::Some browsers may open a download instead of saving it');
} finally {
  await storage.remove(key);
}
console.log('The file storage works.');

// Fails when more than 70% of a free plan that we can measure is used (TDB 7.8). The nightly
// backup runs it, and its failure becomes an email. docs/vendor-limits.md lists the plans, and
// where to look for those that no program can read.
import pg from 'pg';
import { Bucket, need } from './bucket.ts';

const WARN_AT = 0.7;
const MB = 1e6;

const url = new URL(need('DATABASE_URL_ADMIN'));
url.hostname = url.hostname.replace('-pooler.', '.');
const client = new pg.Client({ connectionString: url.href });
await client.connect();
const { rows } = await client.query<{ bytes: string; emails: string | null }>(`
  SELECT pg_database_size(current_database()) AS bytes,
    (SELECT max(sent) FROM (
      SELECT count(*) AS sent FROM email_outbox
      WHERE sent_at > now() - interval '7 days' GROUP BY sent_at::date) days) AS emails`);
await client.end();
const files = await Bucket.from('STORAGE').list();

const limits = [
  { name: 'Database, MB', used: Number(rows[0]?.bytes) / MB, most: need('LIMIT_DATABASE_MB') },
  {
    name: 'Files, MB',
    used: files.reduce((sum, { size }) => sum + size, 0) / MB,
    most: need('LIMIT_FILES_MB'),
  },
  {
    name: 'Emails on the busiest day of the week',
    used: Number(rows[0]?.emails ?? 0),
    most: need('LIMIT_EMAILS_A_DAY'),
  },
];
let isFull = false;
for (const { name, used, most } of limits) {
  const share = used / Number(most);
  isFull ||= share >= WARN_AT;
  console.log(
    `${share >= WARN_AT ? '::error::' : ''}${name}: ${Math.ceil(used)} of ${most} (${Math.round(share * 100)}%)`,
  );
}
if (isFull) {
  console.log('Read docs/migration-to-paid.md and docs/runbooks/move.md before it is full.');
  process.exitCode = 1;
}

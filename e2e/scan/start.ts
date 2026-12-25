/**
 * Runs the ZAP security scanner against the built studio on this computer, once for each role:
 *
 *   ZAP=/path/to/zap.sh pnpm --filter @studio/e2e scan
 *
 * Without ZAP it is started with Docker. It reads the pages and attacks every endpoint of the
 * API, all on a database of its own. ROLES (such as "admin") and MINUTES narrow it down.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { Pool } from 'pg';
import { addPeople } from '../signed-in.ts';
import { API_PORT, APP_ORIGIN, STORAGE_ORIGIN, WEB_PORT } from '../settings.ts';
import startApi from '../start-api.ts';

const IMAGE =
  'zaproxy/zap-stable:2.17.0@sha256:9624669db72f54d86c4b46a7064518bd9bf79d8c61a4c31befa9923489f328af';
const MINUTES = Number(process.env['MINUTES'] ?? 10);
const ROLES = (process.env['ROLES'] ?? 'student,admin').split(',');
const folder = join(import.meta.dirname, 'results');

/** What ZAP reports although it is right here, each with the reason. */
const ACCEPTED: Record<string, string> = {
  '10202':
    'The API refuses every change that comes from another site, by its Origin header. These forms are sent by the page, and "post" only keeps a password out of the address if the page has not started yet',
  '40045':
    'It looks for Java with Spring, which is not used. The second of two tries was refused for coming too fast, which it takes for a sign',
};

interface Alert {
  pluginid: string;
  alert: string;
  riskcode: string;
  instances: { uri: string; method: string; param: string; evidence: string }[];
}

/** For ZAP's automation, which reads JSON as YAML. */
const planFor = (role: string, cookie: string, csrf: string) => ({
  env: {
    contexts: [
      {
        name: 'studio',
        urls: [APP_ORIGIN],
        includePaths: [`${APP_ORIGIN}/.*`],
        excludePaths: [`${APP_ORIGIN}/api/v1/auth/log.*`, `${APP_ORIGIN}/_next/static/.*`],
      },
    ],
    parameters: { failOnError: true, progressToStdout: true },
  },
  jobs: [
    {
      type: 'replacer',
      parameters: { deleteAllRules: true },
      rules: Object.entries({ Cookie: cookie, 'X-CSRF-Token': csrf, Origin: APP_ORIGIN }).map(
        ([matchString, replacementString]) => ({
          description: matchString,
          matchType: 'req_header',
          matchString,
          matchRegex: false,
          replacementString,
        }),
      ),
    },
    {
      type: 'openapi',
      parameters: { apiFile: join(folder, 'openapi.json'), targetUrl: APP_ORIGIN },
    },
    { type: 'spider', parameters: { url: APP_ORIGIN, maxDuration: 2 } },
    { type: 'passiveScan-wait', parameters: { maxDuration: 2 } },
    { type: 'activeScan', parameters: { maxScanDurationInMins: MINUTES, threadPerHost: 8 } },
    {
      type: 'report',
      parameters: { template: 'traditional-json', reportDir: folder, reportFile: `${role}.json` },
    },
  ],
});

/** Not in one blocking call, since the pages reach ZAP through this program. */
async function runZap(plan: string) {
  const args = ['-cmd', '-silent', '-autorun', plan];
  const mount = `${folder}:${folder}`;
  const docker = ['run', '--rm', '--network', 'host', '--user', 'root', '--volume', mount, IMAGE];
  const own = process.env['ZAP'];
  const zap = own
    ? spawn(own, args, { stdio: 'inherit' })
    : spawn('docker', [...docker, 'zap.sh', ...args], { stdio: 'inherit' });
  await once(zap, 'exit');
}

async function waitForWeb() {
  for (let tries = 0; tries < 100; tries++) {
    const answer = await fetch(`http://localhost:${WEB_PORT}/sign-in`).catch(() => undefined);
    if (answer?.ok) return;
    await setTimeout(200);
  }
  throw new Error('The website did not start');
}

await mkdir(folder, { recursive: true });
const stop = await startApi();
const web = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '--port', String(WEB_PORT)],
  {
    cwd: join(import.meta.dirname, '../../apps/web'),
    env: { ...process.env, STORAGE_ORIGIN },
    stdio: 'inherit',
  },
);
const database = new Pool({ connectionString: process.env['DATABASE_URL_E2E_ADMIN'], max: 1 });
try {
  await waitForWeb();
  let serious = 0;
  for (const role of ROLES) {
    const [person] = await addPeople(database, role, 1);
    if (!person) throw new Error('Nobody was added');
    const api = `http://localhost:${API_PORT}/api/v1`;
    const session = await fetch(`${api}/auth/session`, { headers: { Cookie: person.cookie } });
    const { csrfToken } = (await session.json()) as { csrfToken: string };
    const description = await fetch(`${api}/openapi.json`);
    /* eslint-disable security/detect-non-literal-fs-filename -- in the folder of this file */
    await writeFile(join(folder, 'openapi.json'), await description.text());
    const plan = join(folder, `${role}-plan.yaml`);
    await writeFile(plan, JSON.stringify(planFor(role, person.cookie, csrfToken)));

    await runZap(plan);
    const after = await fetch(`${api}/auth/session`, { headers: { Cookie: person.cookie } });
    if (!after.ok) throw new Error(`The scan signed the ${role} out, so it missed most pages`);
    const report = JSON.parse(await readFile(join(folder, `${role}.json`), 'utf8')) as {
      site: { alerts: Alert[] }[];
    };
    /* eslint-enable security/detect-non-literal-fs-filename */
    for (const found of report.site.flatMap(({ alerts }) => alerts)) {
      const reason = ACCEPTED[found.pluginid];
      const isSerious = Number(found.riskcode) >= 2 && !reason;
      if (isSerious) serious += 1;
      const [first] = found.instances;
      console.log(
        `${role}: ${isSerious ? 'SERIOUS' : 'note'} ${found.pluginid} ${found.alert}, ` +
          `${found.instances.length} times, such as ${first?.method} ${first?.uri} ` +
          `${first?.param} ${first?.evidence}${reason ? ` (accepted: ${reason})` : ''}`,
      );
    }
  }
  if (serious > 0) process.exitCode = 1;
} finally {
  await database.end();
  web.kill();
  await once(web, 'exit');
  await stop();
}

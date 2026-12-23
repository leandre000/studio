/**
 * Writes docs/rtm.csv: every requirement, and the tests that name it.
 *
 *   pnpm requirements
 */
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';

/** What no automatic test can show, or what is not built, and where to read about it. */
const WITHOUT_TEST = {
  'FR-AUTH-010': 'Not in this release (OI-05)',
  'FR-WBK-011': 'Not in this release (OI-04)',
  'FR-ENG-005': 'Not built. Optional, docs/decisions.md',
  'FR-ENG-008': 'Not built. Optional',
  'FR-ANL-007': 'Not built. Optional',
  'FR-LIV-011': 'Not built. Optional',
  'FR-SLS-008': 'Not built. Optional',
  'FR-SLS-009': 'Not built. Optional',
  'FR-AIR-007': 'A rule for people: change request in TDB Appendix D',
  'NFR-PERF-002': 'Load tests, docs/performance.md',
  'NFR-PERF-005': 'Load tests, docs/performance.md',
  'NFR-PERF-006': 'Load tests, docs/performance.md',
  'NFR-SCL-003': 'Load tests, docs/performance.md',
  'NFR-SCL-001': 'By settings, docs/migration-to-paid.md',
  'NFR-SEC-005': 'Secret scan in CI on every change',
  'NFR-SEC-007': 'Waiting: docs/security/self-assessment.md and the penetration test (C9)',
  'NFR-REL-001': 'To be measured once the site is in use',
  'NFR-REL-002': 'Nightly workflow, tested by restoring each copy. Retention of 30 days',
  'NFR-REL-003': 'Drill in docs/performance.md. The 1 hour needs a paid database (C8)',
  'NFR-USE-002': 'To be tried with real students in the pilot',
  'NFR-USE-005': 'checkPage() measures every control in the browser tests',
  'NFR-MNT-001': 'Not counted yet, docs/performance.md',
  'NFR-MNT-003': 'docker/Dockerfile, tried by hand, docs/migration-to-paid.md',
  'NFR-CMP-006': 'Waiting for legal counsel (OI-01). Test data only until then',
};

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1e8 });
const text = await readFile('docs/spec/SRS.md', 'utf8');
const requirements = new Map();
for (const [, id, rest] of text.matchAll(/^\| ?(N?FR-[A-Z]+-\d+) ?\|(.*)$/gm)) {
  if (requirements.has(id)) continue;
  const cells = rest.split('|').map((cell) => cell.trim());
  requirements.set(id, {
    priority: cells.find((cell) => /^(Must|Should|Could|Won't)/.test(cell)) ?? 'Quality',
    tests: new Set(),
  });
}
const files = git('ls-files', '*.test.ts', '*.spec.ts', '*.stories.tsx').trim().split('\n');
for (const file of files) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a file of this repository
  for (const [id] of (await readFile(file, 'utf8')).matchAll(/N?FR-[A-Z]+-\d+/g)) {
    requirements.get(id)?.tests.add(file);
  }
}

const rows = [];
const open = [];
for (const [id, { priority, tests }] of requirements) {
  const reason = id.startsWith('FR-CHT')
    ? 'Not built. Deferred unless ADR-009 is accepted'
    : WITHOUT_TEST[id];
  const shown = tests.size > 0 ? [...tests].sort().join(' ') : (reason ?? 'NO TEST');
  if (tests.size === 0 && !reason) open.push(id);
  rows.push([id, priority, tests.size > 0 ? 'has tests' : 'see note', shown]);
}
const line = (cells) => cells.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',');
await writeFile(
  'docs/rtm.csv',
  [['Requirement', 'Priority', 'State', 'Tests or note'], ...rows].map(line).join('\n') + '\n',
);
console.log(
  `${rows.length} requirements, ${rows.filter(([, , state]) => state === 'has tests').length} with a test.`,
);
if (open.length > 0) {
  console.error(`Neither a test nor a reason: ${open.join(', ')}`);
  process.exitCode = 1;
}

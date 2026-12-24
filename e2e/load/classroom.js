/* global __ENV */
/**
 * Scenarios (b) and (e): a session with 60 students who all write, with autosave, and of whom one
 * is on the class screen (FR-LIV-003).
 */
import exec from 'k6/execution';
import { sleep } from 'k6';
import { Trend } from 'k6/metrics';
import { call, FEW_FAIL, filled } from './calls.js';

const { reviewers, session, exercise } = filled;
// STUDENTS=30 for a smaller class.
const students = filled.students.slice(0, Number(__ENV.STUDENTS ?? 60));
const [host] = reviewers;
const [shown] = students;
const duration = __ENV.DURATION ?? '60s';
const SESSION = `/live/sessions/${session}`;

/** From sending words to seeing them on the class screen. */
const delay = new Trend('screen_delay', true);

export const options = {
  scenarios: {
    writing: {
      executor: 'per-vu-iterations',
      exec: 'write',
      vus: students.length,
      maxDuration: '2h',
    },
    screen: { executor: 'constant-vus', exec: 'watch', vus: 1, duration, startTime: '5s' },
    host: { executor: 'constant-vus', exec: 'teach', vus: 1, duration },
  },
  thresholds: {
    ...FEW_FAIL,
    screen_delay: ['p(95)<2000'],
    http_req_duration: ['p(95)<400'],
  },
};

export function setup() {
  for (const student of students) call(student, 'POST', `${SESSION}/join`);
  call(shown, 'POST', `${SESSION}/share`, { showName: false });
  call(host, 'POST', `${SESSION}/screen`, { show: 'spotlight', userId: shown.id });
  return {
    until:
      Date.now() + (Number.parseFloat(duration) * (duration.endsWith('m') ? 60 : 1) + 5) * 1000,
  };
}

/** What the page of a student does: look every 3 seconds, and save every 5 while writing. */
export function write({ until }) {
  const me = students[exec.scenario.iterationInTest];
  // Sixty phones never do everything in the same moment.
  sleep(Math.random() * 3);
  const { workbookId, sectionId } = call(me, 'POST', `/live/exercises/${exercise}/answer`).json();
  let revision = 0;
  let second = 0;
  while (Date.now() < until) {
    second += 1;
    if (me.id === shown.id)
      call(me, 'PUT', `${SESSION}/state`, { contentMd: `Sent at ${Date.now()}` });
    if (second % 3 === 0) call(me, 'GET', SESSION);
    if (second % 5 === 0) {
      const contentMd = `Word ${'by word '.repeat(second)}`;
      const saved = call(me, 'PATCH', `/workbooks/${workbookId}/sections/${sectionId}`, {
        revision,
        contentMd,
      });
      revision = saved.json('revision') ?? revision;
    }
    sleep(1);
  }
}

let last = '';
export function watch() {
  const text = call(host, 'GET', `${SESSION}/projection`).json('spotlight.contentMd') ?? '';
  if (text !== last) delay.add(Date.now() - Number(text.split(' ').at(-1)));
  last = text;
  sleep(0.75);
}

export function teach() {
  call(host, 'GET', `${SESSION}/console`);
  sleep(2.5);
}

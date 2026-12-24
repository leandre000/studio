/* global __ENV */
/** Scenario (d): 15 reviewers on a queue of 2,000 while 100 students send their evidence. */
import exec from 'k6/execution';
import { sleep } from 'k6';
import { call, FEW_FAIL, filled } from './calls.js';

const { drafts, reviewers } = filled;
const students = filled.students.slice(0, 100);
const cookies = Object.fromEntries(filled.students.map(({ id, cookie }) => [id, cookie]));
const duration = __ENV.DURATION ?? '30s';

export const options = {
  scenarios: {
    reviewing: { executor: 'constant-vus', exec: 'review', vus: reviewers.length, duration },
    submitting: { executor: 'constant-vus', exec: 'submit', vus: students.length, duration },
  },
  thresholds: {
    ...FEW_FAIL,
    'http_req_duration{method:GET}': ['p(95)<400'],
    'http_req_duration{method:POST}': ['p(95)<800'],
    'http_req_duration{name:GET /review/queue}': ['p(95)<400'],
  },
};

export function review() {
  const me = reviewers[exec.vu.idInTest % reviewers.length];
  const { items } = call(me, 'GET', '/review/queue').json();
  const item = items[Math.floor(Math.random() * items.length)];
  if (item) call(me, 'GET', `/review/items/${item.id}`);
  sleep(1);
}

/** Each piece can be sent once, so the students take the next one that nobody has sent. */
export function submit() {
  // A hundred people do not press the button in the same moment.
  sleep(Math.random() * 15);
  const draft = drafts[exec.scenario.iterationInTest];
  if (draft) {
    const me = { id: draft.ownerId, cookie: cookies[draft.ownerId] };
    call(me, 'POST', `/artifacts/${draft.id}/submit`, { note: 'Please look at this' });
  }
}

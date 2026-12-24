/* global __ENV */
/** Scenario (a): 200 students who open their home, and one page after it, again and again. */
import exec from 'k6/execution';
import { sleep } from 'k6';
import { call, FEW_FAIL, filled } from './calls.js';

const { students } = filled;
const HOME = ['/auth/session', '/me/dashboard', '/me/engagement', '/notifications/unread'];
const NEXT = ['/artifacts', '/me/feedback', '/workbooks', '/courses/RES-202', '/live/sessions'];

export const options = {
  scenarios: {
    browsing: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '10s', target: students.length },
        { duration: __ENV.DURATION ?? '60s', target: students.length },
      ],
    },
  },
  thresholds: { ...FEW_FAIL, http_req_duration: ['p(95)<400'] },
};

export default function browse() {
  const me = students[(exec.vu.idInTest - 1) % students.length];
  for (const path of HOME) call(me, 'GET', path);
  sleep(3 + Math.random() * 4);
  call(me, 'GET', NEXT[Math.floor(Math.random() * NEXT.length)]);
  sleep(3 + Math.random() * 4);
}

/* global __ENV */
/** Scenario (d), the part of the reviewers: 15 of them on a queue of 2,000 (prompt, Phase 2). */
import exec from 'k6/execution';
import { sleep } from 'k6';
import { call, FEW_FAIL, filled } from './calls.js';

const { reviewers } = filled;

export const options = {
  vus: reviewers.length,
  duration: __ENV.DURATION ?? '30s',
  thresholds: { ...FEW_FAIL, 'http_req_duration{name:GET /review/queue}': ['p(95)<400'] },
};

export default function readQueue() {
  const me = reviewers[exec.vu.idInTest % reviewers.length];
  const { items } = call(me, 'GET', '/review/queue').json();
  const item = items[Math.floor(Math.random() * items.length)];
  if (item) call(me, 'GET', `/review/items/${item.id}`);
  sleep(1);
}

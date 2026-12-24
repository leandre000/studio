/** Scenario (c): 40 students who each send a file of 10 MB in the same moment. */
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import http from 'k6/http';
import { Trend } from 'k6/metrics';
import { call, FEW_FAIL, filled } from './calls.js';

const MEGABYTES = 10;
const text = `plot,species\n${'B-01,Papyrus and other sedges by the river\n'.repeat(MEGABYTES * 24_000)}`;
const students = filled.students.slice(0, 40);

/** From saying that the file was sent to being able to use it. */
const checked = new Trend('file_checked', true);

export const options = {
  // The storage of the tests has a certificate of its own.
  insecureSkipTLSVerify: true,
  scenarios: {
    sending: { executor: 'per-vu-iterations', vus: students.length, iterations: 1 },
  },
  thresholds: {
    ...FEW_FAIL,
    'http_req_duration{name:POST /artifacts/upload-slot}': ['p(95)<800'],
    'http_req_duration{name:POST /artifacts/:id/confirm}': ['p(95)<800'],
    file_checked: ['max<300000'],
  },
};

export default function send() {
  const me = students[exec.scenario.iterationInTest];
  const { id, url } = call(me, 'POST', '/artifacts/upload-slot', {
    title: 'Plot counts',
    description: '',
    capturedOn: null,
    outcomeIds: [filled.outcome],
    keepLocation: false,
    file: { name: 'counts.csv', size: text.length },
  }).json();
  const sent = http.put(url, text, { tags: { name: 'PUT to the storage' } });
  check(sent, { 'the file arrived': ({ status }) => status === 200 });
  const from = Date.now();
  call(me, 'POST', `/artifacts/${id}/confirm`);
  while (Date.now() - from < 300_000) {
    sleep(1);
    const { versions } = call(me, 'GET', `/artifacts/${id}`).json();
    if (versions[0].state === 'checking') continue;
    check(versions[0], { 'the file is accepted': ({ state }) => state === 'ready' });
    checked.add(Date.now() - from);
    return;
  }
}

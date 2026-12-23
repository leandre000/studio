/* global __ENV, open */
import { check } from 'k6';
import http from 'k6/http';

const { API, ORIGIN, FILLED } = __ENV;

/** What `start.ts` put into the database. */
export const filled = JSON.parse(open(FILLED));

const tokens = {};

/** One call as this person. Changes carry the token that the page would send. */
export function call(person, method, path, body) {
  const headers = { Cookie: person.cookie, Origin: ORIGIN, 'Content-Type': 'application/json' };
  if (method !== 'GET') {
    tokens[person.id] ??= http
      .get(`${API}/auth/session`, { headers: { Cookie: person.cookie } })
      .json('csrfToken');
    headers['X-CSRF-Token'] = tokens[person.id];
  }
  const answer = http.request(method, `${API}${path}`, body && JSON.stringify(body), {
    headers,
    // One line in the results for all sessions, workbooks and so on.
    tags: { name: `${method} ${path.replace(/[\da-f]{8}-[\da-f-]{27}/g, ':id')}` },
  });
  check(answer, { 'the call worked': ({ status }) => status < 300 });
  return answer;
}

/** Fewer than 0.5% may fail (prompt, Part 9). */
export const FEW_FAIL = { http_req_failed: ['rate<0.005'], checks: ['rate>0.995'] };

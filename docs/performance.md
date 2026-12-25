# Speed, load and failures

Measured on **23 December 2026**. All of it ran on one computer with four cores, which held the database, the API, the website and the made-up people at once. Where it says "limit", the requirement sets it.

**What this shows:** the program is fast enough, and loses nothing when something breaks. **What it does not show:** that the paid servers and the connection of a real classroom are. The same tests have to run on production's configuration before the pilot (go-live items 8 and 20). They must not run against the test site, because Vercel forbids it without permission.

## Load

Run one with `pnpm --filter @studio/e2e load <file>`. It needs [k6](https://k6.io). `DURATION` sets how long.

| Test                                                                    | Result                                                                                                                      | Limit                                                       |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `dashboards.js`: 200 people open their pages for 5 minutes              | 30,675 requests, none failed. 95% within 35 ms                                                                              | 400 ms (NFR-PERF-002, 005)                                  |
| `uploads.js`: 40 files of 10 MB at once                                 | None failed. Asking for a place 360 ms, confirming 477 ms (95%). All checked after 20.5 s, without a scanner                | 800 ms for writes                                           |
| `queue.js`: 15 reviewers, 2,000 reviews waiting, 100 students send work | None failed. 95% of reads within 172 ms, of writes within 96 ms                                                             | 400 ms and 800 ms                                           |
| The same, with all 100 students in the first second                     | None failed. 95% of reads within 697 ms, of writes within 859 ms                                                            | **Over both.** One second in which everything was asked for |
| `classroom.js`: 60 students write, one class screen, for 30 minutes     | 61,884 requests, none failed. New words on the class screen after 0.74 s (95%), at most 0.79 s. 95% of answers within 51 ms | 2 s on the class screen (NFR-PERF-006)                      |

Everybody in these tests shared one internet address, as a class behind one router does (NFR-SEC-006).

## Years of work

On 25 December 2026, with 2,000 students in 40 cohorts, 20,000 pieces of evidence, 90,000 earlier versions of texts and 200,000 lines in the audit log:

| Who asks                                             | List of students | Analytics |
| ---------------------------------------------------- | ---------------- | --------- |
| An administrator, who sees all 2,000                 | 0.95 s           | 0.78 s    |
| A reviewer or course lead of 4 cohorts, 200 students | 0.3 s            | 0.3 s     |
| Somebody who looks after all 40 cohorts              | **5.2 s**        | **6.2 s** |

Impact takes 0.5 s, and every other page answers within 0.3 s. The first row was 8.4 s before PostgreSQL was told not to compile these questions (`jit`). The last row stays slow, because the database checks each row for staff. Give nobody all cohorts who can be an administrator instead, or close old cohorts for them.

## Render's free server

Render's free plan gives an API a tenth of a processor. The same tests on 25 December 2026, with the API held to that size on this computer:

| What was done                              | Result                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------------------- |
| 15 students write in a live class          | 95% of answers within 292 ms, words on the class screen after 0.73 s         |
| 30 students                                | 95% within 407 ms (just over the limit of 400 ms), class screen after 0.97 s |
| 60 students                                | **95% within 2.04 s**, class screen after 2.9 s. Over both limits            |
| One person signs in                        | 0.6 s                                                                        |
| 30 people sign in at the same moment       | **The last one waits 17.8 s**, because checking a password needs a processor |
| The API starts after a pause of 15 minutes | **20.7 s**, and Render's own wake-up comes on top                            |

So the API stays on Vercel, also for the pilot. `docker/render-api.yaml` holds the plan for a paid server at Render.

## Pages

The budgets run in CI, with a slowed-down phone and 4G connection. A pull request over a budget cannot be merged. The home page shows its main content within 2.5 seconds (NFR-PERF-001), and loads no more than 250 KB of JavaScript (NFR-PERF-004).

These are laboratory numbers. Nobody has measured the pages on phones in Rwanda yet.

## Failures

| What was broken, while a student was typing    | What happened                                                                |
| ---------------------------------------------- | ---------------------------------------------------------------------------- |
| The API was killed with text on its way        | The page said "Offline. Saved on this device". Saved 7.9 s after the restart |
| Every connection to the database was cut       | Saved after 4.0 s                                                            |
| The database refused connections for 8 seconds | Saved 5.9 s after it was back                                                |

Nothing was lost (NFR-REL-004). The first two rows are what a new deployment or a sleeping free host looks like to a student.

## Backup and restore

| Step                                                         | A small database | 150 MB of data              |
| ------------------------------------------------------------ | ---------------- | --------------------------- |
| Backup, encryption and a test restore                        | 5.3 s            | 13.6 s, for a file of 57 MB |
| Restore, with [the runbook](runbooks/restore-from-backup.md) |                  | 1.4 s                       |

The number of rows, a checksum of the text, and all 238 access rules were the same afterwards. So restoring takes minutes, most of it for a person to notice and decide. The limit is 4 hours. At most one day of work is lost, because backups are made at night (NFR-REL-003).

Uploaded files are not in the backup (C14).

## How much of the API the tests reach

Its 331 tests reach 97% of the lines and 84% of the branches (NFR-MNT-001 asks for 80%). For signing in, access, review and publishing the requirement asks for 100%. They reach 99% of the lines for signing in and reviews, and 96% for publishing. What is missing there is mostly what happens when a PDF cannot be made. Count again with `pnpm --filter @studio/api test:coverage`. The tests in a real browser come on top and are not counted.

## Not done yet

- The same load on production's configuration, with a real ClamAV.
- A rehearsal in the real classroom, with its projector and its connection (OI-09).

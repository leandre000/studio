# Costs

One row per service. Copy each price from the vendor's page on the day it is entered, with the date. Amounts are blank until then; do not estimate them here.

| Service                                   | Plan                                            | Needed by                            | Why                                            | Current price | Date and source |
| ----------------------------------------- | ----------------------------------------------- | ------------------------------------ | ---------------------------------------------- | ------------- | --------------- |
| API hosting (Render)                      | Paid, always on                                 | Before the pilot                     | C8: the pilot runs in production without sleep |               |                 |
| Database (Neon)                           | Paid, point-in-time recovery                    | Before the pilot                     | C8, C14                                        |               |                 |
| Background worker with ClamAV             | Small paid worker with enough memory for ClamAV | Before the first real student upload | C7: no student files to a public scanner       |               |                 |
| Independent penetration test              | One test and one retest                         | Before the pilot                     | C9                                             |               |                 |
| Second storage provider for nightly dumps | To be chosen                                    | First day with real data             | C14                                            |               |                 |
| Web hosting (Vercel)                      | Free, then Pro if terms or limits require it    | Check the terms before the pilot     | TDB 7.8                                        |               |                 |
| File storage (Cloudflare R2)              | Free allowance, then paid                       | When usage passes 70%                | TDB 7.8                                        |               |                 |
| Email (Resend)                            | Free, then paid                                 | When volume requires it              | TDB 7.8                                        |               |                 |
| Error monitoring (Sentry)                 | Free, then paid                                 | When volume requires it              | TDB 7.8                                        |               |                 |

The first four rows need budget approval from Pascal or the CTO. See `DECISIONS-PENDING.md`.

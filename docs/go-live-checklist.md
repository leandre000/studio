# Go-live checklist

The 28 items of the technical design (Appendix B), with their state on **23 December 2026**. **The studio is not ready for real students.** What is left is mostly not code: money, approvals, an independent test, and a rehearsal.

"Ready" means that our part is done and somebody has to confirm it. Nobody has signed anything yet.

| #   | Item                                                           | State        | What there is                                                                                    | What is left, and who                                               |
| --- | -------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| 1   | All "must" requirements accepted                               | Ready        | [The list](rtm.csv) of 177 requirements: 144 have tests, 33 say how else they are met or why not | Pascal and the course leads accept them                             |
| 2   | No open critical or high defects                               | Ready        | None known                                                                                       | Look again after the penetration test                               |
| 3   | Penetration test                                               | **Not done** | [The brief](security/penetration-test-brief.md)                                                  | Pascal: budget and company (C9)                                     |
| 4   | Security self-assessment                                       | Ready        | [By chapter](security/self-assessment.md), with its gaps                                         | Close the six points at its end                                     |
| 5   | Tests of who may do what                                       | Done         | They run on every change                                                                         |                                                                     |
| 6   | Security headers                                               | Done         | In force. Every deployment checks them                                                           | Check again on production                                           |
| 7   | Two-step sign-in for all staff                                 | Done         | The API lets no staff in without it                                                              |                                                                     |
| 8   | Load test on production's configuration                        | **Not done** | Passed on one computer ([results](performance.md))                                               | Repeat on the paid hosts                                            |
| 9   | Accessibility                                                  | Partly       | Tools, keyboard, narrow screens ([results](accessibility.md))                                    | Somebody who uses a screen reader                                   |
| 10  | Backups for 30 days, and a restore                             | Partly       | Every night. Each is restored once as a test. A restore was done by hand                         | A second provider, and a copy of the files (C14)                    |
| 11  | Alarms                                                         | **Not done** | `/readyz` for an uptime service. GitHub emails when a backup fails                               | An uptime service, and who is called                                |
| 12  | New secrets, in a vault with two holders                       | **Not done** | [How to replace them](runbooks/rotate-secrets.md)                                                | Pascal: the vault and the second person                             |
| 13  | Privacy notice and periods approved                            | **Not done** | A short draft on the screen                                                                      | CTO with counsel (OI-01, OI-03). Then we build the job that deletes |
| 14  | Domain and email domain                                        | **Not done** | Everything is a setting                                                                          | Pascal: choose and pay                                              |
| 15  | Runbooks                                                       | Partly       | [All written](runbooks/README.md). Restore was tried                                             | Walk through the others once, with whoever is on call               |
| 16  | A place to ask for help                                        | **Not done** |                                                                                                  | RCIL: an address, and who answers                                   |
| 17  | Guides                                                         | Ready        | [For students](guides/students.md), [for administrators](guides/administrators.md)               | Somebody who does not know the studio reads them                    |
| 18  | Going back tried on staging                                    | **Not done** | [The steps](runbooks/go-back.md). Every migration goes back and forth in CI                      | Try it once                                                         |
| 19  | Pilot group                                                    | **Not done** | Import of a list                                                                                 | Course leads: the names                                             |
| 20  | Live class tried in the real room                              | **Not done** | Built and tested                                                                                 | Course leads: a room, a date (OI-09)                                |
| 21  | Decision about Team Chat                                       | Ready        | [Deferred](adr/009-team-chat.md)                                                                 | CTO confirms (OI-06)                                                |
| 22  | Lessons for staff                                              | **Not done** | The Learning Space, with examples                                                                | Course leads write and approve them (OI-08)                         |
| 23  | AI is off                                                      | Done         | Tests prove that it answers "off" and that nothing calls outside                                 | Check again on production                                           |
| 24  | Decision to go live                                            | **Not done** |                                                                                                  | CTO, last of all                                                    |
| 25  | Counsel confirms where data is kept                            | **Not done** | Everything is in Frankfurt                                                                       | CTO with counsel (OI-01)                                            |
| 26  | Paid plans                                                     | **Not done** | [The steps](migration-to-paid.md) and [the costs](costs.md)                                      | Pascal: budget (C8)                                                 |
| 27  | Malware scanner                                                | **Not done** | Built, and tried in CI against a real ClamAV                                                     | Pascal: budget (C7)                                                 |
| 28  | Internet addresses only in one table, and erasure removes them | Done         | Tests                                                                                            |                                                                     |

## Also needed

- **Real course texts.** What is there is made up.
- **The choices marked Provisional** in [DECISIONS-PENDING.md](DECISIONS-PENDING.md).

## Not built, on purpose

- Team Chat (ADR-009), and everything that uses AI.
- What the requirements call "could": badges and live training for staff.
- Deleting data after a period, because the periods are not approved (OI-03). The shortest one is counted in years.

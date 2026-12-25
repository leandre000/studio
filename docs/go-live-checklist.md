# Go-live checklist

The 28 items of the technical design (Appendix B), with their state on **25 December 2026**. **They are for the full launch.** For the pilot with RCIL's own registered students, Leandre decided on 23 December to begin on free plans, with short policies and without lawyers ([decisions](decisions.md)). What that leaves open is marked here.

"Ready" means that our part is done and somebody has to confirm it. Nobody has signed anything yet.

| #   | Item                                                           | State        | What there is                                                                                    | What is left, and who                                 |
| --- | -------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| 1   | All "must" requirements accepted                               | Ready        | [The list](rtm.csv) of 177 requirements: 152 have tests, 25 say how else they are met or why not | Leandre and the course leads accept them              |
| 2   | No open critical or high defects                               | Ready        | None known                                                                                       | Look again after the penetration test                 |
| 3   | Penetration test                                               | **Not done** | [The brief](security/penetration-test-brief.md)                                                  | Leandre: budget and company (C9)                      |
| 4   | Security self-assessment                                       | Ready        | [By chapter](security/self-assessment.md), with its gaps                                         | Close the six points at its end                       |
| 5   | Tests of who may do what                                       | Done         | They run on every change                                                                         |                                                       |
| 6   | Security headers                                               | Done         | In force. Every deployment checks them                                                           | Check again on production                             |
| 7   | Two-step sign-in for all staff                                 | Done         | The API lets no staff in without it                                                              |                                                       |
| 8   | Load test on production's configuration                        | **Not done** | Passed on one computer ([results](performance.md))                                               | Repeat on the paid hosts                              |
| 9   | Accessibility                                                  | Partly       | Tools, keyboard, narrow screens ([results](accessibility.md))                                    | Somebody who uses a screen reader                     |
| 10  | Backups for 30 days, and a restore                             | Partly       | Every night. Each is restored once as a test. A restore was done by hand                         | A second company for the copies (C14)                 |
| 11  | Alarms                                                         | **Not done** | `/readyz` for an uptime service. The sites every hour, backups and limits every night, by email  | An uptime service, and who is called                  |
| 12  | New secrets, in a vault with two holders                       | **Not done** | [How to replace them](runbooks/rotate-secrets.md)                                                | Leandre: the vault and the second person              |
| 13  | Privacy notice and periods approved                            | **Not done** | [Five short policies](policies.md), and a daily job that deletes                                 | Leandre and the CTO, with counsel (OI-01, OI-03)      |
| 14  | Domain and email domain                                        | **Not done** | Everything is a setting                                                                          | Leandre: choose and pay                               |
| 15  | Runbooks                                                       | Partly       | [All written](runbooks/README.md). Restore was tried                                             | Walk through the others once, with whoever is on call |
| 16  | A place to ask for help                                        | **Not done** |                                                                                                  | RCIL: an address, and who answers                     |
| 17  | Guides                                                         | Ready        | [For students](guides/students.md), [for administrators](guides/administrators.md)               | Somebody who does not know the studio reads them      |
| 18  | Going back tried on staging                                    | **Not done** | [The steps](runbooks/go-back.md). Every migration goes back and forth in CI                      | Try it once                                           |
| 19  | Pilot group                                                    | **Not done** | Import of a list                                                                                 | Course leads: the names                               |
| 20  | Live class tried in the real room                              | **Not done** | Built and tested                                                                                 | Course leads: a room, a date (OI-09)                  |
| 21  | Decision about Team Chat                                       | Ready        | [Deferred](adr/009-team-chat.md)                                                                 | CTO confirms (OI-06)                                  |
| 22  | Lessons for staff                                              | **Not done** | The Learning Space, with examples                                                                | Course leads write and approve them (OI-08)           |
| 23  | AI is off                                                      | Done         | Tests prove that it answers "off" and that nothing calls outside                                 | Check again on production                             |
| 24  | Decision to go live                                            | **Not done** |                                                                                                  | CTO, last of all                                      |
| 25  | Counsel confirms where data is kept                            | **Not done** | Everything is in Frankfurt                                                                       | CTO with counsel (OI-01)                              |
| 26  | Paid plans                                                     | **Not done** | [The steps](migration-to-paid.md) and [the costs](costs.md)                                      | Leandre: budget (C8)                                  |
| 27  | Malware scanner                                                | **Not done** | Built, and tried in CI against a real ClamAV                                                     | Leandre: budget (C7)                                  |
| 28  | Internet addresses only in one table, and erasure removes them | Done         | Tests                                                                                            |                                                       |

## Also needed

- **Real course texts.** There is none in the studio yet.
- **The choices marked Provisional** in [DECISIONS-PENDING.md](DECISIONS-PENDING.md).

## Not built, on purpose

- Team Chat (ADR-009), and everything that uses AI.

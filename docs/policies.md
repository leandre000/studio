# Policies

The studio shows five short policies at `/policies`, also to people without an account. They were written for the pilot on 25 December 2026, without a lawyer, and wait for Leandre's approval (OI-01, OI-03). The texts are in `apps/web/app/(public)/policies/page.tsx`.

Everybody accepts the privacy screen at their first sign-in. When the privacy notice or the rule about photos changes in a way that matters to people, change `PRIVACY_NOTICE_VERSION` in `packages/shared/src/constants.ts`. Then everybody is asked again.

## Where each promise is kept

| Promise                                                      | How                                                                                            |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| A copy of everything, or erasure                             | People, Manage, in the studio. [Guide for administrators](guides/administrators.md)            |
| Location is removed from photos                              | `apps/api/src/evidence/file-check.ts`                                                          |
| Classmates see a draft only if it is opened to them          | Row-level security, tested in `apps/api/test/sharing.test.ts`                                  |
| Funders see totals and published work only                   | `apps/api/test/publishing.test.ts`                                                             |
| Links, sent emails and old sign-ins: 30 days                 | `delete_expired`, once a day                                                                   |
| Internet addresses and notifications: 12 months              | `delete_expired`, once a day                                                                   |
| Answers in live classes: three years after the class is over | `delete_expired`, once a day. A cohort needs its last day for this                             |
| Earlier versions: all for 30 days, then one a day            | `apps/api/src/workbook/workbook.service.ts`                                                    |
| Files that were removed: 30 days                             | `remove_unused_files`, once a day. Uploads that never finished go after one day                |
| 25 MB a file, 100 MB a student                               | `apps/api/src/evidence/room.ts`. Administrators change the numbers under Studio settings       |
| Student work: three years after the programme                | By hand. An administrator erases the people of a cohort that ended more than three years ago   |
| Backups: 30 days                                             | GitHub deletes them. [Erase again after a restore](runbooks/erase-after-restore.md)            |
| Audit log: seven years                                       | Nobody can change or delete it. Deleting after seven years is not built, and first due in 2033 |

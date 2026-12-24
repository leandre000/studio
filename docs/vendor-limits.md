# What the free plans allow

Read on the vendors' own pages on **23 December 2026**. Vendors change these. Read the pages again every month, and correct this page and the date.

**Move to a paid plan when 70% of a limit is used** (TDB 7.8), and in any case before the first real student ([how](migration-to-paid.md)).

| Service        | Free each month                                                                                         | When it is used up                                                             | Source                                                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub Actions | No limit on minutes for public repositories, 2,000 for private ones, 500 MB for backups and other files | Tests, deployments **and the nightly backup** stop until the next month        | [Included usage](https://docs.github.com/en/billing/reference/product-usage-included), [billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) |
| Vercel Hobby   | 1 million function calls, 4 hours of computing (CPU), 360 GB-hours of memory, 100 GB of traffic         | Vercel can pause the whole team. It does not start again by itself             | [Hobby plan](https://vercel.com/docs/plans/hobby), [fair use](https://vercel.com/docs/limits/fair-use-guidelines)                                                            |
| Neon Free      | 100 computing hours, 1 GB of data, 5 GB of traffic, 5 GB of files, 6 hours to go back                   | Hours or traffic: the database stops until the next month. Space: saving fails | [Free plan](https://neon.com/faqs/free-plan-limits-and-quotas), [prices](https://neon.com/pricing.md)                                                                        |
| Resend Free    | 3,000 emails, at most 100 a day                                                                         | Emails wait in our queue and are tried 6 times, then marked as failed          | [Limits](https://resend.com/docs/knowledge-base/account-quotas-and-limits)                                                                                                   |
| Brevo Free     | 300 emails a day                                                                                        | Emails wait in our queue and are tried 6 times, then marked as failed          | [Prices](https://www.brevo.com/pricing/)                                                                                                                                     |
| Render Hobby   | 5 GB of traffic, shared by everything in the workspace                                                  | $0.15 for each further GB if a card is linked. Otherwise the services stop     | [Prices](https://render.com/pricing)                                                                                                                                         |

## What to know

- **Vercel's free plan is for personal or non-commercial use** ([terms, section 4](https://vercel.com/legal/terms)). Whether a training programme of RCIL counts as that is for RCIL to decide, and to ask Vercel if in doubt.
- **Vercel does not allow load tests or penetration tests without its permission.** So ours run on another computer, and a tester has to ask first ([brief](security/penetration-test-brief.md)).
- **GitHub's minutes are free since the repository is public** (24 December 2026). If it becomes private again, they are the tightest limit. One full test run takes about 42 minutes. The browser tests therefore run once for a change, in its pull request, and not again when exactly the same files are merged. In the first two days the project used about 1,960 minutes.
- **A class is what uses Vercel's calls.** In the load test, 60 students who wrote without a break, with their class screen, made about 124,000 calls in an hour. That is 12% of a month.
- **The 100 emails a day** are few on the first day of a cohort: an invitation for each of 60 students, and feedback on top.

## Where to look

The nightly backup measures production's database, files and emails, and tells you at 70%. The others have to be looked at once a week:

| Service | Page                                |
| ------- | ----------------------------------- |
| GitHub  | https://github.com/settings/billing |
| Vercel  | The team's **Usage** page           |
| Neon    | The project's dashboard             |
| Brevo   | The menu with your name, **Usage**  |
| Resend  | **Settings**, **Usage**             |
| Render  | **Billing**                         |

# The test site

Test data only (OI-01). Everything runs on free plans.

| Part     | Where                             | Address                                 |
| -------- | --------------------------------- | --------------------------------------- |
| Website  | Vercel, project `rcil-studio`     | https://rcil-studio.vercel.app          |
| API      | Vercel, project `rcil-studio-api` | https://rcil-studio-api.vercel.app      |
| Database | Neon, PostgreSQL 18, Frankfurt    | in the secret `DATABASE_URL_ADMIN`      |
| Email    | Resend                            | sends from `onboarding@resend.dev`      |
| Files    | Neon object storage, Frankfurt    | the private bucket `uploads`            |
| Backups  | GitHub, encrypted, kept 30 days   | the runs of the workflow that made them |

Browsers only talk to the website, which passes `/api/v1` on to the API. Both run in Frankfurt.

## How a change gets there

Every merge to `main` that passes CI starts `deploy-staging.yml`. It makes and tests a backup, updates the database, gives the API its secrets, deploys the API and then the website, and checks the result. Without the first secrets below it deploys nothing and says so.

## Secrets in GitHub

Enter these under Settings, Secrets and variables, Actions, as repository secrets.

| Name                        | What it is                                                                     |
| --------------------------- | ------------------------------------------------------------------------------ |
| `DATABASE_URL_ADMIN`        | The connection address Neon shows, with its password                           |
| `VERCEL_TOKEN`              | A token from Vercel, Account Settings, Tokens, limited to the team             |
| `RESEND_API_KEY`            | A key from Resend that may only send. Without it, emails wait in the queue     |
| `STORAGE_ACCESS_KEY_ID`     | The access key ID of a Neon storage credential that may read and write         |
| `STORAGE_SECRET_ACCESS_KEY` | Its secret access key. Without both, the Evidence Board takes no files         |
| `BACKUP_PASSPHRASE`         | A long random text. Keep a copy elsewhere: without it, no backup can be opened |

## Settings in Vercel

The workflow sets `DATABASE_URL`, `RESEND_API_KEY`, the two storage keys and `ENCRYPTION_KEYS` on the API project. It makes `ENCRYPTION_KEYS` once and never replaces it. **Copy its value from Vercel into a password manager after the first deployment.** A restored database is of little use without it, because two-step sign-in secrets are encrypted with it.

These were entered by hand and are not secret: `APP_ORIGIN`, `OTHER_ORIGINS`, `TRUSTED_PROXIES`, `FIRST_ADMIN_EMAIL` and `FIRST_ADMIN_NAME` on the API project, and `API_ORIGIN` on the website project.

The database passwords of the API, the migrations and reporting are worked out from the administrator's password, so there is only one to keep.

## A second address

The website can also be reached through something that stands in front of it, such as an own domain at another provider. For each such address:

1. Add it to `OTHER_ORIGINS` on the API project, with commas between several. The API refuses changes sent from any address it does not know.
2. Add it to `OTHER_SITES` in the deployment workflow. File storage then takes files from it, and every deployment checks that it reaches the API, keeps the security headers and does not keep answers.

Links in emails open `APP_ORIGIN`. On the test site that is `https://rcil-studio.onrender.com`, and Vercel's own address is in `OTHER_ORIGINS`, because at least one connection in Rwanda does not reach `vercel.app`.

`https://rcil-studio.onrender.com` stands in front. It is a free static site at Render that only passes requests on. `render.yaml` describes it. Changes to that file are applied by hand in Render, under Blueprints.

- Its traffic counts towards the 5 GB a month that all of the Render workspace shares. Beyond that, Render stops the workspace's services for the rest of the month, or charges if a card is linked.
- Everyone who comes through it has Render's address on the internet (seen on 23 December 2026). They share the limit on requests per address, and the audit log cannot tell them apart by address.

## The first administrator

When there is no administrator yet, the API invites `FIRST_ADMIN_EMAIL` as it starts. Until there is an email domain, Resend delivers only to the address that owns the Resend account, so nobody else can receive an invitation or a password reset.

## File storage

Make the credential in Neon: open the project, choose the branch the site uses, then **Settings**, **Credentials**, **Create credential**, with `storage:read` and `storage:write`. Put its two values straight into the GitHub secrets above.

Each deployment lets only our site send and read files from a browser. It then uploads a tiny file, checks that a larger one and one without a signed link are refused, and removes it again.

`TEST_DATA_ONLY` lets the board take files without a malware scanner, and says so on the page. **It must not be set where real students work.** There, `CLAMAV_HOST` has to point to our own scanner, which needs a small server that is always on.

## Limits of this setup

- Vercel calls the API every hour from 07:00 to 20:00 in Rwanda, up to 15 minutes late on the free plan. The morning summaries and the warnings about late reviews wait for that call, or for somebody to use the studio.
- Uploaded files are not in the nightly backup. They are test files. Real files need a copy with a second provider (C14).
- The free Neon database sleeps after 5 minutes without use, so the first page after a pause is slow.
- The API runs as short-lived copies. Limits on requests per address are counted in each copy, not across them. Account locks are in the database, so they always hold.
- Live sessions ask for news every few seconds instead of keeping a connection open, because Vercel ends connections. That uses its monthly calls ([limits](vendor-limits.md)).

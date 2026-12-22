# The test site

Test data only (OI-01). Everything runs on free plans.

| Part     | Where                             | Address                                 |
| -------- | --------------------------------- | --------------------------------------- |
| Website  | Vercel, project `rcil-studio`     | https://rcil-studio.vercel.app          |
| API      | Vercel, project `rcil-studio-api` | https://rcil-studio-api.vercel.app      |
| Database | Neon, PostgreSQL 16, Frankfurt    | in the secret `DATABASE_URL_ADMIN`      |
| Email    | Resend                            | sends from `onboarding@resend.dev`      |
| Backups  | GitHub, encrypted, kept 30 days   | the runs of the workflow that made them |

Browsers only talk to the website, which passes `/api/v1` on to the API. Both run in Frankfurt.

## How a change gets there

Every merge to `main` that passes CI starts `deploy-staging.yml`. It makes and tests a backup, updates the database, gives the API its secrets, deploys the API and then the website, and checks the result. Without the secrets below it deploys nothing and says so.

## Secrets in GitHub

Enter these under Settings, Secrets and variables, Actions, as repository secrets.

| Name                 | What it is                                                                     |
| -------------------- | ------------------------------------------------------------------------------ |
| `DATABASE_URL_ADMIN` | The connection address Neon shows, with its password                           |
| `VERCEL_TOKEN`       | A token from Vercel, Account Settings, Tokens, limited to the team             |
| `RESEND_API_KEY`     | A key from Resend that may only send. Without it, emails wait in the queue     |
| `BACKUP_PASSPHRASE`  | A long random text. Keep a copy elsewhere: without it, no backup can be opened |

## Settings in Vercel

The workflow sets `DATABASE_URL`, `RESEND_API_KEY` and `ENCRYPTION_KEYS` on the API project. It makes `ENCRYPTION_KEYS` once and never replaces it. **Copy its value from Vercel into a password manager after the first deployment.** A restored database is of little use without it, because two-step sign-in secrets are encrypted with it.

These were entered by hand and are not secret: `APP_ORIGIN`, `TRUSTED_PROXIES`, `FIRST_ADMIN_EMAIL` and `FIRST_ADMIN_NAME` on the API project, and `API_ORIGIN` on the website project.

The database passwords of the API, the migrations and reporting are worked out from the administrator's password, so there is only one to keep.

## The first administrator

When there is no administrator yet, the API invites `FIRST_ADMIN_EMAIL` as it starts. Until there is an email domain, Resend delivers only to the address that owns the Resend account, so nobody else can receive an invitation or a password reset.

## Limits of this setup

- The free Neon database sleeps after 5 minutes without use, so the first page after a pause is slow.
- The API runs as short-lived copies. Limits on requests per address are counted in each copy, not across them. Account locks are in the database, so they always hold.
- Live sessions (Phase 2) need connections that stay open. Check then whether Vercel can hold them, or move the API to a server that is always on.

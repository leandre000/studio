# Where the studio runs

Everything is on free plans ([limits](vendor-limits.md)). There are three separate places, and no key opens two of them.

|                 | Testing                             | The test site                                      | Production                                                 |
| --------------- | ----------------------------------- | -------------------------------------------------- | ---------------------------------------------------------- |
| For             | Every change, by the tests          | Trying new versions                                | Real students and staff                                    |
| Data            | Made up, thrown away after each run | Nothing made up. Whoever you invite                | Real. Starts empty, and refuses made-up people             |
| Website         | GitHub's computer                   | https://rcil-studio.vercel.app                     | https://rcil-learning.vercel.app                           |
| Second address  |                                     | https://rcil-studio.onrender.com                   | https://rcil-learning.onrender.com                         |
| API             | GitHub's computer                   | https://rcil-studio-api.vercel.app                 | https://rcil-learning-api.vercel.app                       |
| Database, files | A container                         | Neon, project `fragrant-boat-96182417`             | Neon, project `crimson-voice-27675178`                     |
| A new version   | Every pull request                  | By itself, after each merge that passes CI         | **When somebody presses the button**                       |
| Backups         |                                     | Its own private bucket at Neon, encrypted, 30 days | The test site's private bucket at Neon, encrypted, 30 days |
| Emails          | A stand-in                          | Brevo, or Resend without it                        | Brevo, or Resend without it                                |

Browsers only talk to the website, which passes `/api/v1` on to the API. Both run in Frankfurt. The whole studio also runs [on a server of your own](own-server.md).

## How a change gets there

1. A pull request runs all tests. A person reviews and merges it.
2. The merge starts **Deploy to the test site**.
3. Five automatic people go through the whole test site in a browser, from the invitation to a published paper ([what they do](runbooks/automatic-people.md)).
4. Look at the test site. When it is good, open **Actions**, **Deploy to production**, **Run workflow** in GitHub. It waits until the test site has the version and the automatic people went through it, and refuses one that did not work there.

Invite real students to production, not to the test site. New versions are tried there first, and the automatic people work in it.

Both do the same steps (`deploy.yml`): back up, restore that copy, run the new migrations on the copy, forwards, backwards and forwards, then change the real database, deploy the API and the website, and check that they answer. If a step fails, the ones after it do not happen, and an issue in GitHub tells you.

## Secrets in GitHub

Settings, **Secrets and variables**, **Actions**, as repository secrets.

| Test site                   | Production                       | What it is                                                                                        |
| --------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------- |
| `DATABASE_URL_ADMIN`        | `PROD_DATABASE_URL_ADMIN`        | The connection address Neon shows, with its password                                              |
| `STORAGE_ACCESS_KEY_ID`     | `PROD_STORAGE_ACCESS_KEY_ID`     | The access key ID of a Neon storage credential that may read and write                            |
| `STORAGE_SECRET_ACCESS_KEY` | `PROD_STORAGE_SECRET_ACCESS_KEY` | Its secret access key                                                                             |
| `BACKUP_PASSPHRASE`         | `PROD_BACKUP_PASSPHRASE`         | A long random text. Keep a copy elsewhere: without it, no backup can be opened                    |
| `VERCEL_TOKEN`              | the same                         | A token from Vercel, Account Settings, Tokens, limited to the team                                |
| `BREVO_API_KEY`             | the same                         | Sends emails to everybody, without a domain ([how](runbooks/email-not-arriving.md))               |
| `RESEND_API_KEY`            | the same                         | Used when there is no Brevo key. Without a domain it reaches only the owner of the Resend account |

## Settings in Vercel

The deployment sets the secrets on the API project. It makes `ENCRYPTION_KEYS` once and never replaces it. **Copy its value from Vercel into a password manager after the first deployment, for each place.** A restored database is of little use without it, because two-step sign-in secrets are encrypted with it.

With Brevo, the deployment also fills in `EMAIL_FROM` and `FIRST_ADMIN_EMAIL` with the address that is confirmed at Brevo, if they are not set yet.

These are entered by hand and are not secret: `APP_ORIGIN`, `OTHER_ORIGINS`, `TRUSTED_PROXIES` and `FIRST_ADMIN_NAME` on the API project, and `API_ORIGIN` on the website project.

The database passwords of the API, the migrations and reporting are worked out from the administrator's password, so there is only one to keep.

## A second address

At least one connection in Rwanda does not reach `vercel.app`. A free static site at Render stands in front and only passes requests on. `render.yaml` describes one for each place. Changes to that file are applied by hand in Render, under Blueprints.

For each address that stands in front, also an own domain at another provider:

1. Add it to `OTHER_ORIGINS` on the API project, with commas between several. The API refuses changes sent from any address it does not know.
2. Add it to `other_sites` in the deployment's workflow. File storage then takes files from it, and every deployment checks that it reaches the API, keeps the security headers and does not keep answers.

Links in emails open `APP_ORIGIN`. That is the address at Render, on both places.

- Render's traffic counts towards the 5 GB a month that all of the Render workspace shares. Beyond that, Render stops the workspace's services for the rest of the month, or charges if a card is linked.
- Everyone who comes through it has Render's address on the internet (seen on 23 December 2026). They share the limit on requests per address, and the audit log cannot tell them apart by address.

## The first administrator

When there is no administrator yet, the API invites `FIRST_ADMIN_EMAIL` as it starts. Everybody else is invited in the studio, by email, link or code ([guide](guides/administrators.md)).

`AUTHENTICATOR_NAME` is what the studio is called in authenticator apps. The deployment adds “(staging)” on the test site, because one person can have an account on both.

## File storage

Make the credential in Neon: open the project, choose the branch, then **Settings**, **Credentials**, **Create credential**, with `storage:read` and `storage:write`. Put its two values straight into the GitHub secrets above.

Each deployment lets only our site send and read files from a browser. It then uploads a tiny file, checks that a larger one and one without a signed link are refused, and removes it again.

Nothing scans files for malware, because no free plan has room for a scanner. `SAFE_FILES_ONLY` therefore draws photos anew, turns away documents with anything in them that can run, and lets students add no ZIP files. `TEST_DATA_ONLY` allows every kind and adds made-up courses, for developers. **It must not be set where real students work.** `CLAMAV_HOST` ends both, and points to a scanner of our own.

**Room:** administrators see how much is used under **Studio settings**, and set the limits for a file, a student and the whole studio there. Once a day, files that were removed 30 days ago and uploads that never finished are deleted.

## What watches it

- **Do the sites answer?** Every hour of the day. **Nightly backup:** both places, and 70% of the limits for the database, the files and emails. When one fails, GitHub opens an issue and sends an email.
- **Security.** Every change is checked by `ci.yml` and by CodeQL, whose findings are under **Security** in GitHub. Every Sunday, `weekly.yml` looks for newly known holes in the packages and containers, for secrets in the whole history, and lets a scanner attack a copy as each of the five roles. When it finds something, [these steps](runbooks/security-finding.md) help.
- GitHub stops timed workflows in a public repository after 60 days without any change to it, and sends an email first. Press **Enable workflow** then.
- For an alarm within minutes, let an uptime service look at `/readyz`. On a free Neon database that keeps it awake and uses up its hours, so wait for the paid plan.

## Limits of this setup

- Vercel calls the API every hour from 07:00 to 20:00 in Rwanda, up to 15 minutes late on the free plan. The morning summaries, the warnings about late reviews and the daily deletion wait for that call, or for somebody to use the studio.
- Production's backups are at the same company as its database, in another project with other keys. A second company is better, and any storage that speaks the S3 protocol will do: change `backup_endpoint` in `deploy-production.yml` and the settings at the top of `backup.yml` (C14).
- The free Neon database sleeps after 5 minutes without use, so the first page after a pause is slow.
- The API runs as short-lived copies. Limits on requests per address are counted in each copy, not across them. Account locks are in the database, so they always hold.
- Live sessions ask for news every few seconds instead of keeping a connection open, because Vercel ends connections. That uses its monthly calls ([limits](vendor-limits.md)).

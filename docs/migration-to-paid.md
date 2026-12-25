# Moving to paid plans

This has to be finished **before the first real student is invited** (C8). Leandre decides about the costs. Prices are in [costs.md](costs.md).

## What moves, and why

| Part     | Now          | Then                                               | Why                                                                                       |
| -------- | ------------ | -------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Database | Neon Free    | Neon Launch, a new project                         | Does not run out in the middle of a month. Can go back up to 7 days                       |
| API      | Vercel Hobby | A container that is always on, such as at Render   | Reaches the malware scanner on a private network. Limits per address count correctly      |
| Scanner  | None         | ClamAV beside the API, with 3 GB of memory or more | Without it, no real student may add a file (C7)                                           |
| Website  | Vercel Hobby | Vercel Pro, or a container beside the API          | The free plan is for personal or non-commercial use                                       |
| Files    | Neon storage | The same, in the new project                       | A copy with a second provider is needed as well (C14)                                     |
| Address  | vercel.app   | An own domain                                      | Emails reach everybody, and providers in Rwanda that do not find vercel.app do not matter |

_Provisional: the choice of Render for the API, and of its size._ Any host that runs containers and private services will do.

**Production exists already on free plans** ([infra.md](infra.md)), so this is a move of real data: use [move](runbooks/move.md) for the database and the files, instead of steps 1, 2 and 4 with empty ones. For one server that holds everything, see [own-server.md](own-server.md).

## Before

1. Approvals: the budget (C7, C8), and counsel's written answer about where data may be kept (OI-01). If that is not Frankfurt, choose the other region everywhere below.
2. An own domain. Vercel Pro includes one for the first year, also with the ending `.studio` ([which](https://vercel.com/docs/domains/free-domain-with-pro)).
3. Two people who can open the password manager that will hold the new secrets.

## Steps

Each step can be tried before the next one. Until step 8, nobody uses the new site.

1. **Database.** In Neon, make the project `rcil-studio-production` in Frankfurt with PostgreSQL 18, on the Launch plan. Set the history to 7 days. Note the owner's address, without `-pooler`.
2. **Tables.** On a computer with this repository:

   ```sh
   export DATABASE_URL_ADMIN='...'            # from step 1. Not in a file of this repository
   export APP_DATABASE_URL_FILE=/tmp/app-url  # the address for the API goes here
   node db/scripts/prepare-host.ts            # without TEST_DATA_ONLY, so without made-up people
   ```

3. **Email.** In Resend, add the domain and enter the records it shows (SPF, DKIM) where the domain is managed. Add a DMARC record as well. Make a key that can only send. If more than 100 emails a day are likely, choose the Pro plan.
4. **Files.** Make the bucket `uploads` and a credential that reads and writes, as in [infra.md](infra.md). Then run `node apps/api/scripts/prepare-storage.ts` with the settings that the workflow gives it.
5. **Scanner.** At Render, make a _private_ service in Frankfurt from the image `clamav/clamav:1.5`, with at least 3 GB of memory and a disk at `/var/lib/clamav`. It must have no public address, because it has no password. Set `CLAMD_CONF_StreamMaxLength` to `60M`, because teaching files may have 50 MB.
6. **API.** Make a web service from `docker/Dockerfile`, target `api`, in the same region and network.

   | Setting                                            | Value                                                                               |
   | -------------------------------------------------- | ----------------------------------------------------------------------------------- |
   | `NODE_ENV`                                         | `production`                                                                        |
   | `DATABASE_URL`                                     | what step 2 wrote                                                                   |
   | `APP_ORIGIN`                                       | `https://` and the own domain                                                       |
   | `ENCRYPTION_KEYS`                                  | `key1:` and what `openssl rand -base64 32` prints. **Not the one of the test site** |
   | `RESEND_API_KEY`, `EMAIL_FROM`                     | from step 3                                                                         |
   | `STORAGE_ENDPOINT`, `_REGION`, `_BUCKET`, two keys | from step 4                                                                         |
   | `CLAMAV_HOST`                                      | the private address of the scanner, such as `clamav:3310`                           |
   | `LIVE_ENABLED`                                     | `true`                                                                              |
   | `TRUSTED_PROXIES`                                  | how many servers stand in front. Check it in step 8                                 |
   | `FIRST_ADMIN_EMAIL`, `FIRST_ADMIN_NAME`            | the first administrator                                                             |
   | `TEST_DATA_ONLY`                                   | **leave it out**                                                                    |

   Its health check is `/healthz`. The image runs only as long as the settings make sense, and otherwise says which one does not.

7. **Website.** On Vercel Pro, make a second project from this repository with `API_ORIGIN` and `STORAGE_ORIGIN`. Or build the target `web` with `--build-arg API_ORIGIN=...` and run it beside the API. Point the domain at it.
8. **Try it**, with made-up people, and remove them afterwards:
   - `scripts/smoke.sh https://<domain> https://<api> <version>`
   - Send the [EICAR test file](https://www.eicar.org/download-anti-malware-testfile/) as evidence. It has to be refused. Stop the scanner and send a photo. It has to wait.
   - Sign in from a phone and a computer. The audit log has to show two different addresses. If both are the same, `TRUSTED_PROXIES` is too low.
   - Run the load tests against the new site, once its hosts agree ([performance.md](performance.md)).
9. **Backups.** Copy the nightly workflow with the new `DATABASE_URL_ADMIN` and another `BACKUP_PASSPHRASE`. Send a copy to a second provider as well (C14). Restore one, and write down the time.
10. **Alarms.** Let an uptime service look at `/readyz` every minute and call somebody. Set a limit for spending at every vendor.

## If it goes wrong

Nothing on the test site changes, so there is nothing to undo until real students are in. After that, go back with [these steps](runbooks/go-back.md) and the database's own history.

## What was tried

On 23 December 2026 both images were built and started from this repository. The API answered with its database, and the website reached the API through it. Render and ClamAV have not been tried, because that costs money. The code for the scanner is tried against a real ClamAV on every change.

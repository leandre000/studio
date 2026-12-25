# The studio on a server of your own

The whole studio runs in containers on one computer: website, API, database, files, and the scanner if there is room. It needs only [Docker](https://docs.docker.com/get-docker/). Use it to try things out, or to leave the free vendors.

## Try it on your computer

```sh
scripts/studio.sh start
scripts/studio.sh admin you@example.org "Your name"   # prints a link for the first administrator
```

Then open http://localhost:3000. The first start takes some minutes, because it builds the containers. Later ones take about 20 seconds. `scripts/studio.sh` alone lists the other commands.

The first start makes the passwords and writes them to `docker/studio.env`. **Keep a copy of that file in a password manager.** It never goes into the repository.

## Run it for others

You need a Linux server that is always on, with 4 GB of memory (7 GB with the scanner), a domain, and ports 80 and 443 open.

1. Point `studio.example.org` **and** `files.studio.example.org` at the server.
2. Start it once as above, then change these lines in `docker/studio.env`:

   ```sh
   SITE_ADDRESS=https://studio.example.org
   FILES_ADDRESS=https://files.studio.example.org
   COMPOSE_PROFILES=domain          # or domain,scanner
   DOMAIN=studio.example.org
   TRUSTED_PROXIES=2
   BREVO_API_KEY=...
   EMAIL_FROM=RCIL Learning Studio <somebody@example.org>
   # With the scanner, students may add every kind of file:
   # CLAMAV_HOST=scanner:3310
   # SAFE_FILES_ONLY=false
   ```

3. Run `scripts/studio.sh start` again. The certificates come by themselves.
4. Back up every night with `cron`, and copy the folder to another place:

   ```sh
   17 1 * * * cd /opt/studio && scripts/studio.sh backup /var/backups/studio
   ```

   The uploaded files are in the volume `rcil-studio_files`. Copy them with `copy-files.ts` ([how](runbooks/move.md)).

**Update:** `git pull`, then `scripts/studio.sh backup <folder>`, then `scripts/studio.sh start`.
**Go back:** `git checkout <the version before>`, then `scripts/studio.sh start`.
**Move the data here from the vendors:** [move](runbooks/move.md).

## How it is locked

The website, the API and the file storage run with a disk that cannot be written to and without an administrator's powers. Only the ports of the website and the files are open, and only on the computer itself until the `domain` part is on. The images hold no npm and no secrets. CI builds them on every change, starts the whole studio, makes and restores a backup, looks for known holes, and keeps a list of all their parts for 90 days.

## What was tried

On 25 December 2026, on one computer: start in 22 seconds, a link for the first administrator, uploads through signed links, a backup with its restore, and a move of the database and 1,100 files. **Not tried:** the `domain` part with a real domain, and the scanner beside the rest.

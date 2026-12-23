# Restore the database from a backup

A backup is made every night and before every deployment. Each one is restored into an empty database straight away, and the run fails if that does not work.

For a mistake made in the last few hours, Neon's own restore is quicker: open the project in Neon and choose Restore. The free plan goes back 6 hours.

1. In GitHub, open Actions, then the run of "Nightly backup" or "Deploy to the test site" you want, and download the file under Artifacts. Unzip it.
2. Decrypt it. The passphrase is `BACKUP_PASSPHRASE`, from the password manager.

   ```sh
   gpg --decrypt --output studio.dump studio-*.dump.gpg
   ```

3. In Neon, make a new, empty database with the same owner. Leave the old one alone until the end. Put the new address, without `-pooler`, in `NEW`.
4. Restore into it.

   ```sh
   psql "$NEW" -c 'GRANT ALL ON SCHEMA public TO studio_migrator; GRANT studio_migrator TO CURRENT_USER; CREATE EXTENSION citext; CREATE EXTENSION pgcrypto;'
   pg_restore --list studio.dump | grep -vE ' (SCHEMA - public|COMMENT - SCHEMA public) | DEFAULT ACL .* cloud_admin$' > list
   pg_restore --dbname "$NEW" --no-owner --role studio_migrator --exit-on-error --use-list list studio.dump
   ```

5. Run erasures again, as in [Run erasures again after a restore](erase-after-restore.md).
6. Put the new address in the GitHub secret `DATABASE_URL_ADMIN`, and run "Deploy to the test site" by hand.
7. Sign in and check that recent work is there. Then delete `studio.dump`: it is not encrypted.

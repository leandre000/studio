# Restore the database from a backup

A backup is made every night and before every deployment. Each one is restored into an empty database straight away, and the run fails if that does not work.

For a mistake made in the last few hours, Neon's own restore is quicker: open the project in Neon and choose Restore. The free plan goes back 6 hours.

1. **Get the backup.**
   - _Test site:_ in GitHub, open Actions, then the run of "Nightly backup" or "Deploy to the test site" you want, and download the file under Artifacts. Unzip it.
   - _Production:_ it is in the private bucket of the test site's Neon project. With that project's storage key:

     ```sh
     export PLACE=production BACKUP_STORAGE_ENDPOINT=... BACKUP_STORAGE_REGION=eu-central-1 BACKUP_STORAGE_BUCKET=uploads
     export BACKUP_STORAGE_ACCESS_KEY_ID=... BACKUP_STORAGE_SECRET_ACCESS_KEY=...
     node apps/api/scripts/keep-backup.ts list
     node apps/api/scripts/keep-backup.ts get newest .
     ```

2. In Neon, make a new, empty database with the same owner. Leave the old one alone until the end.
3. Restore into it. The passphrase is `BACKUP_PASSPHRASE` or `PROD_BACKUP_PASSPHRASE`, from the password manager.

   ```sh
   export TO_DATABASE_URL_ADMIN=... BACKUP_PASSPHRASE=...
   scripts/move-database.sh studio-....dump.gpg
   ```

4. Run erasures again, as in [Run erasures again after a restore](erase-after-restore.md).
5. Put the new address in the GitHub secret `DATABASE_URL_ADMIN` or `PROD_DATABASE_URL_ADMIN`, and run that deployment by hand.
6. Sign in and check that recent work is there.

**Are uploaded files lost too?** Production's are copied every night as well. Bring them back with `node apps/api/scripts/copy-files.ts unlock`: from the bucket above, with `PLACE=production`, to the new one ([settings](move.md)).

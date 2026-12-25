# Move to another vendor or plan

For when a free plan is full, or to leave a vendor. The database can go to any PostgreSQL 18, and the files to any storage that speaks the S3 protocol, such as Neon, Cloudflare R2 or [our own server](../own-server.md). The scripts copy, count and compare both sides. They never change the old place, so it stays as the way back.

Choose an evening without a class. Tell people that the studio is closed for an hour.

1. **Make the new places**, empty: a PostgreSQL 18 database in Frankfurt, and a private bucket with a key that reads and writes.
2. **Copy the files now**, while people still work. It takes only what is missing, so it can run again later.

   ```sh
   export FROM_STORAGE_ENDPOINT=... FROM_STORAGE_REGION=... FROM_STORAGE_BUCKET=uploads
   export FROM_STORAGE_ACCESS_KEY_ID=... FROM_STORAGE_SECRET_ACCESS_KEY=...
   export TO_STORAGE_ENDPOINT=... TO_STORAGE_REGION=... TO_STORAGE_BUCKET=uploads
   export TO_STORAGE_ACCESS_KEY_ID=... TO_STORAGE_SECRET_ACCESS_KEY=...
   node apps/api/scripts/copy-files.ts copy
   ```

3. **Close the studio.** In Vercel, open the API project, **Settings**, and choose **Pause**. Nobody can save anything now.
4. **Copy the files again**, for what came last, and then the database:

   ```sh
   export FROM_DATABASE_URL_ADMIN=...   # the old owner's address
   export TO_DATABASE_URL_ADMIN=...     # the new owner's address
   scripts/move-database.sh
   ```

   It ends with "Every row is the same on both sides". If it does not, open the studio again as it was, and look for the reason.

5. **Change over.** Put the new addresses and keys into the GitHub secrets ([which](../infra.md)), and the new storage address into the workflow. Open the API project again, and run the deployment by hand. It sets the passwords of the new database.
6. **Look.** Sign in, open a workbook, a photo and a paper. Save something.
7. **Keep the old place for 14 days**, then delete it.

**Back again:** put the old addresses and keys back, and deploy. What people wrote since step 5 is only in the new place, so decide quickly.

## What was tried

On 25 December 2026: 57 tables moved between two databases in 5 seconds, a backup restored into an empty one in 3 seconds, and 1,100 files copied, locked and unlocked. The copy refused a database that was not empty, and a wrong passphrase. The data was small and made up. Between two vendors, the internet decides how long it takes.

# Go back to the version before

1. In Vercel, open `rcil-studio-api`, then **Deployments**. Next to the last one that worked, choose **Instant Rollback**. Do the same for `rcil-studio`. This takes seconds.
2. **Did the new version change the database?** GitHub shows it: the deployment log says "Applied:" and the names. The old version usually works with the newer database, because changes add things first. If it does not, take one step back. It asks for nothing, so be sure:

   ```sh
   pnpm db:rollback
   ```

   On the site for real people this is refused, because it deletes what they wrote in the new tables. There, repair the program instead, or use the backup.

   What the step added is gone then. If that holds work of students, use the backup made before the deployment instead ([restore](restore-from-backup.md)).

3. Vercel keeps the old version until somebody promotes a new one. After the repair is merged, check with `/healthz` that the new `version` is live. If not, choose **Undo Rollback** in Vercel.

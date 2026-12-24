# The database cannot be reached

A free Neon database sleeps after 5 minutes. Waking takes a few seconds, and `"db":"waking"` for that long is normal.

1. **Is it Neon?** Look at https://neonstatus.com.
2. **Is this month's allowance used up?** In Neon, open the project. When the computing hours or the traffic of a free project run out, it stops until the next month ([limits](../vendor-limits.md)).
3. **Was the password changed?** Then update `DATABASE_URL_ADMIN` in GitHub and run "Deploy to the test site". The other passwords follow from it.
4. **Is it full?** Reading works, saving does not, and the logs say so. A free project holds 1 GB. Move to a paid plan, as in [Moving to paid plans](../migration-to-paid.md).

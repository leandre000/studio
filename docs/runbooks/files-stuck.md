# Files wait for their check

Every file waits until the malware scanner has answered. Nothing passes without it.

1. **How many wait, and since when?** In Neon:

   ```sql
   SELECT state, count(*), min(created_at) FROM artifact_versions WHERE state = 'checking' GROUP BY state;
   ```

2. **Does the scanner run?** Where real students work, `CLAMAV_HOST` points to it. In its logs, look for a stop because of memory. ClamAV asks for at least 3 GB, and loads new signatures every day.
3. **Start it again.** Files that wait are checked by themselves, the oldest first, as soon as somebody uses the studio. Nobody has to send them again.
4. **It stays off for longer?** Tell staff and students. **Never set `TEST_DATA_ONLY` where real students work**, because that turns the check off.

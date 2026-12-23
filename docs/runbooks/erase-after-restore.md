# Run erasures again after a restore

A backup still holds everybody who was erased after it was made. Do this before anybody uses a restored database, right after step 4 of "Restore the database from a backup".

1. List who was erased since the backup, from the old database. Use the time the backup was made.

   ```sh
   psql "$OLD" -Atc "SELECT target_id FROM audit_log WHERE action = 'data.erased' AND at > '2027-03-01 01:00+00'" > erased
   ```

   If the old database is lost, ask every administrator whom they erased since then. The restored log lists everything before the backup.

2. Erase them again in the restored database.

   ```sh
   while read -r id; do
     psql "$NEW" -v ON_ERROR_STOP=1 -v id="$id" <<'SQL'
   BEGIN;
   SET LOCAL ROLE studio_migrator;
   SELECT set_config('app.roles', 'admin', true);
   SELECT erase_person(:'id');
   INSERT INTO audit_log (action, target_type, target_id) VALUES ('data.erased', 'user', :'id');
   COMMIT;
   SQL
   done < erased
   ```

   Every one should answer `t`. An `f` means that the backup does not know the person, or that they were erased before it.

3. Start the API with the restored database. It removes the files of these people by itself. `SELECT count(*) FROM files_to_remove` goes to 0, about ten minutes after the last erasure.
4. Delete the file `erased`.

A backup made on or after the erasure needs none of this. Backups are kept for 30 days, so an erased person is in none of them after that.

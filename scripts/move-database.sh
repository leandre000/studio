#!/usr/bin/env bash
# Fills a new, empty database from another one or from a backup, and compares every table.
# It never changes what it reads from.
#
#   scripts/move-database.sh                        from FROM_DATABASE_URL_ADMIN
#   scripts/move-database.sh studio-....dump.gpg    from a backup, with BACKUP_PASSPHRASE
#
# Needs TO_DATABASE_URL_ADMIN, the owner's address of the new database, and Docker.
# docs/runbooks/move.md says what to do before and after.
set -euo pipefail
: "${TO_DATABASE_URL_ADMIN:?}"
backup=${1:-}
work=$(mktemp -d)
# The tools run inside a container, which reads and writes only this folder.
chmod 700 "$work"
trap 'rm -rf "$work"' EXIT

# Copying needs connections of its own, not Neon's shared ones.
direct() { tr -d '[:space:]' <<<"$1" | sed 's/-pooler\././'; }
TO=$(direct "$TO_DATABASE_URL_ADMIN")
FROM=$(direct "${FROM_DATABASE_URL_ADMIN:-}")
export TO FROM

run() {
  docker run --rm --interactive --network "${DOCKER_NETWORK:-bridge}" --env TO --env FROM \
    --volume "$work:/work" "$image" "$@"
}
image=postgres:17-alpine
image="postgres:$(($(run sh -c 'psql "$TO" -Atc "SHOW server_version_num"') / 10000))-alpine"
ask() { run sh -c "psql \"\$$1\" -v ON_ERROR_STOP=1 -At -f -"; }

if [[ $(ask TO <<<"SELECT count(*) FROM pg_tables WHERE schemaname = 'public'") != 0 ]]; then
  echo 'The new database is not empty. Nothing was changed.' >&2
  exit 1
fi

if [[ -n $backup ]]; then
  gpg --batch --quiet --decrypt --pinentry-mode loopback --passphrase-fd 3 \
    --output "$work/dump" "$backup" 3<<<"${BACKUP_PASSPHRASE:?}"
else
  : "${FROM_DATABASE_URL_ADMIN:?Give a backup, or this address}"
  run sh -c 'pg_dump --no-unlogged-table-data --format=custom --schema=public \
    --dbname="$FROM" --file=/work/dump'
fi

ask TO >/dev/null <<'SQL'
DO $$
DECLARE role text;
BEGIN
  FOREACH role IN ARRAY ARRAY['studio_migrator', 'studio_app', 'studio_readonly'] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role) THEN
      EXECUTE format('CREATE ROLE %I', role);
    END IF;
  END LOOP;
END $$;
GRANT studio_migrator TO CURRENT_USER;
GRANT ALL ON SCHEMA public TO studio_migrator;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
run sh -c 'pg_restore --list /work/dump \
    | grep -vE " (SCHEMA - public|COMMENT - SCHEMA public) | DEFAULT ACL .* cloud_admin$" >/work/list
  pg_restore --dbname "$TO" --no-owner --role studio_migrator --exit-on-error \
    --use-list /work/list /work/dump'

# How many rows each table has, and what is in them.
count() {
  ask "$1" <<'SQL'
SELECT format(
  'SELECT %L, count(*), coalesce(md5(string_agg(md5(t::text), '''' ORDER BY md5(t::text))), ''-'') FROM %I t',
  c.relname, c.relname)
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relpersistence = 'p'
ORDER BY c.relname \gexec
SQL
}
count TO >"$work/after"
if [[ -z $backup ]]; then
  count FROM >"$work/before"
  if ! diff "$work/before" "$work/after" >"$work/different"; then
    echo 'These tables are not the same on both sides. Did somebody use the studio meanwhile?' >&2
    grep '^[<>]' "$work/different" | cut -d '|' -f 1 | sort -u >&2
    exit 1
  fi
fi
awk -F '|' '{ rows += $2 } END { print NR " tables with " rows " rows are there" }' "$work/after"
[[ -n $backup ]] || echo 'Every row is the same on both sides.'

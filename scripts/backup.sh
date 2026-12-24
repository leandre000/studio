#!/usr/bin/env bash
# Writes an encrypted copy of the database, then restores that copy into a scratch database
# to prove that it works. Needs DATABASE_URL_ADMIN, BACKUP_PASSPHRASE and Docker.
# Usage: scripts/backup.sh <folder> [--try-migrations]
#   --try-migrations   Also runs the new migrations on that copy: forwards, backwards, and
#                      forwards again. The real database is not touched.
set -euo pipefail
: "${DATABASE_URL_ADMIN:?}" "${BACKUP_PASSPHRASE:?}"
# Pasting a secret into GitHub easily adds a line break.
BACKUP_PASSPHRASE=${BACKUP_PASSPHRASE//[$'\r\n']/}
DATABASE_URL_ADMIN=${DATABASE_URL_ADMIN//[[:space:]]/}
folder=${1:?Give a folder}
try_migrations=${2:-}
mkdir -p "$folder"
work=$(mktemp -d)
scratch="studio-restore-$$"
trap 'rm -rf "$work"; docker rm --force "$scratch" >/dev/null 2>&1 || true' EXIT

# In the same Docker network as a database that has no address outside it.
from_database() {
  docker run --rm ${DOCKER_NETWORK:+--network "$DOCKER_NETWORK"} --env DATABASE_URL_ADMIN "$@"
}

# Copying needs a connection of its own, not one of Neon's shared ones.
export DATABASE_URL_ADMIN=${DATABASE_URL_ADMIN/-pooler./.}
# The tools have to be as new as the server.
version=$(from_database postgres:17-alpine \
  sh -c 'psql "$DATABASE_URL_ADMIN" -Atc "SHOW server_version_num"')
image="postgres:$((version / 10000))-alpine"

if [[ $(from_database "$image" \
  sh -c 'psql "$DATABASE_URL_ADMIN" -Atc "SELECT to_regclass('"'public.schema_migrations'"') IS NULL"') == t ]]; then
  echo 'The database is still empty, so there is nothing to back up.'
  exit 0
fi

# Without what the class screen shows for a moment, which is an unlogged table.
from_database "$image" \
  sh -c 'pg_dump --no-unlogged-table-data --format=custom --schema=public --dbname="$DATABASE_URL_ADMIN"' >"$work/dump"
file="$folder/studio-$(date -u +%Y-%m-%dT%H%MZ).dump.gpg"
gpg --batch --quiet --symmetric --cipher-algo AES256 --pinentry-mode loopback \
  --passphrase-fd 3 --output "$file" "$work/dump" 3<<<"$BACKUP_PASSPHRASE"
rm "$work/dump"

gpg --batch --quiet --decrypt --pinentry-mode loopback --passphrase-fd 3 \
  --output "$work/restored" "$file" 3<<<"$BACKUP_PASSPHRASE"
docker run --detach --name "$scratch" --publish 127.0.0.1::5432 --env POSTGRES_HOST_AUTH_METHOD=trust "$image" >/dev/null
for _ in $(seq 60); do
  docker exec "$scratch" pg_isready --host 127.0.0.1 --username postgres >/dev/null 2>&1 && break
  sleep 1
done
sql() { docker exec --interactive "$scratch" psql --username postgres -v ON_ERROR_STOP=1 -At "$@"; }
# The same steps as in docs/runbooks/restore-from-backup.md.
sql --quiet -c 'CREATE ROLE studio_migrator LOGIN; CREATE ROLE studio_app; CREATE ROLE studio_readonly;
  GRANT ALL ON SCHEMA public TO studio_migrator; CREATE EXTENSION citext; CREATE EXTENSION pgcrypto;'
docker cp --quiet "$work/restored" "$scratch:/tmp/dump"
docker exec "$scratch" sh -c 'pg_restore --list /tmp/dump | grep -vE " (SCHEMA - public|COMMENT - SCHEMA public) | DEFAULT ACL .* cloud_admin$" >/tmp/list &&
  pg_restore --username postgres --dbname postgres --no-owner --role studio_migrator \
    --exit-on-error --use-list /tmp/list /tmp/dump'
steps=$(sql -c 'SELECT count(*) FROM schema_migrations')
expected=$(from_database "$image" \
  sh -c 'psql "$DATABASE_URL_ADMIN" -Atc "SELECT count(*) FROM schema_migrations"')
if [[ $steps != "$expected" || $steps == 0 ]]; then
  echo "The restored copy has $steps migrations, but the database has $expected." >&2
  exit 1
fi
echo "Backed up, and restored to check it: $(sql -c 'SELECT count(*) FROM users') people, $steps migrations."

if [[ $try_migrations == --try-migrations ]]; then
  port=$(docker port "$scratch" 5432/tcp | head -n 1)
  export DATABASE_URL_MIGRATOR="postgres://studio_migrator@$port/postgres"
  node db/scripts/migrate.ts up
  added=$(($(sql -c 'SELECT count(*) FROM schema_migrations') - steps))
  if ((added > 0)); then
    node db/scripts/migrate.ts down "$added"
    node db/scripts/migrate.ts up
  fi
  echo "$added new migrations work on this copy, forwards and backwards."
fi

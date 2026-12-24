#!/usr/bin/env bash
# Runs the whole studio on this computer or server. It needs only Docker.
#
#   scripts/studio.sh start    Start it, or bring it up to date with the files here
#   scripts/studio.sh admin <email> <name>   A link for the first administrator
#   scripts/studio.sh status   What is running
#   scripts/studio.sh logs     What it says
#   scripts/studio.sh backup <folder>   An encrypted copy of the database, tested
#   scripts/studio.sh stop     Stop it. Nothing is lost
#
# The first start makes the passwords and keeps them in docker/studio.env. Keep a copy of that
# file somewhere safe: without it, nobody can read the database or a backup.
set -euo pipefail
cd "$(dirname "$0")/.."
settings=docker/studio.env

random() { head -c 32 /dev/urandom | base64 | tr -d '\n'; }
password() { random | tr -d '+/='; }
if [[ ! -e $settings ]]; then
  (
    umask 077
    cat >"$settings" <<SETTINGS
DATABASE_PASSWORD=$(password)
FILES_PASSWORD=$(password)
BACKUP_PASSPHRASE=$(password)
ENCRYPTION_KEYS=key1:$(random)
SITE_ADDRESS=http://localhost:3000
FILES_ADDRESS=http://localhost:7070
# docs/own-server.md explains these.
#COMPOSE_PROFILES=domain
#DOMAIN=
#TRUSTED_PROXIES=2
#BREVO_API_KEY=
#EMAIL_FROM=
#TEST_DATA_ONLY=true
SETTINGS
  )
  echo "Made the passwords, in $settings. Keep a copy somewhere safe."
fi

RELEASE=$(git rev-parse HEAD 2>/dev/null || true)
export RELEASE
compose() { docker compose --env-file "$settings" --file docker/studio.yml "$@"; }
read_setting() { sed -n "s/^$1=//p" "$settings"; }

case ${1:-} in
start)
  compose up --build --detach --wait
  echo "The studio is running at $(read_setting SITE_ADDRESS)"
  ;;
admin)
  compose exec -T api sh -c \
    'DATABASE_URL=$(cat /shared/database-address) node dist/first-admin.js --email "$1" --name "$2"' \
    -- "${2:?Give an email address}" "${3:?Give a name}"
  ;;
backup)
  BACKUP_PASSPHRASE=$(read_setting BACKUP_PASSPHRASE)
  DATABASE_URL_ADMIN="postgres://postgres:$(read_setting DATABASE_PASSWORD)@postgres:5432/studio"
  export BACKUP_PASSPHRASE DATABASE_URL_ADMIN DOCKER_NETWORK=rcil-studio_default
  scripts/backup.sh "${2:?Give a folder}"
  ;;
status) compose ps ;;
logs) compose logs --tail 200 ;;
stop) compose down ;;
*) sed -n '2,13s/^# \{0,1\}//p' "$0" ;;
esac

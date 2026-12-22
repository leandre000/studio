#!/usr/bin/env bash
# Checks a site that has just been deployed.
# Usage: scripts/smoke.sh <website> <api> <version>
set -euo pipefail
site=$1 api=$2 version=$3
fail() {
  echo "$1" >&2
  exit 1
}

health=
for _ in $(seq 24); do
  health=$(curl -sS --max-time 20 "$api/healthz" || true)
  [[ $health == *"\"version\":\"$version\""* ]] && break
  sleep 5
done
[[ $health == *"\"version\":\"$version\""* ]] || fail "The API does not run $version: $health"
[[ $health == *'"status":"ok"'* && $health == *'"db":"ok"'* ]] || fail "The API is not well: $health"

page=$(mktemp)
status=$(curl -sS -o "$page" -D "$page.headers" -w '%{http_code}' "$site/sign-in")
[[ $status == 200 ]] || fail "The sign-in page answered $status"
grep -q '<form' "$page" || fail 'The sign-in page has no form'
for header in strict-transport-security content-security-policy x-content-type-options referrer-policy; do
  grep -qi "^$header:" "$page.headers" || fail "The sign-in page is sent without $header"
done

status=$(curl -sS -o /dev/null -w '%{http_code}' "$site/api/v1/auth/session")
[[ $status == 401 ]] || fail "A visitor who is not signed in got $status from the API, not 401"
echo "$version is live and answers as it should."

#!/usr/bin/env bash
# Checks a site that has just been deployed.
# Usage: scripts/smoke.sh <website> <api> <version> [<other addresses of the website>...]
set -euo pipefail
site=$1 api=$2 version=$3
shift 3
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

# What stands in front of another address must not keep answers, which can be personal.
for other in "$@"; do
  traces=
  for _ in 1 2; do
    answer=$(curl -sS -D - -o /dev/null "$other/api/v1/auth/session")
    [[ $answer == *' 401'* ]] || fail "$other does not reach the API: $answer"
    traces+=$(grep -i '^x-trace-id:' <<<"$answer")$'\n'
  done
  [[ $(sort -u <<<"$traces" | grep -c .) == 2 ]] || fail "$other keeps answers of the API"
  status=$(curl -sS -o "$page" -D "$page.headers" -w '%{http_code}' "$other/sign-in")
  [[ $status == 200 ]] || fail "$other/sign-in answered $status"
  grep -qi '^content-security-policy:' "$page.headers" || fail "$other drops the security headers"
  # Render keeps its own start page, which has to lead to the first page with the logo.
  curl -sS "$other/" | grep -qE 'url=/welcome|Learn research by doing it' || fail "$other/ does not open the first page"
done
echo "$version is live and answers as it should."

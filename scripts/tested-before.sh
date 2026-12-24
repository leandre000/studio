#!/usr/bin/env bash
# Says whether the browser journeys already passed on exactly these files, in the pull request
# that was just merged. Minutes on GitHub are limited, and the same files give the same answer.
# Usage: scripts/tested-before.sh <owner/repository> <commit>. Needs gh and GH_TOKEN.
set -euo pipefail
repository=$1 commit=$2
tree_of() { gh api "repos/$repository/commits/$1" --jq .commit.tree.sha; }

head=$(gh api "repos/$repository/commits/$commit/pulls" --jq 'map(select(.merged_at)) | .[0].head.sha // ""')
if [[ -n $head && $(tree_of "$head") == "$(tree_of "$commit")" ]]; then
  passed=$(gh api "repos/$repository/commits/$head/check-runs?per_page=100" \
    --jq '[.check_runs[] | select((.name | startswith("Journeys in")) and .conclusion == "success") | .name] | unique | length')
  # Chromium is one, Firefox and Safari the other.
  if [[ $passed == 2 ]]; then
    echo true
    exit 0
  fi
fi
echo false

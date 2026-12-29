#!/usr/bin/env bash
# Waits for a pull request's Vercel preview of the app and prints its URL
# (GI-27, used by .github/workflows/e2e.yml).
#
# Vercel reports each deploy on the commit as a status (pending → success or
# failure) named "Vercel" while one project deploys this repository, and
# "Vercel – <project>" when several do (GI-32); either is accepted. It does not
# create GitHub Deployments in this repository. The preview URL is in the vercel[bot]
# comment on the pull request, whose first line carries base64 JSON with each
# project's `previewUrl`.
#
# Fails at once, with the Vercel link, if the deploy fails; fails after
# TIMEOUT_SECONDS if Vercel never reports. Needs `gh` (GH_TOKEN) and `jq`.
#
# Stdout carries only the URL, because the workflow captures it; every message,
# including the ::error annotations, goes to stderr so the runner shows it.
#
#   REPO=owner/name SHA=<PR head sha> PR=<number> scripts/wait-for-vercel-preview.sh

set -euo pipefail

: "${REPO:?REPO is required (owner/name)}"
: "${SHA:?SHA is required (the pull request head commit)}"
: "${PR:?PR is required (the pull request number)}"
PROJECT="${VERCEL_PROJECT:-green-icqs}"
TIMEOUT_SECONDS="${TIMEOUT_SECONDS:-1200}"
INTERVAL_SECONDS="${INTERVAL_SECONDS:-15}"
CONTEXT="Vercel – ${PROJECT}"

deadline=$((SECONDS + TIMEOUT_SECONDS))

# 1. The deploy status of this commit (the newest status comes first).
while :; do
  latest=$(gh api "repos/${REPO}/commits/${SHA}/statuses?per_page=100" \
    --jq "[.[] | select(.context == \"${CONTEXT}\" or .context == \"Vercel\")][0] // {} | \"\(.state // \"none\") \(.target_url // \"\")\"")
  state=${latest%% *}
  link=${latest#* }
  case "$state" in
    success)
      echo "Vercel deployed ${SHA:0:7}: ${link}" >&2
      break
      ;;
    failure | error)
      echo "::error title=Vercel preview failed::The ${PROJECT} preview for ${SHA:0:7} failed to deploy (${state}). See ${link}" >&2
      exit 1
      ;;
  esac
  if ((SECONDS >= deadline)); then
    echo "::error title=No Vercel preview::\"Vercel\" or \"${CONTEXT}\" did not report success for ${SHA:0:7} within $((TIMEOUT_SECONDS / 60)) minutes (last state: ${state})." >&2
    exit 1
  fi
  echo "Waiting for \"Vercel\" or \"${CONTEXT}\" on ${SHA:0:7} (${state})…" >&2
  sleep "$INTERVAL_SECONDS"
done

# 2. The preview URL from the vercel[bot] comment, which can lag the status.
for _ in $(seq 1 20); do
  payload=$(gh api --paginate "repos/${REPO}/issues/${PR}/comments?per_page=100" \
    --jq '.[] | select(.user.login == "vercel[bot]") | .body' |
    grep -o '^\[vc\]: #[^:]*:[A-Za-z0-9+/=]*' | tail -n 1 | sed 's/^.*://' || true)
  if [ -n "$payload" ]; then
    host=$(printf '%s' "$payload" | base64 -d |
      jq -r --arg p "$PROJECT" '.projects[] | select(.name == $p) | .previewUrl // empty')
    if [ -n "$host" ]; then
      echo "https://${host#https://}"
      exit 0
    fi
  fi
  echo "Waiting for the vercel[bot] comment with the ${PROJECT} preview URL…" >&2
  sleep "$INTERVAL_SECONDS"
done

echo "::error title=No preview URL::Vercel deployed ${SHA:0:7}, but the vercel[bot] comment on #${PR} has no preview URL for ${PROJECT}." >&2
exit 1

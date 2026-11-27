#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

fail() {
  echo "$*" >&2
  exit 1
}

dry_run=false
if [[ "${1:-}" == --dry-run ]]; then
  dry_run=true
  shift
fi
[[ $# -eq 0 ]] || fail 'Usage: bash deploy.sh [--dry-run]'
[[ "$(git branch --show-current)" == main ]] || fail 'Switch to the local main branch first.'
[[ -z "$(git status --porcelain)" ]] || fail 'Commit or set aside local changes before deploying.'

case "$(git remote get-url origin)" in
  https://github.com/*|git@github.com:*|ssh://git@github.com/*) ;;
  *) fail 'Configure origin to point to the GitHub repository first.' ;;
esac

vps_host="${VPS_HOST:-$(git config --get tb.deployHost || true)}"
[[ -n "$vps_host" ]] || fail 'Set VPS_HOST or configure git config tb.deployHost user@vps.'
vps_dir="${VPS_DIR:-/opt/tb}"
[[ "$vps_dir" =~ ^/[a-zA-Z0-9_./-]+$ ]] || fail 'VPS_DIR must be an absolute path without spaces.'
ssh_options=(-T -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=yes)

git fetch origin refs/heads/main
revision=$(git rev-parse FETCH_HEAD)
[[ "$(git rev-parse HEAD)" == "$revision" ]] ||
  fail 'Local main and GitHub main differ. Push or sync main first.'

if "$dry_run"; then
  ssh "${ssh_options[@]}" -- "$vps_host" "bash -s -- '$vps_dir' '$revision'" <<'REMOTE'
set -euo pipefail
cd "$1"
docker info >/dev/null
git remote get-url origin | grep -Eq '^(https://github\.com/|git@github\.com:|ssh://git@github\.com/)'
git fetch origin refs/heads/main
[[ "$(git rev-parse FETCH_HEAD)" == "$2" ]]
[[ "$(git branch --show-current)" == main && -z "$(git status --porcelain --untracked-files=no)" ]]
git merge-base --is-ancestor HEAD "$2" || {
  echo 'The server checkout needs to be synced to GitHub main first.' >&2
  exit 1
}
REMOTE
  echo "Dry run passed for $revision."
  exit 0
fi

git show "$revision:deploy/deploy.sh" |
  ssh "${ssh_options[@]}" -- "$vps_host" "REPO_DIR='$vps_dir' bash -s -- '$revision'"

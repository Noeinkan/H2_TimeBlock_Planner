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
[[ $# -le 1 ]] || fail 'Usage: bash deploy.sh [--dry-run] ["commit message"]'
[[ "$(git branch --show-current)" == main ]] || fail 'Run the deploy from the local main branch.'

origin_url=$(git remote get-url --push origin)
if [[ ! "$origin_url" =~ ^[^@/:]+@([a-zA-Z0-9.-]+):/opt/tb\.git$ ]]; then
  fail 'Expected origin to point to the production SSH repository at /opt/tb.git.'
fi
vps_host="${VPS_HOST:-root@${BASH_REMATCH[1]}}"
vps_dir="${VPS_DIR:-/opt/tb}"
[[ "$vps_dir" =~ ^/[a-zA-Z0-9_./-]+$ ]] || fail 'VPS_DIR must be an absolute path without spaces.'
ssh_options=(-T -o BatchMode=yes -o ConnectTimeout=10)

git fetch origin refs/heads/main
production=$(git rev-parse FETCH_HEAD)
source=$(git rev-parse HEAD)
legacy_production=9e9e6da62c67b3b675d600f970b6eb26a6826b06

if git merge-base --is-ancestor "$production" "$source"; then
  previous_source="$production"
elif [[ "$production" == "$legacy_production" ]] &&
  git merge-base --is-ancestor 593851c "$source"; then
  # The clean history starts from the reviewed production tree with credentials removed.
  previous_source=593851c
else
  # Release commits keep the production history as their first parent and
  # the exact source revision as their second parent.
  read -r _ first_parent previous_source extra <<< "$(git rev-list --parents -1 "$production")"
  if [[ -z "$first_parent" || -z "$previous_source" || -n "$extra" ]] ||
    [[ "$(git rev-parse "$production^{tree}")" != "$(git rev-parse "$previous_source^{tree}")" ]] ||
    ! git merge-base --is-ancestor "$previous_source" "$source"; then
    fail 'Production and local main have diverged. Integrate the production changes before deploying.'
  fi
fi

ssh "${ssh_options[@]}" "$vps_host" "cd '$vps_dir' && test -w .git && docker info >/dev/null"

if [[ -n "$(git status --porcelain)" ]]; then
  if "$dry_run"; then
    echo 'Dry run uses the committed local HEAD. Working tree changes will be committed during deploy.'
  else
    git add -A
    msg="${1:-deploy: $(date -u +%Y-%m-%dT%H:%M:%SZ)}"
    git commit -m "$msg"
    source=$(git rev-parse HEAD)
  fi
fi

if git merge-base --is-ancestor "$production" "$source"; then
  release="$source"
elif [[ "$source" == "$previous_source" && "$production" != "$legacy_production" ]]; then
  release="$production"
else
  release=$(git commit-tree "$source^{tree}" -p "$production" -p "$source" -m "Deploy $source")
fi

git cat-file -e "$source:deploy/deploy.sh"
if "$dry_run"; then
  git push --dry-run origin "$release:refs/heads/main"
  echo "Dry run passed for source $source."
  exit 0
fi

git push origin "$release:refs/heads/main"
remote_command='script=$(mktemp) && trap "rm -f -- $script" EXIT && cat > "$script"'
remote_command+=" && REPO_DIR='$vps_dir' bash \"\$script\" '$release' </dev/null"
git show "$source:deploy/deploy.sh" |
  ssh "${ssh_options[@]}" "$vps_host" "$remote_command"

echo "Dashboard: http://${vps_host##*@}:8090/"

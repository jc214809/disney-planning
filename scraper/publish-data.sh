#!/usr/bin/env bash
# Publish one file to the `data` branch: commit it on top of origin/data, leaving every other file there as it is.
# Never force-pushes. Shared by the scrape-events and scrape-dining workflows (each publishes only its own file).
#
#   scraper/publish-data.sh <file> [commit message]
#
# The file lands at the branch root under its own name. No commit when it is unchanged. When another run pushed first,
# it fetches again and retries (3 tries). Creates the branch when it does not exist yet.
set -euo pipefail

file=${1:?usage: publish-data.sh <file> [commit message]}
name=$(basename "$file")
message=${2:-"Update $name"}
branch=${DATA_BRANCH:-data}
remote=${DATA_REMOTE:-origin}
[ -f "$file" ] || { echo "publish-data: $file not found" >&2; exit 1; }
src=$(cd "$(dirname "$file")" && pwd)/$name

work=$(mktemp -d)
cleanup() {
  git worktree remove --force "$work" 2>/dev/null || true
  rm -rf "$work"
  git branch -D --quiet publish-data-new 2>/dev/null || true
}
trap cleanup EXIT

git_bot() {
  git -C "$work" -c user.name='github-actions[bot]' -c user.email='github-actions[bot]@users.noreply.github.com' "$@"
}

for attempt in 1 2 3; do
  cleanup
  if git fetch --quiet "$remote" "+refs/heads/$branch:refs/remotes/$remote/$branch" 2>/dev/null; then
    git worktree add --quiet --detach "$work" "$remote/$branch"
  else
    echo "publish-data: no $branch branch on $remote yet; creating it"
    git worktree add --quiet --detach "$work" HEAD
    git -C "$work" checkout --quiet --orphan "publish-data-new"
    git -C "$work" rm -rq --cached .
    git -C "$work" clean -fdxq
  fi
  cp "$src" "$work/$name"
  git -C "$work" add -f "$name"
  if git -C "$work" diff --cached --quiet; then
    echo "publish-data: $name unchanged on $branch; nothing to publish"
    exit 0
  fi
  git_bot commit --quiet -m "$message"
  if git -C "$work" push --quiet "$remote" "HEAD:refs/heads/$branch"; then
    echo "publish-data: published $name to $branch"
    exit 0
  fi
  echo "publish-data: push rejected (attempt $attempt); fetching again" >&2
  sleep $((attempt * 5))
done
echo "publish-data: could not publish $name after 3 attempts" >&2
exit 1

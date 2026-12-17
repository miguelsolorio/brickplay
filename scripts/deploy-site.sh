#!/bin/sh
set -eu

# Use the portfolio's existing FTPS credentials. Keep this branch completely
# separate from both the private source history and Hugo's master branch.
remote=git@github.com:miguelsolorio/miguelsolorio.com.git
branch=deploy/brickplay
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
git init -q -b "$branch" "$stage"
git -C "$stage" remote add origin "$remote"
prior=$(git -C "$stage" ls-remote --heads origin "refs/heads/$branch")
if [ -n "$prior" ]; then
  git -C "$stage" fetch --depth=1 origin "$branch"
  git -C "$stage" update-ref HEAD FETCH_HEAD
fi

mkdir -p "$stage/.github/workflows"
cp scripts/deploy-site.yml "$stage/.github/workflows/brickplay.yml"
cp -R dist/site "$stage/site"
git -C "$stage" add .github/workflows/brickplay.yml site
if git -C "$stage" diff --cached --quiet HEAD 2>/dev/null; then
  echo 'The public build is already up to date.'
  exit 0
fi
git -C "$stage" commit -q -m "Publish Brickplay $(git rev-parse --short HEAD)"
git -C "$stage" push origin "HEAD:refs/heads/$branch"

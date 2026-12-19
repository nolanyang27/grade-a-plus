#!/bin/bash
# Makes a fresh git worktree ready to run. Run it once, from inside the worktree.
#
# Git doesn't copy ignored files, so a new worktree has no .env.local, node_modules, built content, or private notes.
# Every worktree shares ONE local database. Never run `supabase db reset` or `supabase stop` from a worktree.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
main="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
if [ "$main" = "$PWD" ]; then
  echo "This is the main checkout. Run this from a worktree." >&2
  exit 1
fi

if [ -d "$main/docs/private" ]; then
  mkdir -p docs/private
  cp -R "$main/docs/private/." docs/private/
fi

port="$(./scripts/claim-port.sh)"

pnpm install --frozen-lockfile --prefer-offline
PORT="$port" ./scripts/local-env.sh
CONTENT_FIXTURES=1 pnpm content:build
echo "Ready. pnpm dev serves http://localhost:$port"

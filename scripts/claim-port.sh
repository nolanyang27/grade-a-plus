#!/bin/bash
# Gives this worktree its own port, records it in .env.local, and prints it. Safe to run in several worktrees at once.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
port="$(sh scripts/port.sh)"
if [ "$port" != 3000 ]; then
  echo "$port"
  exit 0
fi

# One worktree chooses at a time, and the choice is written down before the next one looks.
lock="$(git rev-parse --path-format=absolute --git-common-dir)/claim-port.lock"
tries=0
until mkdir "$lock" 2>/dev/null; do
  tries=$((tries + 1))
  if [ "$tries" -gt 150 ]; then
    echo "Another worktree is still choosing a port. If none is, delete $lock" >&2
    exit 1
  fi
  sleep 0.2
done
trap 'rmdir "$lock"' EXIT

claimed="$(git worktree list --porcelain | sed -n 's/^worktree //p' | while read -r dir; do
  [ "$dir" = "$PWD" ] || sed -n 's/^SITE_URL=http:\/\/localhost://p' "$dir/.env.local" 2>/dev/null || true
done)"
port=3101
while echo "$claimed" | grep -qx "$port" || lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; do port=$((port + 1)); done
(umask 077 && echo "SITE_URL=http://localhost:$port" >.env.local)
echo "$port"

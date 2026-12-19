#!/bin/sh
# Prints this checkout's port: 3000 in the main checkout, its own port in each worktree.
port=$(sed -n 's/^SITE_URL=http:\/\/localhost:\([0-9]*\)$/\1/p' "$(dirname "$0")/../.env.local" 2>/dev/null)
echo "${port:-3000}"

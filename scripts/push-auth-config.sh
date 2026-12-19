#!/bin/bash
# Applies the production sign-in settings in supabase/config.jsonc to the live project.
# Run with --diff to see what would change, then with --yes to apply it.
set -euo pipefail
cd "$(dirname "$0")/.."
# Free projects can't change email templates, so leave them out of the copy we push.
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
cp -R supabase "$work/supabase"
perl -0pi -e 's/,\s*"template": \{.*?\n      \}//s' "$work/supabase/config.jsonc"
if [ "${1:-}" = "--diff" ]; then pnpm exec supabase config diff --workdir "$work"; else pnpm exec supabase config push --workdir "$work" "$@"; fi

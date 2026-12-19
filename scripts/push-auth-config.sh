#!/bin/bash
# Applies the production sign-in settings in supabase/config.jsonc to the live project.
# Run with --diff to see what would change. The Microsoft keys come from the Keychain (scripts/save-microsoft-oauth.sh).
set -euo pipefail
cd "$(dirname "$0")/.."
key() { security find-generic-password -a grade-a-plus -s "grade-a-plus-microsoft-client-$1" -w 2>/dev/null || true; }
MICROSOFT_CLIENT_ID="$(key id)"; MICROSOFT_CLIENT_SECRET="$(key secret)"
export MICROSOFT_CLIENT_ID MICROSOFT_CLIENT_SECRET
# Free projects can't change email templates, so leave them out of the copy we push.
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
cp -R supabase "$work/supabase"
perl -0pi -e 's/,\s*"template": \{.*?\n      \}//s' "$work/supabase/config.jsonc"
if [ -z "$MICROSOFT_CLIENT_ID" ] || [ -z "$MICROSOFT_CLIENT_SECRET" ]; then
  echo "No Microsoft keys in the Keychain yet, so Microsoft sign-in stays off."
  perl -0pi -e 's/("azure": \{\s*"enabled": )true/$1false/' "$work/supabase/config.jsonc"
fi
if [ "${1:-}" = "--diff" ]; then pnpm exec supabase config diff --workdir "$work"; else pnpm exec supabase config push --workdir "$work" "$@"; fi

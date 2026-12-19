#!/bin/bash
# Applies the production sign-in settings in supabase/config.jsonc to the live project.
# Run with --diff to see what would change. The sending account comes from the Keychain (scripts/save-email-sender.sh).
set -euo pipefail
cd "$(dirname "$0")/.."
key() { security find-generic-password -a grade-a-plus -s "grade-a-plus-email-$1" -w 2>/dev/null || true; }
EMAIL_SENDER="$(key sender)"; EMAIL_SENDER_PASSWORD="$(key sender-password)"
export EMAIL_SENDER EMAIL_SENDER_PASSWORD
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
cp -R supabase "$work/supabase"
if [ -z "$EMAIL_SENDER" ] || [ -z "$EMAIL_SENDER_PASSWORD" ]; then
  echo "No sending account in the Keychain, so sign-in stays off. Run ./scripts/save-email-sender.sh first."
  # Without our own sender, Supabase doesn't let a free project change email templates.
  perl -0pi -e 's/,\s*"template": \{.*?\n      \}//s; s/("email": \{\s*"enabled": )true(,\s*"max_frequency": "1m0s"),\s*"smtp": \{.*?\n          \}/$1false$2/s' "$work/supabase/config.jsonc"
fi
if [ "${1:-}" = "--diff" ]; then pnpm exec supabase config diff --workdir "$work"; else pnpm exec supabase config push --workdir "$work" "$@"; fi

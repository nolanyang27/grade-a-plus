#!/bin/bash
# Writes .env.local from the local Supabase stack. Local development keys only; never production.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
eval "$(pnpm exec supabase status -o env 2>/dev/null | grep -E '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY)=')"
if [ -z "${API_URL:-}" ] || [ -z "${SECRET_KEY:-}" ]; then
  echo "The local database isn't running. Start it with: pnpm exec supabase start" >&2
  exit 1
fi
cat > .env.local <<EOF
SUPABASE_URL=$API_URL
SUPABASE_PUBLISHABLE_KEY=$PUBLISHABLE_KEY
SUPABASE_SECRET_KEY=$SECRET_KEY
SITE_URL=http://localhost:${PORT:-3000}
ALLOWED_EMAIL_DOMAIN=bcp.org
SIGN_UP=code
JOIN_CODE=local-join-code
CONTENT_FIXTURES=1
EOF
echo "Wrote .env.local for local development."

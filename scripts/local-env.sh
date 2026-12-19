#!/bin/bash
# Writes .env.local from the local Supabase stack. Local development keys only; never production.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
eval "$(pnpm exec supabase status -o env 2>/dev/null | grep -E '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY)=')"
cat > .env.local <<EOF
SUPABASE_URL=$API_URL
SUPABASE_PUBLISHABLE_KEY=$PUBLISHABLE_KEY
SUPABASE_SECRET_KEY=$SECRET_KEY
SITE_URL=http://localhost:3000
ALLOWED_EMAIL_DOMAIN=bcp.org
EMAIL_CODE_ENABLED=true
CONTENT_FIXTURES=1
EOF
echo "Wrote .env.local for local development."

#!/bin/bash
# Loads a backup into a new, empty Supabase project, then checks that everything arrived.
#   ./scripts/restore-backup.sh --check FILE    counts what's in a backup; connects to nothing
#   ./scripts/restore-backup.sh FILE            restores it (README, "Restore a backup")
set -euo pipefail
cd "$(dirname "$0")/.."
stop() { echo "Stopped: $*" >&2; exit 1; }

check_only=""
if [ "${1:-}" = "--check" ]; then check_only=1; shift; fi
file="${1:-}"
[ -f "$file" ] || stop "give the full path of a backup file."
# Supabase writes this line last, so a file without it was cut off.
[ "$(tail -n 3 "$file" | grep -c '^RESET ALL;$')" = 1 ] || stop "this backup is incomplete. Use another one."

# One "schema.table rows" line for each table in the file.
counts="$(LC_ALL=C awk '
  table == "" && /^COPY "[a-z_]+"\."[a-z_]+" / { table = $2; gsub(/"/, "", table); rows = 0; next }
  table != "" && $0 == "\\." { print table, rows; table = ""; next }
  table != "" { rows++ }' "$file" | sort)"
in_file() { echo "$counts" | awk -v t="$1" '$1 == t { print $2 }'; }
accounts="$(in_file auth.users)"
[ "${accounts:-0}" -gt 0 ] || stop "this backup has no student accounts in it."
[ "$accounts" = "$(in_file public.profiles)" ] || stop "this backup has $accounts accounts but a different number of profiles."
echo "The backup is complete: $accounts accounts, $(in_file public.attempts) answers, $(in_file public.comments) comments."
[ -z "$check_only" ] || exit 0

echo "Paste the new project's Session pooler address (dashboard > Connect). Leave [YOUR-PASSWORD] as it is."
read -r address
# The password is asked for separately, so it never shows on screen or in the list of running programs.
address="$(echo "$address" | sed -E 's#^(postgres(ql)?://[^:/@]+):.*@#\1@#')"
[[ "$address" =~ ^postgres(ql)?://[^:/@]+@([^:/@]+):([0-9]+)/postgres$ ]] || stop "that isn't a database address."
host="${BASH_REMATCH[2]}"; port="${BASH_REMATCH[3]}"; ssl=require
live="$(sed -nE 's/.*"project_id": "([a-z]{20})".*/\1/p' supabase/config.jsonc)"
[ -n "$live" ] || stop "can't find the live project's id in supabase/config.jsonc."
[[ "$address" != *"$live"* ]] || stop "that is the live project. Restore into a new one."
case "$host" in
  *.supabase.com) [ "$port" = 5432 ] || stop "use the Session pooler address. It ends in :5432/postgres." ;;
  # For rehearsals. Ports 5432x and 5532x belong to local Supabase databases people are working in.
  127.0.0.1 | localhost)
    [[ ! "$port" =~ ^5[45]32[0-9]$ ]] || stop "that is a shared local database. Restore into a separate one."
    address="${address/$host/host.docker.internal}"; ssl=disable ;;
  *) stop "that isn't a Supabase session pooler address." ;;
esac
read -rsp "Database password: " PGPASSWORD; echo
export PGPASSWORD PGSSLMODE="$ssl"

# psql comes from the Supabase image Docker already has, so there is nothing to install.
image="$(docker images --format '{{.Repository}}:{{.Tag}}' | grep -m1 'supabase/postgres:17' || true)"
db() {
  docker run --rm -i -e PGPASSWORD -e PGSSLMODE "${image:-public.ecr.aws/supabase/postgres:17.12.0.009}" \
    psql --no-psqlrc --quiet --tuples-only --no-align --field-separator ' ' --variable ON_ERROR_STOP=1 --dbname "$address" "$@"
}
ask() { db "$@" < /dev/null; }

state="$(ask -c "select to_regclass('public.profiles') is not null, (select count(*) from auth.users)")" || stop "couldn't connect."
[ "${state% *}" = t ] || stop "the new project has no tables yet. Do the db push step first."
[ "${state#* }" = 0 ] || stop "that database already has ${state#* } accounts. Restore only into a new, empty project."

echo "Loading..."
db --single-transaction < "$file" > /dev/null || stop "nothing was saved. Fix the error above and run this again."

failed=""
check() { if [ "$2" = "$3" ]; then echo "  ok     $1"; else echo "  WRONG  $1: expected $2, found $3"; failed=1; fi; }
echo "Checking..."
query="$(echo "$counts" | awk '{ split($1, n, "."); printf "%sselect '\''%s'\'' as t, count(*) from \"%s\".\"%s\"", (NR > 1 ? " union all " : ""), $1, n[1], n[2] }')"
arrived="$(ask -c "$query" | sort)"
if [ "$counts" = "$arrived" ]; then echo "  ok     every row arrived, in $(echo "$counts" | wc -l | tr -d ' ') tables"
else echo "  WRONG  row counts (< in the backup, > in the new project):"; diff <(echo "$counts") <(echo "$arrived") | grep '^[<>]' || true; failed=1; fi
check "tables without row-level security" 0 "$(ask -c "select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity")"
check "tables and functions open to signed-out visitors" 0 "$(ask -c "select
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and has_any_column_privilege('anon', oid, 'select, insert, update'))
  + (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute'))")"
check "sign-up triggers (school email only, new profile)" 2 "$(ask -c "select count(*) from pg_trigger where tgrelid = 'auth.users'::regclass and tgname in ('guard_user_email', 'create_profile') and tgenabled = 'O'")"
check "nightly jobs" 2 "$(ask -c "select count(*) from cron.job where active and jobname in ('clean-up', 'delete-inactive-accounts')")"
check "profiles one student can read" 1 "$(ask --single-transaction -c "select set_config('request.jwt.claims', json_build_object('sub', id)::text, true) from public.profiles limit 1" \
  -c "set local role authenticated" -c "select count(*) from public.profiles" | tail -n 1)"
[ -z "$failed" ] || stop "the data loaded, but a check failed. Don't point the site at this project."
echo "Restored. Every check passed."

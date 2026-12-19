#!/bin/bash
# Loads a backup into a new, empty Supabase project, then checks that everything arrived. README, "Restore a backup".
#   ./scripts/restore-backup.sh --live               prints the live project's id, for making a backup
#   ./scripts/restore-backup.sh --check FILE         counts what's in a backup; connects to nothing
#   ./scripts/restore-backup.sh --migrations FILE    makes a folder with only the migrations this backup had
#   ./scripts/restore-backup.sh FILE                 loads it and checks it
#   ./scripts/restore-backup.sh --recheck FILE       runs the checks again; changes nothing
set -euo pipefail

# However this ends, the last line says where things stand.
ending="Stopped early. Nothing was changed."
finish() { ending=""; echo "$*"; }
stop() { ending=""; echo "Stopped: $*" >&2; exit 1; }
interrupted=""
leave() {
  [ -z "$ending" ] || echo "$ending" >&2
  # Ctrl-C can leave a half-started Docker client behind, and it would hold the database password.
  [ -z "$interrupted" ] || { sleep 2; docker ps -aq --filter "label=grade-aplus-restore=$$" | while read -r id; do docker rm -f "$id" > /dev/null 2>&1 || true; done; }
}
trap leave EXIT
trap 'interrupted=1; exit 130' INT TERM

mode=restore
case "${1:-}" in --live | --check | --migrations | --recheck) mode="${1#--}"; shift ;; esac
file="${1:-}"
if [ "$mode" != live ]; then
  [ -f "$file" ] || stop "there's no backup file at '$file'."
  file="$(cd "$(dirname "$file")" && pwd)/$(basename "$file")"
fi
cd "$(dirname "$0")/.."

live="$(sed -nE 's/.*"project_id": "([a-z]{20})".*/\1/p' supabase/config.jsonc)"
[[ "$live" =~ ^[a-z]{20}$ ]] || stop "can't tell which project is live. supabase/config.jsonc should name exactly one."
if [ "$mode" = live ]; then finish "$live"; exit 0; fi

# The config names a new project after a restore, so the file name also says which project the backup came from.
[[ "$(basename "$file")" =~ -([a-z]{20}|local)\.sql$ ]] ||
  stop "can't tell which project this backup came from. Its name should end in the project's id, like 2026-12-19-0900-$live.sql."
source="${BASH_REMATCH[1]}"

# Supabase writes this line last, so a file without it was cut off.
[ "$(tail -n 3 "$file" | grep -c '^RESET ALL;$')" = 1 ] || stop "this backup is incomplete. Use another one."
# One "schema.table rows" line for each table in the file.
counts="$(LC_ALL=C awk '
  table == "" && /^COPY "[a-z_]+"\."[a-z_]+" / { table = $2; gsub(/"/, "", table); rows = 0; next }
  table != "" && $0 == "\\." { if (table !~ /^supabase_migrations\./) print table, rows; table = ""; next }
  table != "" { rows++ }' "$file" | LC_ALL=C sort)"
in_file() { echo "$counts" | awk -v t="$1" '$1 == t { print $2 }'; }
accounts="$(in_file auth.users)"
[ "${accounts:-0}" -gt 0 ] || stop "this backup has no student accounts in it."
[ "$accounts" = "$(in_file public.profiles)" ] || stop "this backup has $accounts accounts but a different number of profiles."
had="$(LC_ALL=C awk -F '\t' '
  !inside && /^COPY "supabase_migrations"\."schema_migrations" \("version"/ { inside = 1; next }
  $0 == "\\." { inside = 0 }
  inside { print $1 }' "$file" | sort)"
[ -n "$had" ] || stop "this backup doesn't say which migrations it had. Make it with the command in the README."
in_repo="$(cd supabase/migrations && ls | sed -nE 's/^([0-9]+)_.*\.sql$/\1/p' | sort)"
[ -z "$(comm -23 <(echo "$had") <(echo "$in_repo"))" ] || stop "this backup is newer than your copy of the code. Run git pull on main first."
newer="$(comm -13 <(echo "$had") <(echo "$in_repo"))"

if [ "$mode" = check ]; then
  finish "The backup is complete: $accounts accounts, $(in_file public.attempts) answers, $(in_file public.comments) comments. It came from $source."
  exit 0
elif [ "$mode" = migrations ]; then
  folder="$(mktemp -d)"
  cp -R supabase "$folder/supabase"
  rm -rf "$folder/supabase/.temp"
  for version in $newer; do rm "$folder/supabase/migrations/${version}_"*.sql; done
  finish "$folder"
  exit 0
fi

echo "Paste the new project's Session pooler address (dashboard > Connect). Leave [YOUR-PASSWORD] as it is."
read -r address
# The password is asked for separately, so it never shows on screen or in the list of running programs.
address="$(echo "$address" | sed -E 's#^(postgres(ql)?://[^:/@]+):.*@#\1@#')"
[[ "$address" =~ ^postgres(ql)?://([a-z.]+)@([a-z0-9.-]+):([0-9]+)/postgres$ ]] || stop "that isn't a Supabase session pooler address."
user="${BASH_REMATCH[2]}"; host="${BASH_REMATCH[3]}"; port="${BASH_REMATCH[4]}"
if [ "$mode" = restore ]; then
  [[ "$address" != *"$live"* ]] || stop "supabase/config.jsonc says that is the live project. Restore into a new one."
  [[ "$source" = local || "$address" != *"$source"* ]] || stop "that is the project this backup came from. Restore into a new one."
fi
if [[ "$host" = 127.0.0.1 || "$host" = localhost ]]; then
  # Rehearsals use this port and no other, so they can't reach a local database someone is working in.
  [ "$port" = 55399 ] || stop "on this computer, restore only into a rehearsal database on port 55399."
  address="${address/$host/host.docker.internal}"; ssl=disable
else
  [[ "$host" = *.pooler.supabase.com && "$user" =~ ^postgres\.[a-z]{20}$ ]] || stop "that isn't a Supabase session pooler address."
  [ "$port" = 5432 ] || stop "use the Session pooler address. It ends in :5432/postgres."
  [ "$source" != local ] || stop "this backup is from a test database. Don't put it in a real project."
  ssl=require
fi
read -rsp "Database password: " PGPASSWORD; echo
export PGPASSWORD PGSSLMODE="$ssl"

# psql comes from the Supabase image Docker already has, so there is nothing to install.
image="$(docker images --format '{{.Repository}}:{{.Tag}}' | grep -m1 'supabase/postgres:17' || true)"
db() {
  docker run --rm -i --label "grade-aplus-restore=$$" -e PGPASSWORD -e PGSSLMODE "${image:-public.ecr.aws/supabase/postgres:17.12.0.009}" \
    psql --no-psqlrc --quiet --tuples-only --no-align --field-separator ' ' --variable ON_ERROR_STOP=1 --dbname "$address" "$@"
}
ask() { db "$@" < /dev/null; }

ready="$(ask -c "select to_regclass('supabase_migrations.schema_migrations') is not null and to_regclass('public.profiles') is not null")" ||
  stop "couldn't connect. Nothing was changed."
[ "$ready" = t ] || stop "the new project has no tables yet. Do step 3 first."
has="$(ask -c "select version from supabase_migrations.schema_migrations order by 1")"

if [ "$mode" = restore ]; then
  present="$(ask -c "select count(*) from auth.users")"
  [ "$present" = 0 ] || stop "that database already has $present accounts. Restore only into a new, empty project."
  [ "$has" = "$had" ] || stop "the new project's migrations don't match this backup's. Do step 3 again, in a new project if this one has extra migrations."

  echo "Loading..."
  ending="Can't tell whether the data loaded. Run this again. If it says the database already has accounts, the data is in, so run --recheck."
  # psql's own errors can quote a student's row, so only the table, row number, and error code are shown.
  # COMMIT is sent only after the whole file. psql's --single-transaction would save half a backup if its input were cut off.
  if ! errors="$(LC_ALL=C awk '
      BEGIN { print "BEGIN;" }
      END { print "COMMIT;" }
      !inside && !skip && /^COPY / { if (/^COPY "supabase_migrations"\./) skip = 1; else inside = 1 }
      !skip { print }
      $0 == "\\." { inside = 0; skip = 0 }' "$file" | db --variable VERBOSITY=verbose 2>&1 > /dev/null)"; then
    echo "Loading failed." >&2
    echo "$errors" | sed -nE 's/^CONTEXT:  COPY ([a-z_]+), line ([0-9]+).*/  Table \1, row \2 of that table in the backup./p' | head -n 1 >&2
    echo "$errors" | sed -nE 's/^(psql:[^ ]* )?(ERROR|FATAL):  ([0-9A-Z]{5}):.*/  Postgres error code \3./p' | head -n 1 >&2
    # These three only ever name a missing table, a missing column, or a missing permission.
    echo "$errors" | sed -nE 's/^(psql:[^ ]* )?ERROR:  (42P01|42703|42501): (.*)/  \3/p' | head -n 1 >&2
    present="$(ask -c "select count(*) from auth.users")" || present=""
    [ "$present" != 0 ] || stop "nothing was saved. Fix the problem and run this again."
    exit 1
  fi
fi

[ "$mode" = recheck ] || ending="The data loaded, but the checks didn't finish. Don't use this project until --recheck says every check passed."
[ "$mode" = restore ] || ending="The checks didn't finish. Nothing was changed. Run --recheck again."
wrong=""; unsure=""
# check NAME EXPECTED PSQL-ARGUMENTS...
check() {
  local name="$1" expected="$2" found; shift 2
  if ! found="$(ask "$@" | tail -n 1)"; then echo "  ?      $name: no answer"; unsure=1
  elif [ "$found" = "$expected" ]; then echo "  ok     $name"
  else echo "  WRONG  $name: expected $expected, found $found"; wrong=1; fi
}
echo "Checking..."
if [ "$has" = "$had" ]; then
  tables="$(echo "$counts" | wc -l | tr -d ' ')"
  query="$(echo "$counts" | awk '{ split($1, n, "."); printf "%sselect '\''%s'\'' as t, count(*) from \"%s\".\"%s\"", (NR > 1 ? " union all " : ""), $1, n[1], n[2] }')"
  if ! arrived="$(ask -c "$query" | LC_ALL=C sort)"; then echo "  ?      rows in $tables tables: no answer"; unsure=1
  elif [ "$counts" = "$arrived" ]; then echo "  ok     every row arrived, in $tables tables"
  else
    echo "  WRONG  row counts (< in the backup, > in the new project):"; wrong=1
    diff <(echo "$counts") <(echo "$arrived") | grep '^[<>]' || true
  fi
else
  # Newer migrations may change rows on purpose, so compare only the accounts.
  check "every account is there" "$accounts" -c "select count(*) from auth.users"
fi
check "no table is missing row-level security" 0 -c "select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity"
check "nothing is open to signed-out visitors" 0 -c "select
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and has_any_column_privilege('anon', oid, 'select, insert, update'))
  + (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute'))"
check "both sign-up triggers (school email only, new profile)" 2 -c "select count(*) from pg_trigger where tgrelid = 'auth.users'::regclass and tgname in ('guard_user_email', 'create_profile') and tgenabled = 'O'"
check "a student can read one profile, their own" 1 --single-transaction \
  -c "select set_config('request.jwt.claims', json_build_object('sub', id)::text, true) from public.profiles limit 1" \
  -c "set local role authenticated" -c "select count(*) from public.profiles"
# Migration 000600 adds the nightly jobs.
if [[ "$has" = *20261219000600* ]]; then
  check "both nightly jobs" 2 -c "select count(*) from cron.job where active and jobname in ('clean-up', 'delete-inactive-accounts')"
else
  echo "  later  nightly jobs: a newer migration adds them"
fi

waiting="$(comm -13 <(echo "$has") <(echo "$in_repo") | wc -l | tr -d ' ')"
[ -z "$wrong" ] || stop "a check failed. Don't point the site at this project."
[ -z "$unsure" ] || stop "some checks got no answer. Don't use this project until --recheck says every check passed."
if [ "$waiting" != 0 ]; then
  finish "Good so far, but not finished. This project still needs $waiting newer migrations. Apply them (end of step 4), then run --recheck."
else
  finish "Every check passed."
fi

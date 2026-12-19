# Grade A+

**This repo is public on purpose.** Vercel's free plan only deploys a private repo when the Vercel account owner wrote the
commit, so a second person's work wouldn't ship. A public repo works for everyone. That means:

- Anyone can read the code and the answers to the practice questions. We accept that. Grading happens on the server and
  XP has daily limits, so reading the answers doesn't break the leaderboard.
- Never commit keys, `.env` files, student data, or teacher materials. `resources/` is git-ignored. Share those files in
  the private "Grade A+ resources" Google Drive folder.
- A scan blocks secrets and `resources/` files before each commit and again in CI. Don't skip it.
- All rights reserved. People can read this, not reuse it. See `LICENSE`.
- Found a security problem? See `SECURITY.md`. Don't open a public issue.

If the repo ever goes private, it needs Vercel Pro with everyone who commits on the team.

## What this is

Grade A+ is a study site for Bellarmine College Preparatory students in honors and AP classes. Students sign in with their
@bcp.org Microsoft account and get a study guide, practice, flashcards, games, and a moderated discussion for each unit.

It isn't affiliated with Bellarmine or the College Board.

## Set up a new computer

The short way: open Claude Code in this folder and run `/setup`.

By hand, you need [Node](https://nodejs.org) 22 or newer, [Docker Desktop](https://www.docker.com/products/docker-desktop/)
running, the [GitHub CLI](https://cli.github.com), and pnpm (`npm install -g pnpm`). Then:

```sh
gh auth login
gh repo clone nolanyang27/grade-a-plus
cd grade-a-plus
# Keeps your personal email out of public commits
git config user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"
pnpm install
pnpm exec supabase start    # the local database; the first run downloads a lot
./scripts/local-env.sh      # writes .env.local with local-only keys
pnpm dev
```

Open http://localhost:3000. Microsoft sign-in isn't set up locally, so go to http://localhost:3000/sign-in, choose "Use an
email code instead," and type any made-up `@bcp.org` address. The code shows up at http://127.0.0.1:55324. No real email is
sent.

You never need production keys to work on the site. Nobody should paste a secret into a chat, an issue, or a pull request.

## Everyday commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Builds the content and runs the site |
| `pnpm test` | Unit tests |
| `pnpm test:rls` | Proves students can't read or change each other's data (needs the local database) |
| `pnpm build`, then `pnpm test:e2e` | Browser tests, run against a production build |
| `pnpm content:check` | Checks every content file. CI and every build run it too |
| `pnpm typecheck` and `pnpm lint` | Type and style checks |
| `pnpm format` | Fixes formatting |
| `pnpm check:bundle` | Run after a build. Checks page size and that no answers or keys reach the browser |
| `pnpm check:secrets` | Scans committed files for secrets |
| `pnpm exec supabase stop` | Stops the local database and keeps its data |

The first time you run browser tests, run `pnpm exec playwright install chromium`.

## How changes ship

1. Branch from `main`: `git checkout main && git pull && git checkout -b feat/short-name`.
2. Commit, push, and open a pull request with `gh pr create`. Put `[migration]` in the title if it changes the database.
3. Wait for CI, then open the preview link Vercel adds. You can't sign in on a preview link, so check signed-in pages on your
   own computer.
4. Squash and merge.

**Before launch, merging to `main` doesn't update the live site.** `vercel.json` turns that off. When the launch checklist
passes, delete its `"git"` setting, and every merge after that goes live.

Change the database only with a new file in `supabase/migrations/`. Merging one doesn't change the live database. Make a
backup (below), then run `pnpm exec supabase db push --remote --dry-run` to see what would happen, and the same command
without `--dry-run` to do it.

Write down choices other people will wonder about in `DECISIONS.md`.

## Work on several branches at once

A git worktree is a second folder on its own branch, so two pieces of work (or two Claude sessions) don't collide.

```sh
git fetch origin
git worktree add -b feat/short-name .claude/worktrees/short-name origin/main
cd .claude/worktrees/short-name
pnpm worktree:setup
pnpm dev
```

`pnpm worktree:setup` runs `scripts/worktree-setup.sh`. It installs packages, builds the content, writes `.env.local`, and
gives the folder its own port, starting at 3101. Start the local database first, and run it from the new folder, not the
main one.

All worktrees share one local database, so:
- Don't run `supabase db reset` or `supabase stop` while someone is using another worktree.
- Only one branch at a time should change `supabase/migrations/`.

When the work is merged, go back to the main folder and run `git worktree remove .claude/worktrees/short-name`.

## Add a unit

1. Put the class materials in `resources/<course-id>/<unit-id>/` on your own computer. Git ignores that folder.
2. In Claude Code, run `/add-unit <unit-id> of <course-id>`, for example `/add-unit u5 of apush`.

Claude makes the branch, writes the unit, runs the three checks, runs `pnpm content:check`, opens the pull request, merges
it when CI passes, and confirms it's live. You don't have to approve anything, but read the pull request. It lists every
claim that was removed. `CONTENT_GUIDE.md` has the full rules, whether Claude or a person is writing.

## Add a course

A course is only files. Don't write code for one course.

1. Pick an id that will never change, such as `apush`. Student progress is saved under it.
2. Create `content/courses/<course-id>/course.yaml`. `CONTENT_GUIDE.md` shows the fields.
3. Add the first unit as above, and list its id under `units` in `course.yaml`. A unit folder that isn't listed is
   skipped without an error.
4. Set the course's `status` to `verified`. Until then, students can't see anything in it.

## When the collaborator joins

Nolan does the first four steps:

1. Invite him to the repo, then he accepts the email from GitHub:
   ```sh
   gh api --method PUT repos/nolanyang27/grade-a-plus/collaborators/HIS_USERNAME -f permission=push
   ```
2. In Supabase, open Organization settings → Team → Invite, and enter his email.
3. Share the "Grade A+ resources" Google Drive folder with him.
4. Add his username to every line of `.github/CODEOWNERS`. Then, in GitHub → Settings → Branches → `main`, turn on "Require
   review from Code Owners." Do it in that order. GitHub doesn't let you approve your own pull request, so if Nolan is the
   only owner, his changes to those files get stuck.

The collaborator clones the repo, opens Claude Code in it, and runs `/setup`. He doesn't need a Vercel account, because
Vercel deploys whatever reaches `main`.

## Make someone an admin

There's no button for this on purpose. They have to sign in once first. Then, in the Supabase dashboard, open the production
project's SQL Editor and run this with their school email:

```sql
update public.profiles set role = 'admin' where id = (select id from auth.users where email = lower('someone@bcp.org'));
```

It should say one row changed. Zero rows means they haven't signed in yet or the email is wrong. To undo it, run the same line
with `'student'`.

## Back up the database

The free Supabase plan doesn't make backups, so do this yourself. Once a week is a good habit, and always do it before a
migration. Docker has to be running.

The first time on a computer, sign in, connect this folder to the live project, and make a private folder for the backups.
`PROJECT_REF` is the 20-letter id in the project's dashboard address.

```sh
pnpm exec supabase login
pnpm exec supabase link --project-ref PROJECT_REF
mkdir -p ~/grade-a-plus-backups && chmod 700 ~/grade-a-plus-backups
```

Then, for each backup:

```sh
backup=~/grade-a-plus-backups/$(date +%F)
# Copies every account and everything students have done into one file
pnpm exec supabase db dump --remote --data-only --use-copy --schema auth,public -f $backup.sql
# Writes down which migrations the live database had. A restore needs this.
pnpm exec supabase migration list --remote > $backup-migrations.txt
# Counts what's in the file
./scripts/restore-backup.sh --check $backup.sql
```

A warning about "circular foreign-key constraints" is normal. The last command should say the backup is complete. Compare
its number of accounts with Authentication → Users in the dashboard. If you leave out `--remote`, you back up your local
test database instead, and the numbers won't match.

The file holds students' emails, answers, and sign-in sessions. Keep it on an encrypted disk, outside this repo, and never
in a shared folder. Delete old copies, because they still include students who have since deleted their accounts.

## Restore a backup

A backup goes into a new, empty project. Leave the old one alone until the new one works. In rehearsal,
steps 3 and 4 took seconds. Nobody has timed the dashboard steps yet, and they'll take most of the time.

**What doesn't come back**

- Anything that happened after the backup was made: new accounts, answers, XP, comments, reports, and mutes.
- Deletions made after the backup. Those accounts and comments return, so step 7 matters.
- Sign-in settings and the site's Supabase keys. Steps 5 and 6 set them again.
- Everyone's sign-in. Students have to sign in again, and their progress is there when they do.
- The history of past nightly clean-ups. The jobs themselves do come back.

**Steps**

1. Start Docker, and run `./scripts/restore-backup.sh --check BACKUP_FILE` on the backup you want, using its full path.
2. Create a new Supabase project in the same region and save its database password. The free plan allows two active
   projects, so you may have to pause the broken one first.
3. Create the empty tables, security rules, and nightly jobs from this repo. First open the backup's `-migrations.txt` file.
   If `supabase/migrations/` has files that aren't in its Remote column, delete those files for now. You put them back in
   step 4. Otherwise old data can miss a fix that a newer migration makes.
   ```sh
   pnpm exec supabase link --project-ref NEW_PROJECT_REF
   pnpm exec supabase db push --remote --dry-run    # only lists what it would do
   pnpm exec supabase db push --remote
   ```
4. Load the data. The script asks for an address and the database password. For the address, click Connect in the new
   project's dashboard and copy the "Session pooler" one.
   ```sh
   ./scripts/restore-backup.sh BACKUP_FILE
   ```
   It refuses the live project, any database that already has accounts, and any address that isn't Supabase's. If loading
   fails, nothing is saved, so you can fix the problem and run it again. At the end it should say "Every check passed."
   If a check says WRONG, stop and don't use that project.

   If you deleted migration files in step 3, put them back and apply them now:
   ```sh
   git restore supabase/migrations
   pnpm exec supabase db push --remote
   ```
5. Set up sign-in. Put the new project's id in `project_id` under `remotes` → `production` in `supabase/config.jsonc`. Then
   run `./scripts/push-auth-config.sh --diff` to see the changes and `./scripts/push-auth-config.sh` to apply them. It needs
   the Mac that has the Microsoft keys in its Keychain. Add the new project's callback address to the same Microsoft app
   (`FOUNDER_TODO.md` shows the format). Don't make a new Microsoft app, because returning students might not match their
   old accounts.
6. In Vercel, change `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY`, then redeploy.
7. Delete the accounts of anyone who deleted theirs after the backup was made. If the old project still opens, run this in
   its SQL Editor and copy the result:
   ```sql
   select string_agg(quote_literal(id), ', ') from auth.users;
   ```
   In the new project's SQL Editor, paste it in place of `OLD_IDS`. This only lists emails:
   ```sql
   select email from auth.users where id not in (OLD_IDS);
   ```
   Then run this for each one, with their email in both places:
   ```sql
   select public.prepare_account_deletion(id) from auth.users where email = 'someone@bcp.org';
   delete from auth.users where email = 'someone@bcp.org';
   ```
   If the old project won't open, there's no record of who left. Ask students to delete their account again if they had.
8. Check the site itself. Sign in, look for your old progress, answer one question, and open a discussion. Make a fresh
   backup of the new project before you delete the old one.

**What has been tested**

On December 19, 2026, these steps were rehearsed on one Mac with Docker, never on the live project. A local test database
and a copy with made-up students were backed up, then restored into a separate, empty Supabase Postgres 17 database.

- All 48 tables matched row for row, including `auth.users`. So did the security rules, functions and who can call them,
  triggers, nightly jobs, and id counters.
- A signed-in student could read only their own rows, and a signed-out visitor could read nothing.
- A backup made three migrations ago restored and then took the newer migrations.
- The script refused the live project, the shared local database, and a database with accounts in it. A damaged file saved
  nothing.
- With about 100 accounts and a 13 MB file, the backup took 4 seconds, step 3 took 5, and step 4 took 4. Expect
  longer over the internet.

Not tested: `login`, `link`, and `--remote` with a real Supabase project, the session pooler, and steps 2, 5, 6, and 8. The
empty database got its sign-in tables copied from the local one, where a real project comes with its own.

Don't practice with `supabase db reset`. It erases the local database that every worktree shares.

## Roll back a bad deploy

In Vercel, open the project and click **Instant Rollback** on the production deployment. Or:

```sh
vercel rollback DEPLOYMENT_URL
```

The free plan only goes back one deployment. A rollback changes the site and leaves the database alone, so it won't undo a
migration. To undo one, write a new migration.

After a rollback, new merges to `main` **stop going live**. Revert the bad pull request, let CI pass, and merge. Then promote
that new deployment, which turns automatic deploys back on:

```sh
vercel promote NEW_DEPLOYMENT_URL
```

## Where things are

| Folder | What's in it |
| --- | --- |
| `app/`, `components/` | Pages and interface |
| `lib/` | Content engine, learning rules, sign-in, database clients |
| `content/courses/` | Real courses |
| `content/_fixtures/` | The made-up sample course, for development and tests only |
| `supabase/migrations/` | The database, as SQL |
| `scripts/`, `tests/` | Checks and tests |
| `CLAUDE.md` | Rules every Claude Code session follows |
| `FOUNDER_TODO.md` | Things only a founder can do |

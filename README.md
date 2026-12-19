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
| `pnpm build`, then `pnpm test:spam` | Floods the site with requests and proves every limit holds (needs the local database) |
| `pnpm content:check` | Checks every content file. CI and every build run it too |
| `pnpm typecheck` and `pnpm lint` | Type and style checks |
| `pnpm format` | Fixes formatting |
| `pnpm check:bundle` | Run after a build. Checks that no answers or keys reach the browser |
| `pnpm check:js` | Run after a build. Lists each page's JavaScript and fails if one is over its limit |
| `pnpm check:lighthouse` | Run after a build. Scores every page as a signed-in student (needs the local database) |
| `pnpm measure:answers` | Run after a build. Times answering questions and lists the database calls behind each one |
| `pnpm measure:taps` | Run after a build. Times how fast the screen reacts to taps on a slow phone |
| `pnpm check:secrets` | Scans committed files for secrets |
| `pnpm exec supabase stop` | Stops the local database and keeps its data |

The first time you run browser tests, run `pnpm exec playwright install chromium`.

`pnpm test:spam` takes about five minutes. It starts the last build by itself, signs in made-up students, and sends
requests many at once and one after another: rate limits, XP caps, study time, comments, reports, groups, and broken
requests. It prints a table of what it sent and what got through, then deletes everything it made. It only runs when the
site and the database are both on your computer. If you add a limit to `lib/rate-limit.ts` or change one, the test fails
until you add it to `scripts/test-spam.ts` too.

When you add a page, add a line for it in `tests/support/pages.ts`. The accessibility tests, the slow-connection test, and
Lighthouse all visit every page in that list. Speed numbers from a busy computer don't mean much, so close other things
first. Each script prints how busy the computer was.

## How changes ship

1. Branch from `main`: `git checkout main && git pull && git checkout -b feat/short-name`.
2. Commit, push, and open a pull request with `gh pr create`. Put `[migration]` in the title if it changes the database.
3. Wait for CI, then open the preview link Vercel adds. You can't sign in on a preview link, so check signed-in pages on your
   own computer.
4. Squash and merge.

**Merging to `main` updates the live site** a few minutes later. If something breaks, open the project in Vercel, go to
Deployments, and use Instant Rollback on the last good one.

Change the database only with a new file in `supabase/migrations/`. Merging one doesn't change the live database. Make a
backup (below), which also sets `$live` to the live project's id. Then run
`pnpm exec supabase db push --remote=$live --dry-run` to see what would happen, and the same command without `--dry-run` to
do it.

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

## Update the AP exam dates

All of them are in `content/courses/exam-dates.yaml`, with links to the College Board pages they came from. Each fall, copy in
the new dates, check every one against those pages, and change `checked` to that day. Leave out any exam you can't confirm. Run
`pnpm content:check`, then open a pull request. A date stops showing the day after it passes, so nothing breaks if you're late.

A course shows its exam date when its `course.yaml` names the exam, like `exam: Biology`.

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
migration. Docker has to be running, and your copy of `main` has to be up to date.

The first time on a computer:

```sh
pnpm exec supabase login
mkdir -p ~/grade-a-plus-backups && chmod 700 ~/grade-a-plus-backups
```

Then, for each backup:

```sh
# The live project's id, from supabase/config.jsonc
live=$(./scripts/restore-backup.sh --live) && echo $live
# The file is named for the time and the project it came from. Don't rename it.
backup=~/grade-a-plus-backups/$(date +%F-%H%M)-$live.sql
# Copies every account, everything students have done, and the list of migrations into that file
pnpm exec supabase db dump --remote=$live --data-only --use-copy --schema auth,public,supabase_migrations -f $backup
# Counts what's in the file
./scripts/restore-backup.sh --check $backup
```

A warning about "circular foreign-key constraints" is normal. The last command should say the backup is complete. Compare
its number of accounts with Authentication → Users in the dashboard.

**A backup is as private as the database.** It holds every student's email, answers, and comments, and live sign-in sessions
that someone could use to act as that student.

- Keep it only in `~/grade-a-plus-backups`, on a computer with FileVault turned on. Never put it in this repo, Google Drive,
  iCloud, email, or a chat.
- Delete a backup once it's a month old, then empty the Trash. Older copies still hold students who have deleted their
  accounts. Always keep the newest one that passed the check.
- If a backup ever gets out, treat it as a leak of student data. Sign everyone out by running `delete from auth.sessions;`
  in the Supabase SQL Editor (it can take an hour to reach everyone), then tell the other founder and an adult at school.

## Restore a backup

A backup goes into a new, empty project. Leave the old one alone until the new one works. In rehearsal, steps 3 and 4 took
seconds. Nobody has timed the dashboard steps yet, and they'll take most of the time.

**What doesn't come back**

- Anything that happened after the backup was made: new accounts, answers, XP, comments, reports, and mutes.
- Deletions made after the backup. Those accounts and comments return, so step 8 matters.
- Sign-in settings and the site's Supabase keys. Steps 5 and 6 set them again.
- Everyone's sign-in. Students have to sign in again, and their progress is there when they do.
- The history of past nightly clean-ups. The jobs themselves do come back.

**Steps**

1. Start Docker, run `git pull` on `main`, and check the backup you want:
   ```sh
   backup=~/grade-a-plus-backups/NAME_OF_THE_BACKUP.sql
   ./scripts/restore-backup.sh --check $backup
   ```
2. Create a new Supabase project in the same region and save its database password. The free plan allows two active
   projects, so you may have to pause the broken one first.
3. Create the empty tables, security rules, and nightly jobs. `NEW_PROJECT_REF` is the 20-letter id in the new project's
   dashboard address.
   ```sh
   new=NEW_PROJECT_REF
   # Makes a temporary folder with only the migrations this backup had. Nothing in the repo changes.
   folder=$(./scripts/restore-backup.sh --migrations $backup) && echo $folder
   pnpm exec supabase db push --remote=$new --workdir $folder --dry-run    # only lists what it would do
   pnpm exec supabase db push --remote=$new --workdir $folder
   ```
4. Load the data. The script asks for an address and the database password. For the address, click Connect in the new
   project's dashboard and copy the "Session pooler" one.
   ```sh
   ./scripts/restore-backup.sh $backup
   ```
   Go by its last line:
   - **Every check passed.** Go to step 5.
   - **Good so far, but not finished.** The backup is older than some migrations. Apply them and check again:
     ```sh
     pnpm exec supabase db push --remote=$new
     ./scripts/restore-backup.sh --recheck $backup
     ```
     Go on only when it says every check passed.
   - **Anything else.** Don't use this project yet. The message says what happened and what to do. If loading failed, it
     names the table and leaves out the student's data.

   The script refuses the live project, the project the backup came from, and any database that already has accounts.
5. Set up sign-in. Until now, nothing has changed which project is live. These steps do:
   1. In `supabase/config.jsonc`, put the new project's id in `project_id` under `remotes` → `production`. From here on, new
      backups copy the new project.
   2. Connect this folder to the new project, because the next script changes whichever project is connected:
      ```sh
      pnpm exec supabase link --project-ref $new
      cat supabase/.temp/project-ref    # shows which project is connected. It should be the new one.
      ```
   3. Run `./scripts/push-auth-config.sh --diff` to see the changes, then `./scripts/push-auth-config.sh` to make them. Use
      the Mac that has the Microsoft keys. **If either one prints "No Microsoft keys in the Keychain yet," Microsoft sign-in
      is off and students can't sign in.** Run `./scripts/save-microsoft-oauth.sh`, then run both again.
   4. Add the new project's callback address to the same Microsoft app (`FOUNDER_TODO.md` shows the format). Don't make a new
      Microsoft app, because returning students might not match their old accounts.
   5. In the new project's dashboard, open Authentication and check that the Azure (Microsoft) provider is on.

   If you give up on the new project, undo both: run `git restore supabase/config.jsonc`, then `supabase link` with the old
   id, and check with the same `cat` command. Other computers and worktrees each have their own connection, so run `link`
   there too before using `push-auth-config.sh`.
6. In Vercel, change `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY`, then redeploy.
7. Check the site itself. Sign out, then sign in with your school Microsoft account. If that fails, go back to step 5. Then
   look for your old progress, answer one question, and open a discussion. Merge the `config.jsonc` change, and make a fresh
   backup before you delete the old project.
8. Delete the accounts of anyone who deleted theirs after the backup was made. If the old project still opens, run this in
   its SQL Editor and copy the result:
   ```sql
   select string_agg(quote_literal(id), ', ') from auth.users;
   ```
   In the new project's SQL Editor, paste it in place of `OLD_IDS`. This only lists emails, and it also lists anyone who
   signed up since the site came back, so leave those accounts alone:
   ```sql
   select email, created_at from auth.users where id not in (OLD_IDS);
   ```
   Then run this for each one, with their email in both places:
   ```sql
   select public.prepare_account_deletion(id) from auth.users where email = 'someone@bcp.org';
   delete from auth.users where email = 'someone@bcp.org';
   ```
   If the old project won't open, there's no record of who left. Ask students to delete their account again if they had.

**What has been tested**

On December 19, 2026, steps 1, 3, and 4 and the SQL in step 8 were rehearsed on one Mac with Docker, never on the live
project. A local test database and made-up students were backed up, then restored into a separate, empty Supabase Postgres 17
database.

- Every row matched in all 48 tables, including `auth.users`. So did the security rules, functions and who can call them,
  triggers, nightly jobs, and id counters.
- A signed-in student could read only their own rows, and a signed-out visitor could read nothing.
- Backups from three and four migrations ago restored, took the newer migrations, and passed the second check.
- The script refused the live project before and after step 5, other people's local databases, and databases with accounts in
  them. A damaged file, a dropped connection, and stopping it halfway saved nothing, and no student data
  showed on screen.
- With a 13 MB file, the backup took about 4 seconds, step 3 took under 5, and step 4 took 14. Expect longer over the
  internet.

Not tested: `login`, `link`, and `--remote` with a real Supabase project, the session pooler, and steps 2, 5, 6, and 7. The
empty database got its sign-in tables copied from the local one, where a real project comes with its own.

Don't practice with `supabase db reset`. It erases the local database that every worktree shares. The script can restore into
a separate Postgres on port 55399, which is how it was rehearsed.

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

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

Grade A+ is a study site for Bellarmine College Preparatory students in honors and AP classes. Students create an
account with their @bcp.org email and a password, and get a study guide, practice, flashcards, games, and a moderated
discussion for each unit.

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

Open http://localhost:3000/sign-in, choose "Create an account," and use any made-up `@bcp.org` address. To try a join code, set
`SIGN_UP=code` in `.env.local` and restart. The code there is `local-join-code`.

You never need production keys to work on the site. Nobody should paste a secret into a chat, an issue, or a pull request.

## Everyday commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Builds the content and runs the site |
| `pnpm test` | Unit tests |
| `pnpm test:rls` | Proves students can't read or change each other's data (needs the local database) |
| `pnpm build`, then `pnpm test:e2e` | Browser tests, run against a production build |
| `pnpm build`, then `pnpm test:spam` | Floods the site with requests and proves every limit holds (needs the local database) |
| `pnpm test:empty` | Builds the site with no courses, in a separate folder, and checks every page a new student reaches |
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

## Who can create an account

Two settings in Vercel (Settings → Environment Variables) decide. Redeploy after you change one.

| `SIGN_UP` | Who can create an account |
| --- | --- |
| `code` | Anyone who types an `@bcp.org` address and the join code in `JOIN_CODE` |
| `open` | Anyone who types an `@bcp.org` address |
| Anything else, or no setting | Nobody. The page says "Sign-up isn't open yet" |

Students who already have an account can always sign in.

To open sign-up for the first time, go in this order: run the database migration, merge, apply the sign-in settings with
`./scripts/push-auth-config.sh --yes`, then set `SIGN_UP=open` and redeploy.

The live site is meant to use `open`. To switch to a join code later, set `JOIN_CODE`, change `SIGN_UP` to `code`, redeploy, and
give the code out at school. To stop new accounts in a hurry, delete `SIGN_UP` and redeploy.

`JOIN_CODE` needs at least 8 characters, or sign-up stays closed. Pick something nobody would guess, like three random words
with dashes. Capital letters don't matter. Change it if it gets out. That doesn't affect anyone who already has an account.

**The site sends no email, so it can't check that someone owns the address they type.** While sign-up is open, anyone on the
internet can make an account, as many as they like up to 300 an hour from one network, and can use another student's address.
Never treat the email on an account as proof of who someone is, or that they go to Bellarmine.

## Forgotten passwords and taken emails

Both work the same way. Check in person who the student is and that the school email is theirs. Then, in Admin → Students:

1. Search for the whole email. You can't see students' emails, and part of one finds nothing.
2. Click "Set a temporary password." The old password stops working, and everyone using the account is signed out.
3. Give them the password you see. It's shown once. They have to pick their own when they sign in.

If someone else had signed up with their email, the account now belongs to the real student. They can change the nickname in
Settings, or delete the account there and create a new one. If the account is muted and the real student did nothing wrong,
unmute it first, because a mute comes back when the same email signs up again.

### Suspend an account

A mute (Admin → Students) stops someone from posting. To keep them out completely, set a temporary password and don't give it to
anyone. They're signed out everywhere, can't get back in, and can't sign up again with that email. Their comments stay until
you delete them. While sign-up is open, they can still make a new account with a different address.

### If an admin forgets their password

Admins can't do this to each other. Run this in the Supabase SQL Editor, then have them
change the password in Settings:

```sql
update auth.users set encrypted_password = extensions.crypt('TEMPORARY PASSWORD', extensions.gen_salt('bf', 10))
where email = lower('someone@bcp.org');
```

## Make someone an admin

There's no button for this on purpose. They need an account first. **Check that the account is really theirs**, because someone
else could have signed up with their email: ask them to open Settings and read you their nickname. Then, in the Supabase
dashboard, open the production project's SQL Editor and run this with their school email and that nickname:

```sql
update public.profiles set role = 'admin'
where nickname = 'Their Nickname' and id = (select id from auth.users where email = lower('someone@bcp.org'));
```

It should say one row changed. Zero rows means there's no account with that email and nickname. To undo it, run the same thing
with `'student'`.

## Back up the database

The free Supabase plan doesn't make backups, so do this yourself. Once a week is a good habit, and always do it before a
migration. Docker has to be running.

```sh
pnpm exec supabase login
pnpm exec supabase link --project-ref PROJECT_REF
mkdir -p ~/grade-a-plus-backups && chmod 700 ~/grade-a-plus-backups
pnpm exec supabase db dump --remote --data-only --use-copy -f ~/grade-a-plus-backups/$(date +%F).sql
```

`PROJECT_REF` is the 20-letter id in the project's dashboard address. Leaving out `--remote` backs up your local test
database instead. Check that the file has real data in it: `grep -c '@bcp.org' ~/grade-a-plus-backups/$(date +%F).sql`
should print more than 0.

The file holds students' emails, answers, and sign-in sessions. Keep it on an encrypted disk, outside this repo, and never
in a shared folder. Delete old copies, because they still include students who have since deleted their accounts.

The backup has data only. The tables and rules are already in `supabase/migrations/`.

## Restore a backup

Nobody has rehearsed this yet. Practice before you need it: run `pnpm exec supabase db reset`, which erases your local
database, then do step 4 with `postgresql://postgres:postgres@127.0.0.1:55322/postgres` as the address.

A backup goes into a new, empty project. Leave the old one alone until the new one works.

1. Install `psql` with `brew install libpq`.
2. Create a new Supabase project in the same region. The free plan allows two active projects, so you may have to pause the
   broken one first.
3. Link to it and create the tables:
   ```sh
   pnpm exec supabase link --project-ref NEW_PROJECT_REF
   pnpm exec supabase db push --remote --dry-run    # shows what it would do
   pnpm exec supabase db push --remote
   ```
4. Load the data. In the dashboard, click Connect and copy the "Session pooler" address. Take the password out of it, and
   `psql` will ask for it instead of saving it in your shell history.
   ```sh
   "$(brew --prefix libpq)/bin/psql" --single-transaction --variable ON_ERROR_STOP=1 \
     --file ~/grade-a-plus-backups/2026-12-19.sql --dbname "SESSION_POOLER_ADDRESS"
   ```
   If anything fails, nothing is saved, so you can fix it and run it again.
5. A backup doesn't include the sign-in settings. Put the new project's id in `project_id` under `remotes` → `production` in
   `supabase/config.jsonc`, then run `./scripts/push-auth-config.sh --diff` to see the changes and
   `./scripts/push-auth-config.sh --yes` to apply them.
6. In Vercel, change `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY`, then redeploy. Students will have
   to sign in again.
7. Delete the accounts of anyone who deleted theirs after the backup was made.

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

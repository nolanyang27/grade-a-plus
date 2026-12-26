# Bellcurve

**This repo is public on purpose.** Vercel's free plan only deploys a private repo when the Vercel account owner wrote the
commit, so a second person's work wouldn't ship. A public repo works for everyone. That means:

- Anyone can read the code and the answers to the practice questions. We accept that. Grading happens on the server and
  XP has daily limits, so reading the answers doesn't break the leaderboard.
- Never commit keys, `.env` files, student data, or teacher materials. `resources/` is git-ignored. Share those files in
  the private "Bellcurve resources" Google Drive folder.
- A scan blocks secrets and `resources/` files before each commit and again in CI. Don't skip it.
- All rights reserved. People can read this, not reuse it. See `LICENSE`.
- Found a security problem? See `SECURITY.md`. Don't open a public issue.

If the repo ever goes private, it needs Vercel Pro with everyone who commits on the team.

Admin, backup, and recovery steps aren't in this repo. The founders keep them privately.

## What this is

Bellcurve is a study site for Bellarmine College Preparatory students in honors and AP classes. Students create an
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
backup first, then run `pnpm exec supabase db push --remote --dry-run` to see what would happen, and the same command
without `--dry-run` to do it.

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

Claude makes the branch, writes the unit, runs the two checks, runs `pnpm content:check`, opens the pull request, merges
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

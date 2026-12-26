@AGENTS.md

# Bellcurve

A study site for Bellarmine College Preparatory students in honors and AP classes: study guides, practice,
flashcards, games, and a moderated discussion for each unit. Students create an account with their @bcp.org
email and a password. The only email a student ever gets is a sign-up code, and only when `EMAIL_CODE=on`
(`lib/email-code.ts`). Accounts made without it were never checked, so never say or assume that someone here is a
confirmed student. Nearly all students are minors, so privacy and safety come first. This repo is **public**.

## Never
- Commit secrets, `.env` files, student data, or anything from `resources/`.
- Bypass `content:check`, row-level security, the secret scan, or rate limits to make something work.
- Add course-specific code. A course is only files under `content/courses/<id>/`.
- Edit a course folder other than the one you were asked to change.
- Edit the database by hand. Use a new migration in `supabase/migrations/`.
- Send the browser an answer, explanation, email, user id, or Supabase key. Never log or return a password or the join code. Files that hold answers or keys
  import `server-only`.

## How it fits together
- `proxy.ts` refreshes the session, sends signed-out visitors to sign-in, and sets the CSP nonce.
- `lib/auth.ts` has `requireUser()` and `requireAdmin()`. Every page and every Server Action calls one of them.
  The proxy alone is not enough.
- `app/actions/sign-in.ts` is the only place accounts are made. `SIGN_UP`, `JOIN_CODE`, and `EMAIL_CODE` decide who can make one.
- Reads use the student's own session (RLS applies). Grading, XP, time, and community writes go through
  `lib/supabase/admin.ts` and database functions only the secret key can call.
- `lib/learning/` holds pure, tested rules: mastery, XP, scheduling, the Today plan.
- `scripts/content-build.ts` turns `content/` into `generated/`, which the server loads.

## Design
- Black, white, and one green that means progress, success, or the main action. Red only for wrong answers and
  destructive buttons. Use the tokens in `app/globals.css`; add no other colors.
- Geist for the interface, Source Serif 4 for Learn pages, Geist Mono for numbers that change.
- 1px borders, 8px cards, 6px buttons, no shadows except on floating layers. Sentence case.
- No gradients, glass, emoji, sparkle icons, icon tiles, colored dots, or all-caps labels.
- Copy is short, plain, and written to a student. No marketing words, no builder notes.

## Content
Read `CONTENT_GUIDE.md` first. Every claim has a source and passes two recorded checks. If the passes disagree
or a source can't confirm something, remove it.

## Community
Plain text only. No links, emails, phone numbers, or handles. Nicknames only. Three reports hide a comment.
Every admin action is logged.

## Commands
`pnpm dev` · `pnpm test` · `pnpm test:rls` · `pnpm test:e2e` · `pnpm content:check` · `pnpm check:bundle` ·
`pnpm check:secrets`

## Workflow
Branch from `main` → small commits → pull request → CI passes → check the preview → squash merge.
Put `[migration]` in the title of any pull request that changes the database. Log choices in the private decision log, never in the repo.
Run the tests before saying something works.

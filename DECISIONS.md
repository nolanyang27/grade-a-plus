# Decisions

One line each: date, decision, why.

- 2026-12-19: Public GitHub repo on Vercel's free plan. Private repos there only deploy the account owner's commits.
- 2026-12-19: The browser never talks to Supabase. Every read and write goes through our server, so session cookies can be `HttpOnly` and no Supabase key reaches students. Env vars therefore have no `NEXT_PUBLIC_` prefix (the spec assumed they would).
- 2026-12-19: Strict nonce-based CSP over static pages. The spec asks for both, but Next.js documents that nonces require per-request rendering and don't work with partial prerendering. Pages render on the server in `sfo1` from content already in memory, with one database call each.
- 2026-12-19: `cacheComponents` (on by default in new Next.js 16.5 apps) is off for the same reason.
- 2026-12-19: The request interceptor is `proxy.ts`. Next.js 16 renamed Middleware to Proxy.
- 2026-12-19: Supabase keys use the current names (publishable and secret), not `anon` and `service_role`.
- 2026-12-19: No staging database. The free plan allows two projects and one was taken, so tests run on local Supabase (Docker). Nothing is ever seeded in production.
- 2026-12-19: MDX is parsed at build time into plain data and drawn by our own small renderer. No content is ever executed as code.
- 2026-12-19: Math is rendered to MathML at build time. Browsers draw it natively, so there is no KaTeX CSS, font, or script to load, and it needs no inline styles.
- 2026-12-19: Native `<dialog>` and small hand-built components instead of Radix. Less JavaScript on every page.
- 2026-12-19: Google One Tap skipped. It needs a Google script on the page, which would loosen the CSP and add a third party to the landing page.
- 2026-12-19: Commits use a GitHub no-reply address so no personal email is published.
- 2026-12-19: The founders' build spec stays out of the public repo (`docs/private/`, git-ignored).
- 2026-12-19: Students can't update their nickname through the database API, only through our server, so the word filter always runs.
- 2026-12-19: Database functions that write take the user id from our server and only the secret key can call them, instead of checking `auth.uid()`. Student-callable functions (four, all read-only) do use `auth.uid()`.
- 2026-12-19: `get_unit_studiers` leaves out the topic total. The server adds it from content, where it's always right.
- 2026-12-19: Units with a timeline also declare `years: [first, last]`, so the date check has a range to check against.
- 2026-12-19: Math inside YAML text uses `\\( ... \\)`, so dollar amounts in econ questions stay dollar amounts.
- 2026-12-19: Terms and cards have no status of their own. They go live with their topic, which holds the three recorded checks.
- 2026-12-19: Geist loads through `next/font/google` like the other two fonts, so all three are subset and self-hosted the same way.
- 2026-12-19: A 100% topic quiz from Not started reaches Familiar. The mastery table read literally gives Attempted, which is worse than scoring 70%.
- 2026-12-19: `+` addresses (`name+1@bcp.org`) can't sign up. They reach one inbox, so each would be another account with its own limits.
- 2026-12-19: A mute survives deleting the account. We keep a hash of the email and the end date until the mute ends, and nothing else.
- 2026-12-19: Group totals leave out students who hid themselves. In a two-person group the total would reveal the other person's XP.
- 2026-12-19: Parallel work happens in git worktrees. `pnpm worktree:setup` gives each one its own port, env file, and dependencies. They share one local database, so only one branch at a time may change migrations.
- 2026-12-19: Sign-in uses Microsoft, not Google as the spec says. Nolan said bcp.org accounts are Outlook, and public records confirm it (a Microsoft 365 tenant and Outlook mail records). The tenant is locked to the school's: `b0e91a46-079b-4108-bd1a-e246d5d2f971`.
- 2026-12-19: Default nicknames handle "Last, First" directory names, so a student's last name is never shown in full.
- 2026-12-19: `--control` (a mid gray) is an extra token. `--border` is too faint to be the only edge of a field or button (WCAG 1.4.11 needs 3:1).
- 2026-12-19: Only the live address may receive a sign-in. Preview links can't sign in, because a wildcard could match someone else's Vercel site.
- 2026-12-19: Merging to `main` updates the live site. The setting that held deploys back until launch is gone from `vercel.json`.
- 2026-12-19: `/privacy` says there's no contact address yet, instead of the spec's `privacy@[domain]`, because an address that doesn't
  work would mislead parents.
- 2026-12-19: All unit tabs share one loading layout.
- 2026-12-19: Vercel's free plan allows one rate-limit rule, so it covers sign-in (`/auth/`, 20 requests a minute per IP, which is 10 sign-ins). Every other limit is enforced per student in the database.
- 2026-12-19: The database cleans up after itself every night (`pg_cron`): sign-in log entries older than 7 days, ended mutes, old rate-limit counts, and accounts unused for 2 years. Those two functions can't be called with any key. Signing in, an active session, or studying all count as use.
- 2026-12-19: `content:check` fails on a unit or topic file that isn't listed in `course.yaml` or `unit.yaml`, and on `\( \)` math. Both used to be skipped without a word.
- 2026-12-19: Due flashcards come only from courses a student has added, so dropping a course stops its cards. Mistakes come from every course, because the spec says "across all courses" and results promise that a miss is in Review.
- 2026-12-19: Today offers up to 5 mistakes. The spec gives two numbers: up to 8 in the Today plan, and "Fix 5" on Review. Today links to Review, so it promises what Review deals.
- 2026-12-19: `proxy.ts` no longer redirects a signed-out Server Action to sign-in, because the browser showed the redirect as "check your connection". The action answers "You're signed out" instead. It's safe because every action checks the student itself, pages still call `requireUser()`, and API routes still get a 401. The ended cookies stay until the next page load clears them, because clearing them in the answer makes Next redraw the page and lose what was typed. `account-signed-out.spec.ts` calls every action in the build while signed out.
- 2026-12-19: AP exam dates live in `content/courses/exam-dates.yaml`, and a course opts in by naming its exam in `course.yaml`. `content:check` fails on a name that isn't in the file and on a course that isn't AP.
- 2026-12-19: The Today plan treats an AP exam like any other test: the last 14 days, the weakest topic in the current unit. If the student also set a date, the plan counts down to whichever comes first, so each course has one countdown.
- 2026-12-19: The course page also shows the late-testing date. Home and the Today plan use only the regular date, because few students test late. One who does can set their own date, and the plan counts down to it once the regular date passes.
- 2026-12-19: Exam times aren't shown. College Board lists sessions, and the school tells students the time and room.
- 2026-12-19: Search engines may list the landing page, About, and the three policy pages. Every page behind sign-in asks not to be
  listed, so Lighthouse's SEO score stays near 60 there on purpose. `check:lighthouse` still holds the listed pages to 95.
- 2026-12-19: A topic page needs 148.6 KB of JavaScript, over the spec's 120 KB. React and Next.js are 130.7 KB of it, so 120 can't be met
  on this version. The limit stays 120 in `check:js`, which reports the miss and isn't part of CI. The page still shows its main content
  in under 1.8 s on a simulated slow phone, which is what the limit is for.
- 2026-12-19: The loading test holds every font back a full second, which is harsher than the spec's "mid-range phone, 4G". It allows a
  layout shift of 0.1 there, Google's limit for a good page. Phones reached 0.075 on Learn pages, where one line wraps differently until
  the serif font arrives. Lighthouse measures 0.00 on the same page, and moving between pages still has to stay under the spec's 0.05.
- 2026-12-19: A student's first unit test has 30 questions and every one after they finish one has 25. The spec says 15. The first takes
  the hardest questions in the unit: every difficulty 3, then 2, and 1 only to fill up or to cover a topic that has nothing else.
  Later ones start with questions they missed and questions they haven't seen, taking turns so neither crowds out the other, then hard
  ones they know, then easy ones. Weaker topics get more in both. A test that closes partway doesn't count as finished.
- 2026-12-19: In a unit test or course challenge, a topic with four or more questions can have one wrong and still move up. The spec
  wants every question right, but longer tests ask more per topic, which made that much harder. Nolan chose this. Topics with three or
  fewer still need all of them, two wrong still drops a level, and every miss still goes to the mistakes bank. Topic quizzes don't change.
- 2026-12-19: A topic quiz picks new questions, then missed ones, then known ones, as before. Difficulty only orders questions inside
  new and missed. Known ones stay oldest first so they rotate, with easy ones last.
- 2026-12-19: The course challenge picks inside each unit the way a later unit test does. It shared the old unit test's rules, and "missed
  and new first" is closest to what it did before.
- 2026-12-19: In verified AP and Honors units, `content:check` fails on answer patterns, too many easy questions, and untested key terms.
  Patterns fail only past what luck would do 1 time in 1,000, because four choices split unevenly all the time in a small unit. The
  40% warning stays for the rest. CP courses and unverified units get warnings only.
- 2026-12-19: The terms a question tests are dropped when the content is built. One of them is often the answer.

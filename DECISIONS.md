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
- 2026-12-19: `+` addresses (`name+1@bcp.org`) can't sign up. They reach one inbox, so each would be another account with its own limits.
- 2026-12-19: A mute survives deleting the account. We keep a hash of the email and the end date until the mute ends, and nothing else.
- 2026-12-19: Group totals leave out students who hid themselves. In a two-person group the total would reveal the other person's XP.
- 2026-12-19: Parallel work happens in git worktrees. `pnpm worktree:setup` gives each one its own port, env file, and dependencies. They share one local database, so only one branch at a time may change migrations.
- 2026-12-19: Sign-in uses Microsoft, not Google as the spec says. Nolan said bcp.org accounts are Outlook, and public records confirm it (a Microsoft 365 tenant and Outlook mail records). The tenant is locked to the school's: `b0e91a46-079b-4108-bd1a-e246d5d2f971`. Replaced the same day by passwords (below).
- 2026-12-19: Default nicknames handle "Last, First" directory names, so a student's last name is never shown in full.
- 2026-12-19: `--control` (a mid gray) is an extra token. `--border` is too faint to be the only edge of a field or button (WCAG 1.4.11 needs 3:1).
- 2026-12-19: Only the live address may receive a sign-in. Preview links can't sign in, because a wildcard could match someone else's Vercel site.
- 2026-12-19: Merging to `main` updates the live site. The setting that held deploys back until launch is gone from `vercel.json`.
- 2026-12-19: `/privacy` says there's no contact address yet, instead of the spec's `privacy@[domain]`, because an address that doesn't
  work would mislead parents.
- 2026-12-19: All unit tabs share one loading layout.
- 2026-12-19: Vercel's free plan allows one rate-limit rule, so it covers sign-in (`/auth/`, 20 requests a minute per IP, which is 10 sign-ins). Every other limit is enforced per student in the database.
- 2026-12-20: A student can start 20 quizzes a minute and 200 a day, and download their data 5 times an hour. The cram plan asks for four
  quizzes a day at most, so nobody studying should meet these. Reopening the weekly challenge counts as a start.
- 2026-12-20: Deleting an account asks for the password, like changing it does. Both share one limit, 5 tries in 10 minutes.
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
- 2026-12-19: Nolan decided that students create an account with their @bcp.org email and a password. No Microsoft sign-in, no email
  codes, and the site sends no email. **The known risk:** nothing proves that someone owns the address they type, so a person could sign up
  as another student. An admin can hand an account to its real owner after checking in person.
- 2026-12-19: Nolan decided that sign-up is open, with no join code (`SIGN_UP=open`), after hearing the risk. **The risk:** anyone on the
  internet who types an @bcp.org address gets in, can read Community and post there, and can do it again with another made-up address. So
  a mute or a suspension holds one address, not one person, and three accounts run by one person can hide a comment. What's left to hold
  it back is the limit on accounts per network, the posting limits per account, the word filter, reports, and the admins. Nothing on the
  site may say or imply that everyone here is a confirmed Bellarmine student. `SIGN_UP=code` turns the join code on without a code change.
- 2026-12-19: Only `createAccount` makes accounts, with the secret key. Public sign-ups are off in Supabase, and the database also
  refuses them (`hook_before_user_created`), so a wrong setting alone can't open a way around the join code and the limits.
- 2026-12-19: `SIGN_UP` has to be exactly `code` or `open`. Anything else means nobody can sign up, and so does a join code under 8
  characters. A network gets 14,400 tries a day at it, enough to run through every 4-digit code.
- 2026-12-19: Passwords are 10 to 72 bytes. bcrypt ignores everything past 72, so a longer one would be weaker than it looks, and we say no
  instead of cutting it. We refuse common passwords even with numbers or symbols added, and any that contain the student's name.
- 2026-12-19: Sign-in limits. One email gets 10 tries per 10 minutes from new devices, which is 1,440 a day at most. A device that has
  signed in to that account before has its own 10, so a classmate who keeps guessing can't lock a student out of their own laptop. On a new
  device the student waits up to 10 minutes after the guessing stops. One network gets 300 tries per 10 minutes, because the whole school may
  share an address. A try refused for its email doesn't count against the network, and a network that's out of tries doesn't use up any email's.
- 2026-12-19: Sign-up limits. One network gets 300 new accounts an hour, so several classes can join on the same day from one school
  address, and 100 join-code tries per 10 minutes when a code is on. While sign-up is open, one person at school could use up the 300 and
  make everyone else there wait up to an hour. A lower number would make that easier, and a higher one would let a stranger make more accounts.
- 2026-12-19: A failed sign-in takes at least 0.6 seconds. Supabase answers in 5 ms when there's no such account and about 100 ms when there
  is, which would tell them apart. Creating an account does say when an email is taken, because without
  email there's no other honest way to tell a student to sign in.
  While sign-up is open, that lets anyone check whether an address has an account. Each check uses up one of the network's 300 an hour, and
  a wrong guess makes an account.
- 2026-12-19: Changing a password ends every other session right away. Supabase alone would let an old one work for up to an hour, so each
  profile keeps the time its sessions start counting from (`sessions_from`).
- 2026-12-19: A temporary password opens only the page for picking a new one. Admins can't set one for another admin, so one stolen admin
  account can't take the rest.
- 2026-12-19: The change-password form doesn't name the account for password managers, because we never send an email to the browser. Some
  managers will ask which login to update.
- 2026-12-19: Nolan decided that creating an account is one form: email, username, and password. No two-step sign-in. The username is the
  public nickname, with the same rules, so there's no separate setup. New students start out visible on leaderboards and in Community, as
  they did before, and can turn that off in Settings. `/onboarding` stays for an account whose username didn't get saved.
- 2026-12-19: A student with no name on file starts setup with an empty nickname, not "Student," so a leaderboard isn't full of Students.
- 2026-12-19: Community actions use `revalidatePath`, not `refresh()`. `refresh()` kept showing the copy of the page loaded ahead of time, so a new comment stayed hidden until a reload.
- 2026-12-19: The unit overview is now the unit's study guide, instead of a second page beside it. Every link to a unit already lands there,
  so old addresses, search, and study time keep working. It shows must-know terms, exam tips, and common mistakes from each topic, never the
  notes themselves.
- 2026-12-19: A topic can have a `summary`, one or two sentences that answer its focus question. Without it, a topic with no tips or mistakes
  would be a bare list of terms. It's optional, and the three checks on the topic cover it. `content:check` refuses markup in it.
- 2026-12-19: "On this page" replaces the Topics list beside Learn pages. Nolan asked for this panel and its dots from a picture, so the rule
  against colored dots has an exception here only. The current row has a border instead of the picture's shadow, and green replaces blue.
  The unit's topics moved into the same panel, under "Topics", so there's one list and not two.
- 2026-12-19: The reading bar is moved by the browser (a scroll-driven animation). A script sets the same position for browsers that can't,
  and for students who turned motion off.
- 2026-12-19: Reading time is the page's real word count at 200 words a minute.
- 2026-12-19: The study guide prints smaller than topic pages, in one column. Two columns saved 2 pages of 7 on a 12-topic unit, but Chrome
  left the first page nearly blank on a short one.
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
- 2026-12-19: Notes can use `<Chart>` and `<Flow>`, which the spec's list of components doesn't have, because Nolan wants graphics
  instead of a wall of text. The server draws both as SVG and HTML with no script, and they take only plain text and `<Cite>`.
- 2026-12-19: A chart's second column is an outline or a dashed line, not a color, because green means progress. It also works in
  print and high contrast.
- 2026-12-19: Every chart starts at zero and has one scale, so it can't make a small change look big. Numbers below zero are an error.
- 2026-12-19: A chart prints its numbers on the bars and dots. If they don't all fit at 320px wide, the table shows under the chart at
  every size, so nothing depends on hovering.
- 2026-12-19: A chart with no `<Cite>` inside it is a warning while the topic is being written and an error once it's verified,
  because every claim needs a source.
- 2026-12-19: Printing always uses the light colors. In dark mode, text printed pale gray and chart bars printed white.
- 2026-12-19: Nolan asked for passwords of 8 characters or more, down from 10, and for far fewer words on the account forms. That makes a
  password easier to guess than before. Common passwords and the student's own name are still refused, and the limits on tries stay the same.
- 2026-12-19: Nolan asked for a new look: square course tiles, a much taller top bar, pages that fill the window, text about a point
  bigger, a light and dark switch in the top bar, and a footer that starts below the screen. The top bar has Dashboard, Courses, and
  Leaderboard. Review moved inside each course. Home is now called Dashboard.
- 2026-12-19: Course pictures can use any color, and loading placeholders have a shimmer. Both are Nolan's exceptions to the design rules.
- 2026-12-19: Movement uses only transform and opacity, is under half a second, and turns off with reduced motion. A placeholder waits
  120ms before it shows, so a fast page doesn't flicker.
- 2026-12-19: A course can have no units. It shows as "Coming soon" and students can still add it. Five courses start that way. AP US
  History is listed the same way for students, because its first unit is still in review and only admins can open it.
- 2026-12-19: Helper text that explains how the site works or how it was made is gone, at Nolan's request. Privacy and safety notes stay.
- 2026-12-19: A shared link shows the logo and one sentence. The picture and icons are public; every other page still needs sign-in.
- 2026-12-19: The GitHub check runs the browser tests on six machines at once and no longer repeats after a merge. `check` is still the
  one branch protection needs, and it passes only if every part did.
- 2026-12-19: Only admins see class requests. They're free text from students, so showing them to other students would mean
  moderating them like comments. The form gives the same answer whether or not someone already asked, and each student sees
  only their own requests, in their own words, with what we decided.
- 2026-12-19: Two spellings of a class count as one when they differ only in case, accents, spacing, or punctuation. "APUSH"
  and "AP US History" stay separate, because joining them would be a guess.
- 2026-12-19: "Report a problem" saves to the feedback table with the page it came from, instead of a new table. It's in the
  account menu and at the bottom of every signed-in page. A wrong question or fact still goes through "Report a mistake".
- 2026-12-19: Limits on writing to the team live in the database functions: 3 class requests, 5 feedback or problem messages, and
  20 mistake reports a day, 20 seconds between sends, and never the same message twice. A refused class request or message doesn't use up the day.
- 2026-12-19: Discussion comes before "Who's studying", the reverse of the spec, because Nolan wants an open thread. A post needs
  no type (it defaults to General, which isn't shown), and the sorts are New and Top. Top counts Helpful votes. No downvotes.
- 2026-12-19: Nolan wants on-page instructions as short as possible, so helper text stays only where a student needs it to finish, or
  where it says who can see what they send.
- 2026-12-19: Nolan liked the wider pages but wanted them halfway back, and the top bar too. Pages are halfway between 1040px and the window,
  up to 1420px. The top bar is 76px, between 56 and 96.
- 2026-12-19: Nolan chose two fact checks instead of three. A verified topic needs `pass1` and `pass2`; `pass3` is optional. The 30 APUSH
  Unit 6 questions reworded during or after the second check got one more read before the unit opened, so every question has had two.
- 2026-12-19: Units use our own topic order and numbers, starting at 1. APUSH Unit 6 went from 6.2–6.13 to 6.1–6.12, with new topic ids. No student had progress in it yet.
- 2026-12-19: Notes are short bullets in order, with key terms inside. Exam tips, common mistakes, and "What's on the test" are gone for every course. See "Style: short notes" in CONTENT_GUIDE.md.
- 2026-12-19: Three steps to the top: the first quiz makes a topic Learning, the next one at 70% makes it Proficient, and the unit test makes it Mastered. The site doesn't explain the rule. The database still says "familiar" for Learning, which saved a migration.
- 2026-12-19: XP is only for things done: right answers, games, level-ups, and flashcards (2 each, once a day per card). Match's time bonus counts toward a best score but not XP.
- 2026-12-19: No time estimates on quizzes or Today, only question counts. Reading time is to the nearest 5 minutes.
- 2026-12-19: Signed in, the footer is gone and its links are in Settings. Signed-out pages keep it, so people can read Privacy and Terms before making an account.
- 2026-12-19: The site is light by default, whatever the device is set to. Dark and System are in Settings.
- 2026-12-19: Only a clear "no" from Supabase signs a student out. When it's busy or down, `proxy.ts` tries a few times, then answers 503
  at the same address and leaves the cookies alone. Before this, "too many requests" deleted the session for good, and a short outage
  sent signed-in students to sign-in.
- 2026-12-19: AP Lit opens with Frankenstein (1831 text). One topic per chapter, with Letters 1–4 as one. A chapter's points and quiz never give
  away a later chapter. Every quote was matched to the novel by a script, and each chapter had two fact checks. SparkNotes blocks automated
  reading, so it wasn't used.
- 2026-12-19: A topic number that starts with a word gets a colon after it ("Chapter 5: The creature wakes").
- 2026-12-19: Nolan's Shakespeare picture is the AP Lit course picture. The portrait under the words is the Chandos portrait, long in the public domain.
- 2026-12-19: Cram plan: the course page spreads topics over the days until the test, weakest first, four quizzes a day at most, with the
  unit test the day before. It shows up two weeks out. Today on the dashboard reads the same plan. Nothing is stored, so a missed day
  spreads over the days left.
- 2026-12-19: "What to study next" lists up to three topics at Learning, or at Proficient with mistakes to fix, then new ones. It leaves out
  what Today already lists.
- 2026-12-19: Ultra hard opens when every topic in a unit is Mastered: the 20 hardest questions at 45 seconds each on one clock. It pays more XP
  and never moves a level, so trying it can't cost a student anything.
- 2026-12-19: The weekly challenge is ten harder questions per course, the same for everyone, one try, new each Monday (California time). Questions
  come from one fixed order, so none repeats until all have been used. Adding questions to a course changes that order.
- 2026-12-19: A streak survives one missed day a week, Monday to Sunday. Days off aren't counted in it.
- 2026-12-19: Stars cover flashcards and questions, up to 500. They're in Review, and practicing them pays no XP.
- 2026-12-19: Each unit can have a cheat sheet (`cheatsheet.yaml`): one printed letter page about how things changed and why, with no images.
- 2026-12-19: The course challenge is called "Practice test" on screen. Its address and its name in the database stay the same, so old
  links and saved quizzes still work. On a course page the study guide comes first, then the practice test, then the cram plan.
- 2026-12-19: Math can go in terms, main points, rubrics, the big picture, formula notes, and cheat sheets, not only in notes and questions.
  It uses STIX Two Math, a free font close to what printed tests use, trimmed to 100 KB. Only pages with math download it.
- 2026-12-19: AP Calc BC starts with the class's Unit 9, Infinite series, which the College Board calls Unit 10. The textbook, the official
  course description, the examiners' reports, Paul's Online Notes, Khan Academy's skill list, and albert.io decided what it covers. Every
  answer was computed by a script or worked out twice by separate checkers.
- 2026-12-19: The root test and binomial series are in the Calc BC notes because the textbook has them. The notes say they aren't on the AP exam.
- 2026-12-19: Nolan picked the pictures for AP Calc AB and BC.
- 2026-12-19: Every student is on the leaderboard once they finish setup, as Nolan asked. With no XP they're "Unranked" and come after
  everyone with a rank, newest first. A course's board lists only students taking it. Hidden students still never appear, and neither does
  anyone who hasn't finished setup, since that's where they choose.
- 2026-12-20: The dashboard goes Today, My courses, Weekly challenge, What to study next, This week, as Nolan asked. Each weekly challenge is
  a card with a moving black and white graphic of ten pieces, one per question. It changes every Monday. Once the challenge is done, only as
  many pieces as right answers stay bright. The motion setting stops it.
- 2026-12-20: Students "request a course". It used to say "ask for a class" in some places and "Don't see your class?" in others.
- 2026-12-20: The question of the day sits on the dashboard under Today and is answered there, as Nolan asked. Everyone in a course gets the
  same one, and a student in several courses gets one course a day, in turn. It's multiple choice with no passage or picture, worth 20 XP. One try.
  It keeps a streak going, and a wrong answer goes to the review list, like any other quiz. It doesn't change a topic's level.
- 2026-12-20: AP Calc AB starts with the class's Unit 5, Integration, in the order of the textbook's chapter 5 sections. Nobody could open the
  chapter itself, so Nolan asked for it to be written from the other sources for now: the official course description's topic list, the 2024
  and 2025 examiners' reports, Paul's Online Notes, and OpenStax. No claim cites the textbook. It gets compared with the chapter once Nolan
  shares it. Every answer was computed by a script and solved again by a separate checker.
- 2026-12-21: AP Bio starts with Unit 5, Heredity, as Nolan asked. It follows the 2025 course description, where the unit has five topics
  and nondisjunction moved into 5.2. Our 11 topics come from the class textbook (OpenStax Biology for AP Courses, chapters 11 to 13), the
  teacher's 5.1 to 5.5 videos, and an AP Bio Penguins review. Where the videos differ from the textbook (green vs yellow peas, "test cross",
  what triggers the arctic fox's coat change), the notes give the textbook's version and a TeacherNote. Chi-square uses the textbook's
  critical value of 7.82 for 3 degrees of freedom.
- 2026-12-21: The question of the day now mixes in questions about Bellarmine, every day, as Nolan asked. The pools take turns a day each:
  each course the student takes, and the school. A course only counts once the student has finished a quiz or test in at least one of its
  units, and then only those units are used, since classes haven't reached most units yet. With nothing practiced, it's a Bellarmine
  question every day. School questions live in `content/school.yaml`, not in a course, and every fact comes from a public page (mostly
  bcp.org), checked twice. Nolan asked to leave out stats that change each year, like AP score shares. Who holds a job (department chairs,
  principal) is phrased "as of 2026-27" and has an `until` date, after which it stops being asked until someone checks it again. A wrong
  answer on a school question doesn't go on the review list, and its XP counts for no course. Each pool now walks through all of its own
  questions; before, with three courses, a course could only ever reach a third of them.
- 2026-12-21: The AP Bio course picture is a meme Nolan picked ("Mitochondria is the powerhouse of the cell"). Its cartoon frame is the
  "Protegent Yes" meme, from an animated ad for Protegent antivirus, so it is copyrighted and not public domain or CC. Nolan chose it
  knowingly as the course tile, an exception to the image rule for this one picture. It was padded to a square with white; nothing else
  changed. Images inside units still follow the public domain or CC rule.
- 2026-12-21: AP Precalculus starts with three units that follow the class textbook (Stewart, Redlin, and Watson, *Precalculus:
  Mathematics for Calculus*), so the unit ids are the book's chapter numbers: u5 unit circle trig, u6 right triangle trig, u7 analytic
  trig. Nolan sent the book from 4.5 to partway into 7.2, so 7.3 to 7.6 come from Paul's Online Notes and OpenStax Precalculus 2e. The
  book teaches the laws of sines and cosines and the product-sum formulas, which aren't in the AP framework; the notes keep them and say so.
  The course has no picture yet.
- 2026-12-21: Nolan sent textbook sections 7.3 to 7.5, so the AP Precalc analytic trig notes were checked against them. Nothing in the
  notes contradicted the book. The notes now cite it, and they gained the book's inverse-trig-inside-a-double-angle method, half-angle
  equations, and when dividing by cos x is safe. The site keeps its own topic order (product-sum formulas are their own topic).
- 2026-12-21: The AP Precalc course picture is a still of Patrick Star from SpongeBob SquarePants, which Nolan picked. It is
  copyrighted (Nickelodeon), not public domain or CC. Like the AP Bio picture, Nolan chose it knowingly as the course tile, an exception
  to the image rule for this one picture. Images inside units still follow the public domain or CC rule.
- 2026-12-21: The Calc AB course picture is now a "Regular Dude" still from The Fairly OddParents, which Nolan picked. It is copyrighted
  (Nickelodeon), the same knowing one-off exception as the AP Bio and AP Precalc pictures. Nolan asked for it to be made square by
  stretching it a little taller (384 to 440 px, about 15%) and trimming the left and right edges equally to 440x440.

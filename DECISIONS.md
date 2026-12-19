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

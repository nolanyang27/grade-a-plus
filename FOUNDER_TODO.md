# Founder to-do

Nothing here blocks the build.

## Needed before students can sign in
- [ ] Set `SIGN_UP` to `open` in Vercel and redeploy. Until then, nobody can create an account. You chose this on 2026-12-19:
      anyone who types an address ending in @bcp.org gets in, and the site can't check that the address is theirs.
      To switch to a join code later, set `JOIN_CODE` to something nobody would guess (8 characters or more), change `SIGN_UP`
      to `code`, redeploy, and give the code out at school. People who already have an account aren't affected.
- [ ] Try it yourself: create an account with your @bcp.org email, then try a personal email. The personal one has to be turned
      away. A week later, open the site again and check that you're still signed in.
- [ ] Decide how students ask for a password reset. The site can't email one, so an admin sets a temporary password. Check who is asking,
      in person, before you do it.

## Before you tell people about the site
- [ ] Ask a parent or adviser to read `/privacy`, `/terms`, and `/community-guidelines`.
- [ ] Put a contact address that you check under "Questions" on `/privacy` (`app/(app)/privacy/page.tsx`). Parents can't use the
      feedback box, so right now they have no way to reach you.
- [ ] Pick who makes the weekly backup (README, "Backups"). The free database plan doesn't make any.
- [ ] Confirm this year's "Important Student Dates" from bcp.org. No school dates go on the site until one of you does.
- [ ] Turn on two-factor sign-in for GitHub, Vercel, and Supabase.
- [ ] Make yourself an admin (README, "Make someone an admin").
- [ ] Ask a Bellarmine counselor to read the message students see when a comment suggests they might hurt themselves
      (`components/community/support-panel.tsx`). The site doesn't post or save that text, and no one is told about it. Ask
      whether that's the right choice, and whether the panel should name a school contact.

## Optional
- [ ] A custom domain. Update `SITE_URL` in Vercel and the site URL in Supabase when you add it.

## Good to know
- Someone could sign up with another student's email first. An admin can free the address so the real student can use it.
- Free Supabase projects pause after a week or so with no use, such as over summer. Open the project in the
  dashboard and click Restore.
- Free projects don't include automatic backups. README explains the manual backup command.

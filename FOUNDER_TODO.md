# Founder to-do

Nothing here blocks the build.

## Needed before students can sign in
- [ ] **An email account that sends the sign-in codes.** It's free and takes about 5 minutes.
      1. Make a new Gmail account just for the site. Students will see its address, so don't use your own.
      2. Turn on 2-Step Verification: https://myaccount.google.com/signinoptions/twosv
      3. Make an app password named `Grade A+`: https://myaccount.google.com/apppasswords. Copy the 16 letters.
      4. Run `./scripts/save-email-sender.sh` and paste the address and the app password when asked. Don't paste them into a chat.
      5. Run `./scripts/push-auth-config.sh --diff` to see what will change, then `./scripts/push-auth-config.sh --yes`.
      6. In Vercel, set `EMAIL_CODE_ENABLED` to `true` for Production, then redeploy. Until then, the site says
         "Sign-in isn't open yet."
- [ ] Try it yourself: create an account with your @bcp.org email, then try a personal email. The personal one has to be turned
      away. A week later, open the site again and check that you're still signed in.
- [ ] If codes land in Junk or never arrive, ask Bellarmine IT to allow the site's Gmail address.
- [ ] Don't change that Gmail account's password without making a new app password. Changing it cancels the old one, and codes stop.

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

## Worth deciding
- [ ] Everyone on school Wi-Fi may share one network address. The site sends at most 100 codes an hour to one address, so if more than
      100 students join at once at school, the rest have to wait. To change it, edit `codeIp` in `lib/rate-limit.ts`.

## Optional
- [ ] A custom domain. Update `SITE_URL` in Vercel and the site URL in Supabase when you add it.

## Good to know
- Gmail sends about 500 emails a day at most. Students stay signed in, so that covers several hundred new students a day.
- Free Supabase projects pause after a week or so with no use, such as over summer. Open the project in the
  dashboard and click Restore.
- Free projects don't include automatic backups. README explains the manual backup command.

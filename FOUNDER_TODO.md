# Founder to-do

Nothing here blocks the build.

## Needed before students can sign in
- [ ] **Microsoft sign-in app.** bcp.org accounts are Microsoft 365, so students sign in with Microsoft.
      1. Open https://entra.microsoft.com with your @bcp.org account. Go to Entra ID → App registrations → New registration.
      2. Name it `Grade A+`, choose **Single tenant only**, and add a **Web** redirect URI:
         `https://swqwbdvmimmervkqagyd.supabase.co/auth/v1/callback`
      3. Certificates & secrets → New client secret → longest expiry. Copy the **Value**.
      4. Run `./scripts/save-microsoft-oauth.sh` and paste the Application (client) ID and the Value when asked.
      If Microsoft says you don't have access, the school blocks this. Ask Bellarmine IT to register the app with the
      settings above, or use email codes instead (see Optional below).
- [ ] If the school requires approval for new apps, students see "Need admin approval." Bellarmine IT can approve
      Grade A+ once for everyone. It only asks for name and email.
- [ ] Put the client secret's expiry date in your calendar. Sign-in stops working the day it expires.

## Before you tell people about the site
- [ ] Ask a parent or adviser to read `/privacy`, `/terms`, and `/community-guidelines`.
- [ ] Replace the placeholder contact address on `/privacy`.
- [ ] Turn on two-factor sign-in for GitHub, Vercel, Supabase, and Microsoft.
- [ ] Make yourself an admin (README, "Make someone an admin").

## Worth deciding
- [ ] The spec limits sign-ins to 10 a minute per network address. Everyone on school Wi-Fi may share one address, so a whole class
      signing in at once could be asked to wait a minute. Students stay signed in, so this mostly matters on the first day. To raise
      it, change `signInIp` in `lib/rate-limit.ts` and the "Sign-in rate limit" rule in Vercel's Firewall.

## Optional
- [ ] **Email-code sign-in** in case the school blocks Microsoft sign-in. Create a free Resend
      account, verify a domain, add its SMTP settings in Supabase (Authentication → Emails → SMTP), put
      `{{ .Token }}` in both the Magic link and the Confirm signup templates (a student's first code uses Confirm
      signup), enable the Email provider, then set `EMAIL_CODE_ENABLED=true` in Vercel and redeploy.
- [ ] A custom domain. Update `SITE_URL` in Vercel and the site URL in Supabase when you add it.

## Good to know
- Free Supabase projects pause after a week or so with no use, such as over summer. Open the project in the
  dashboard and click Restore.
- Free projects don't include automatic backups. README explains the manual backup command.

- [ ] Ask a Bellarmine counselor to read the message students see when a comment suggests they might hurt themselves
      (`components/community/support-panel.tsx`). The site doesn't post or save that text, and no one is told about it. Ask
      whether that's the right choice, and whether the panel should name a school contact.

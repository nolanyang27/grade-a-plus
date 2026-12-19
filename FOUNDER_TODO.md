# Founder to-do

Nothing here blocks the build.

## Needed before students can sign in
- [ ] **Google sign-in client.** In Google Cloud, create a Web OAuth client with the redirect URI
      `https://swqwbdvmimmervkqagyd.supabase.co/auth/v1/callback`, publish the consent screen, then run
      `./scripts/save-google-oauth.sh` and `./scripts/push-google-oauth.sh`.

## Before you tell people about the site
- [ ] Ask a parent or adviser to read `/privacy`, `/terms`, and `/community-guidelines`.
- [ ] Replace the placeholder contact address on `/privacy`.
- [ ] Turn on two-factor sign-in for GitHub, Vercel, Supabase, and Google Cloud.
- [ ] Make yourself an admin (README, "Make someone an admin").

## Optional
- [ ] **Email-code sign-in** for students whose Google account blocks outside apps. Create a free Resend
      account, verify a domain, add its SMTP settings in Supabase (Authentication → Emails → SMTP), put
      `{{ .Token }}` in the Magic link template, enable the Email provider, then set
      `EMAIL_CODE_ENABLED=true` in Vercel and redeploy.
- [ ] A custom domain. Update `SITE_URL` in Vercel and the site URL in Supabase when you add it.

## Good to know
- Free Supabase projects pause after a week or so with no use, such as over summer. Open the project in the
  dashboard and click Restore.
- Free projects don't include automatic backups. README explains the manual backup command.

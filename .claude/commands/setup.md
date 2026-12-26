---
description: Set up this computer to work on Bellcurve
---
Set up this machine. Do each step yourself where you can; only ask the person to approve browser logins.

1. Check Node 22 or newer and Docker. Install `pnpm`, then run `pnpm install`.
2. `gh auth status`; if signed out, have them run `gh auth login`.
3. Set a no-reply commit address for this repo, so no personal email is published:
   `git config user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"`
4. Run `pnpm exec supabase start`, then `./scripts/local-env.sh` to write `.env.local` from the local database.
5. Run `pnpm test`, then `pnpm dev`, and open http://localhost:3000.

Local work never needs production keys. Never ask anyone to paste a secret into chat.

# How Fynero protects your data

Fynero has no server of its own. Everything runs under accounts you own.

## Where data lives

- **Your Supabase project** holds the database and sign-in. Nobody else has access unless you share it.
- **Your Vercel project** only serves the app's files. It never sees your records.
- **Your browser or phone** keeps a local copy for offline use, protected by your sign-in and optional app lock.

## What is stored, and what never is

- Only the **last 4 digits** of a card are stored or shown. Full numbers, CVV, expiry and banking passwords are never asked for.
- Backups you export are encrypted with a passphrase only you know.

## Who can read a row

Every table has **row-level security** on. Each policy says `user_id = auth.uid()`, checked by the database, not by the app. Even if the app's code were changed, the database refuses to hand one person another person's rows. The reminder log table has no policy on purpose, so only the server-side reminder function (service role) can use it.

## Public values and secrets

| Public (in `public/config.js`, safe to be seen) | Secret (never in the repository) |
| --- | --- |
| Supabase URL, publishable/anon key, captcha site key, push public key | `service_role` key, database password, push private key, `CRON_SECRET`, captcha secret key |

Secrets live only in the Supabase dashboard (function secrets, captcha settings). The app never ships a privileged key to the browser.

## Sign-in

Email and password with optional captcha (Cloudflare Turnstile), optional passkeys, and an app lock. Turn public sign-ups off in Supabase once your own account exists.

## Updates

The update check reads public releases and opens a pull request in your repository using the temporary workflow token. It cannot reach your database, your hosting account or your data, and it never merges by itself. See [UPDATING.md](UPDATING.md).

## Checks in this repository

Every push runs tests, a production build, a dependency audit (fails on high or critical advisories) and a scan for secret-key shapes. Workflow permissions are read-only unless a job needs more, and third-party actions are pinned to a commit. The `fynero-safety-check` skill can run a read-only check on your own copy.

## Known limits

- Fynero is a personal tracker, not a bank-grade system. You are responsible for your Supabase and Vercel account security (strong password, two-factor sign-in).
- One moderate advisory remains in build-time tooling (`workbox-build` → `glob`, an aborted file search keeps running). It is not shipped in the app and needs a major `glob` upgrade that `workbox-build` does not support yet. `minimatch` is pinned to a fixed version through `overrides` in `package.json`.

# Host Fynero yourself

Time: about 40 minutes for the basics, plus 15 minutes for push reminders and 10 for captcha. Cost: free tiers only.

Fynero has no company server. You create four small accounts, copy a few values between them, and the app runs under **your** accounts. Nobody else (including the author) can see your data.

## 0. What you will create

| Account | What it does | Required |
| --- | --- | --- |
| GitHub | Holds your private copy of the code | Yes |
| Supabase | Your database and sign-in | Yes |
| Vercel (or Netlify, Cloudflare Pages) | Puts the app online at a web address | Yes |
| Cloudflare Turnstile | Captcha on the sign-in page, stops password guessing | Recommended |

## 1. Which values are public and which are secret

Keep this table; most mistakes come from putting a value in the wrong place.

| Value | Public or secret | Where it goes |
| --- | --- | --- |
| Supabase Project URL | Public | `public/config.js` |
| Supabase anon / publishable key | Public (the database is protected by your login and row-level security) | `public/config.js` |
| Turnstile site key | Public | `public/config.js` |
| Turnstile secret key | **Secret** | Supabase dashboard only |
| Push public key (VAPID public) | Public | `public/config.js` |
| Push private key (VAPID private) | **Secret** | Supabase Edge Function secrets only |
| CRON_SECRET (a password you make up) | **Secret** | Edge Function secret and the cron SQL, nowhere else |
| Supabase `service_role` / secret key, database password | **Secret, never needed** | Never copy them into the app, GitHub or any chat |

Rule of thumb: if it says secret, it never goes into a file in your GitHub repository.

## 2. Get your own private copy of the code

On the Fynero GitHub page click **Use this template** → **Create a new repository** → set it to **Private**.
(Why template and not fork? Read [Fork or template?](UPDATING.md#fork-or-template). A fork of a public repository is public, so a template copy is the safer choice for personal use. If you only want to contribute changes, fork instead and run `git update-index --skip-worktree public/config.js` so your keys never reach a pull request.)

## 3. Create the database (Supabase)

1. supabase.com → **New project**. Name `fynero`, generate a database password and save it in a password manager, pick the region closest to you.
2. If asked: **Enable Data API** ON; **Enable RLS on new tables automatically** ON.
3. Wait about 2 minutes, then **SQL Editor → New query**.
4. Open `supabase/01_schema.sql` from your repo, copy everything, paste, **Run**. You should see `Success. No rows returned`.
   - This one file is all a fresh install needs. It is safe to run again later; it never deletes data.
   - You do **not** need `03_multi_tag.sql`; it is already included in `01`.
   - `02_push_schedule.sql` is only for push reminders (step 9).
5. **Authentication → Users → Add user → Create new user.** Type your email and a strong password, tick **Auto Confirm User**.
6. **Authentication → Sign In / Providers**: turn **OFF** *Allow new users to sign up*. Now nobody else can ever create an account on your database.
7. **Project Settings → API**: copy the **Project URL** and the **anon / publishable key**.

## 4. Tell the app about your database

In your private GitHub repo open `public/config.js`, click the pencil, and fill the quotes:

```js
window.NEOCARD_CONFIG = {
  supabaseUrl: "https://abcdxyz.supabase.co",
  supabaseAnonKey: "eyJ... or sb_publishable_...",
  vapidPublicKey: "",
  captchaSiteKey: "",
  captchaProvider: "turnstile",
  passkeys: false
};
```

(`NEOCARD_CONFIG` is a historical name; leave it.) Commit the change.

## 5. Put the app online (Vercel)

1. vercel.com → sign up with GitHub → **Add New → Project** → import your private repo.
2. Vercel detects **Vite**. Change nothing. Click **Deploy**.
3. After about a minute you get an address like `https://fynero-yourname.vercel.app`. Open it and sign in with the user from step 3.5.

To change anything later (a key, a setting), edit the file on GitHub and commit; Vercel redeploys by itself.

## 6. Install it like an app

- **iPhone:** open the address in Safari → Share → **Add to Home Screen**.
- **Android:** Chrome menu → **Install app**.
- **Windows or Mac:** Chrome or Edge → install icon in the address bar.

## 7. Captcha (optional, do it in this order)

1. Cloudflare dashboard → **Turnstile → Add widget**. Hostname: your app address without `https://`. Copy the **site key** and **secret key**.
2. Put the **site key** in `public/config.js` → `captchaSiteKey`. Commit and wait for Vercel to finish.
3. Supabase → **Authentication → Bot and Abuse Protection → Enable CAPTCHA** → Cloudflare Turnstile → paste the **secret key** → Save.

If you do step 3 before step 2 finishes, you lock yourself out of sign-in. The fix is to turn CAPTCHA off in Supabase, finish step 2, then turn it on.

## 8. Passkeys (optional)

Supabase → **Authentication → Passkeys** → on. RP ID is only your domain (no `https://`); allowed origin is the full address. Never change the RP ID later. Add a passkey in the app under Settings → Account → Passkeys.

## 9. Push reminders (optional)

iPhone needs iOS 16.4 or newer and the app added to the Home Screen first.

1. Make keys on your computer: `npx web-push generate-vapid-keys` (needs Node). Save both keys in a password manager.
2. Make up a long random password for `CRON_SECRET`.
3. Supabase → **Edge Functions → Secrets**, add: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:you@example.com`), `CRON_SECRET`.
4. **Edge Functions → Deploy a new function → Via Editor**, name `notify`, paste `supabase/functions/notify/index.ts`, deploy, then in its settings turn **Verify JWT OFF** (the function checks `CRON_SECRET` itself).
5. Put the **public** key in `public/config.js` → `vapidPublicKey`, commit.
6. Open `supabase/02_push_schedule.sql`, replace `YOUR-PROJECT-REF` and `YOUR-CRON-SECRET` **in the SQL Editor only** (do not save that edited text into GitHub), run it.
7. In the app: Settings → Reminders → turn on → **Send a test**.

## 10. Check that it is locked down

Run this in the Supabase SQL Editor. It only reads:

```sql
select tablename, rowsecurity from pg_tables where schemaname = 'public' order by 1;
```

Every row must say `true`. Also confirm in Authentication that sign-ups are off.

## 11. Keep a record of your setup

Fill this in once and keep it in your password manager, not in GitHub.

| Item | Mine |
| --- | --- |
| Supabase project name and ref | |
| Region | |
| Login email | |
| App address | |
| Where the VAPID keys are saved | |
| Where CRON_SECRET is saved | |
| Turnstile widget name | |
| Date I last ran `01_schema.sql` | |

## 12. Backups and updates

- Backup: Settings → Your data → Backup (encrypted file). Do this before every update and any big change.
- Update: your copy checks for new Fynero releases every Monday and opens a pull request for you to review. One setting must be on once: see [UPDATING.md](UPDATING.md). If the release notes say the database changed, run `supabase/01_schema.sql` again in the SQL Editor (it is safe to repeat), then merge and let Vercel redeploy.

## Something went wrong

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Blank page or "not configured" | `config.js` still has empty values | Step 4, commit, wait for Vercel |
| Cannot sign in after enabling captcha | Order of step 7 | Turn CAPTCHA off in Supabase, finish step 7.2, turn on |
| "No device subscribed yet" | The server cannot read the device list | Run `01_schema.sql` again |
| Push test never arrives | `CRON_SECRET` differs between the function secret and the cron SQL, or Verify JWT is still on | Make them identical; turn Verify JWT off; read the function Logs |
| Passkey does not show | Different web address than the RP ID | Use the same address, or add a new passkey |

## If a key ever leaks

Public values (URL, anon key, site keys) are safe. For a secret: Turnstile → roll the secret key and paste the new one in Supabase; push keys → generate a new pair, update the secrets and `config.js`, and re-enable reminders on each device; `CRON_SECRET` → change it in the function secret and in the cron job together; database password → Supabase Project Settings → Database → reset.

---
name: fynero-safety-check
description: Use when someone wants to check that their own copy of Fynero is safe to host - no leaked keys in the files or history, a private repository, row-level security on, sign-ups off. Read-only; never prints or asks for secrets.
---

# Safety check for a Fynero copy

You are doing a read-only health check. Change nothing. Never print a secret value, and never ask the person to paste one. Explain each result in plain words.

Run from the root of their copy of Fynero.

## 1. Secrets in the files

```bash
git grep -nIE --untracked "service_role|sb_secret_|PRIVATE KEY|VAPID_PRIVATE_KEY *[:=] *['\"][A-Za-z0-9_-]{20,}|CRON_SECRET *[:=] *['\"][^'\"]{8,}" -- . ':!docs' ':!supabase' ':!CLAUDE.md' ':!AGENTS.md' ':!SECURITY.md' ':!.claude' ':!public/config.js'
```

No output = PASS. Any hit = FAIL. Report only the file and line, not the matched text. (`public/config.js` is left out because its warning comment mentions the word; step 2 checks it separately.)

## 2. The key in `public/config.js`

First, ignoring comment lines: `grep -vE '^ *//' public/config.js | grep -cE "service_role|sb_secret_|PRIVATE KEY"` must print `0`; anything else = FAIL.

Then look at `supabaseAnonKey` without repeating it:
- starts with `sb_publishable_` = PASS
- starts with `sb_secret_` = FAIL (this is a secret key; rotate it)
- starts with `eyJ` (older style): decode only the role, never the key:
  `node -e "const k=process.argv[1];console.log(JSON.parse(Buffer.from(k.split('.')[1],'base64url')).role)" "<key>"` - `anon` = PASS, `service_role` = FAIL.

Ask which keys went into `captchaSiteKey` and `vapidPublicKey`. They must be the public or site keys, not the secret or private ones.

## 3. The repository is private

`gh repo view --json isPrivate` should say `true`. If `gh` is missing, ask them to open the repo Settings page and read the visibility. A public copy with their own `config.js` is CHECK BY HAND at minimum, FAIL if it holds real values.

## 4. Old commits

```bash
git log --all --oneline -G"service_role|sb_secret_" -- . ':!docs' ':!supabase' ':!CLAUDE.md' ':!.claude' ':!public/config.js' | head
```

Any commit = FAIL: the key is in history, so rotate it.

## 5. Database rules

If a database tool is connected, run only this read-only query:
`select tablename, rowsecurity from pg_tables where schemaname = 'public' order by 1;`
Every row must show `rowsecurity = true`. Otherwise ask them to check in the Supabase Table Editor. Also ask them to confirm public sign-ups are turned off.

## Report

Give a table: check, PASS / FAIL / CHECK BY HAND, one plain sentence. For any FAIL point to "If a key ever leaks" in `docs/SELF_HOSTING.md`.

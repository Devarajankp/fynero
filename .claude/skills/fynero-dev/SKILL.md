---
name: fynero-dev
description: Use when changing, extending, debugging or reviewing the Fynero code (billing rules, UI, desktop layout, database schema, reminders, service worker, tests).
---

# Working on the Fynero codebase

Read `CLAUDE.md` first for the stack, commands and the rules that must not be broken.

## Orientation

- Billing is derived, not stored. To change how statements, due dates, billed or unbilled amounts work, edit `src/lib/cycle.ts` and its tests (`tests/cycle.test.ts` and friends). The reminder function `supabase/functions/notify/index.ts` contains a copy of the same rules because the edge runtime cannot import app code; a parity test keeps them equal. Change both together.
- People who owe the user money: `personLedger` allocates payments in this order: targeted transactions, part payments (billed or unbilled part), card-pinned pools, then a general oldest-first pool.
- Database changes: edit `supabase/01_schema.sql` so it stays safe to run repeatedly (`if not exists`, `add column if not exists`), keep row-level security and the `user_id = auth.uid()` policy, and mention the change in release notes so self-hosters know to run the file once.
- Phone first. Desktop-only behaviour is gated with `useDesktopShell()` or a 980px media query. Check both sizes.
- Only the last 4 card digits exist anywhere in the data model.

## Change checklist

1. New branch. Write or update a test first when logic changes.
2. `npm test` and `npm run build` pass.
3. For UI changes run the app (`npm run dev`) and look at phone 390x844 and desktop 1366x768, light and dark, with a long list of transactions.
4. No secrets or personal data in code, tests, screenshots or commit messages. Use invented names, banks and digits in test data.
5. Say what you did not test (real iPhone, real push, real Windows taskbar).

## Known gaps worth knowing

The app lock (PIN, password, pattern) is client-side only. There is no Content-Security-Policy header yet. Money is stored as decimal numbers, not integer minor units. Contributions that close these are welcome.

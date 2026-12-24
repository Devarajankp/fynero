# Fynero: notes for AI coding agents

Fynero is a personal credit-card and savings tracker, built as an installable web app (PWA). One person uses one copy of it with their own free accounts. There is no shared server and no analytics.

If the user wants to **host** Fynero, use the `fynero-setup` skill and `docs/SELF_HOSTING.md`. If they want to **change the code**, use the `fynero-dev` skill. Both live in `.claude/skills/`.

## Stack and commands

Vite 8, React 19, TypeScript, Zustand, Supabase (Auth + Postgres + Edge Function), Vercel hosting, Workbox service worker.

```bash
npm ci          # install (Node 20.19 or newer)
npm run dev     # local dev server
npm test        # vitest, all tests must pass
npm run build   # type check + production build
```

## Where things live

- `src/lib/cycle.ts`: the billing engine. Statements, billed and unbilled amounts and due dates are always calculated from transactions, never stored.
- `src/data/repo.ts`: database mapping. `src/data/store.ts`: app state.
- `src/pages/`, `src/components/`, `src/styles/`: UI. Desktop layout is only active under `useDesktopShell()` or a `min-width: 980px` media query; the phone layout must not change.
- `src/sw.ts`: service worker (offline shell, push, badge).
- `supabase/01_schema.sql`: the whole database, safe to run more than once. `supabase/functions/notify`: the reminder function.
- `public/config.js`: runtime configuration. Public values only (see below).
- `tests/`: unit tests, including a parity test between the app billing engine and the reminder function.

## Rules that must not be broken

1. Only the last 4 digits of a card are ever stored or shown. Never add full numbers, CVV or expiry.
2. `public/config.js` holds public values only (Supabase URL, anon key, site keys, push public key). Never put a `service_role` key, database password, push private key, `CRON_SECRET` or Turnstile secret in any file in this repository.
3. Never ask a user to paste a secret into the chat. If one appears, tell them to rotate it.
4. Never run SQL that changes or deletes data in a user's database without showing the exact SQL and getting a clear yes.
5. Row-level security stays on for every table; every policy is `user_id = auth.uid()`.
6. Do not name CSS classes `ad-*`, `ads-*`, `banner`, `sponsor` or `promo` (ad blockers hide them).
7. Extra fields for person settlements are stored as tokens inside the `settlements.note` column (`noteWithTokens` and `fromDb` in `src/data/repo.ts`). Keep using them; do not add columns without a migration note.

## Working agreement

New branch per change, small pull requests, `npm test` and `npm run build` green before asking for review, screenshots for any visual change (phone 390x844 and desktop 1366x768). Be honest about what you could not test (real iPhone, real push delivery, real Windows taskbar).

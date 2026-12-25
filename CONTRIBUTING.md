# Contributing to Fynero

Thank you. Fynero is a personal tool made public, so small, careful changes are the best kind.

## Before you start

- Read [CLAUDE.md](CLAUDE.md). It lists the layout and the rules that must not be broken (only the last 4 card digits, no secrets in the repository, row-level security on every table).
- Open an issue first for anything bigger than a small fix.

## Make a change

1. **Fork** this repository (a fork is right for contributors; hosters use the template, see [docs/UPDATING.md](docs/UPDATING.md)).
2. Run `git update-index --skip-worktree public/config.js` so your own keys can never go into a pull request.
3. Branch, change, then run `npm ci`, `npm test`, `npm run build`. All must pass.
4. For visual changes attach screenshots: phone 390x844 and desktop 1366x768. The phone layout must not change when you only mean to change desktop.
5. Open a pull request. Describe what changed and what you could not test.

## Do not

- Add real card numbers, CVV, expiry, bank passwords or real financial data, even in tests. Use invented data.
- Commit keys, tokens or passwords. If you did by mistake, tell the maintainer and rotate the key; removing the commit is not enough.
- Name CSS classes `ad-*`, `ads-*`, `banner`, `sponsor` or `promo` (ad blockers hide them).

Security problems: do not open a public issue. See [SECURITY.md](SECURITY.md).

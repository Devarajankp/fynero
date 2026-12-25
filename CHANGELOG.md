# Changelog

Fynero uses [semantic versions](https://semver.org): MAJOR = breaking change, MINOR = new feature, PATCH = bug fix.
Every release lists database and configuration changes under its own headings so updates are easy to review.

## [1.0.0] - 2026-12-25

First public release.

### Features
- Credit cards with statements, billed and unbilled amounts, due dates and reminders, all calculated from your transactions.
- Savings accounts, people and shared spends, insights, backups, installable app (PWA) for phone and desktop.

### Database changes
- None. Create a new database by running `supabase/01_schema.sql` once.

### Configuration changes
- None. Fill in `public/config.js` with your own public values.

### Breaking changes
- None.

### Upgrade instructions
- New installs: follow `docs/SELF_HOSTING.md`.

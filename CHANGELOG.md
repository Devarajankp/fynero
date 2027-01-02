# Changelog

Fynero uses [semantic versions](https://semver.org): MAJOR = breaking change, MINOR = new feature, PATCH = bug fix.
Every release lists database and configuration changes under its own headings so updates are easy to review.

## [1.2.0] - 2027-01-02

### Features
- Offline edition: the same app with no account or server, data kept on your device. Published with GitHub Pages.
- Android app (APK) built from the offline edition.
- Due dates can be added to your phone calendar (offline edition).

### Bug fixes
- The app saves its files for offline use again. A dependency override had left the list empty.

### Database changes
- None.

### Configuration changes
- Optional, owner only: GitHub Pages and an Android signing key (see docs/OFFLINE.md).

### Breaking changes
- None.

### Upgrade instructions
- Merge the update pull request and let your host redeploy.

## [1.1.0] - 2027-01-02

### Features
- On the day a statement is generated, choose whether a spend is on this bill or the next. Remembered per card.
- Every card tile shows its bill status and unbilled amount. Desktop shows real card shapes in a grid.
- Clicking a card opens billed and unbilled lists; the card rises from the stack, with a shine across it.
- Keyboard shortcuts for adding money and moving around, with a list behind the Keys button.
- Opening animation, with a "Light effects" switch in Settings.

### Bug fixes
- The amount box is focused when adding a transaction.
- Stacked cards no longer hide each other's usage bar.
- Bills lists only people who still owe. Desktop People scrolls the list and the person separately.

### Database changes
- None.

### Configuration changes
- None.

### Breaking changes
- None.

### Upgrade instructions
- Merge the update pull request and let your host redeploy.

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

# Fynero

A private credit-card and savings tracker that you host yourself. It works as an app on your phone and your computer, shows exactly which bills are due and what other people owe you, and keeps your data in a database only you control.

<p align="center">
  <img src="docs/screenshots/tour-mobile.gif" alt="Fynero on a phone: Home, Cards, Bills, People, Analytics" width="260">
  &nbsp;&nbsp;
  <img src="docs/screenshots/tour-desktop.gif" alt="Fynero on a computer" width="640">
</p>

> All screenshots in this repository use invented sample data.

## What it does

- **Credit cards:** statement date, due date, billed and unbilled amounts and the usage bar are calculated from your transactions and each card's billing day, so there is nothing to keep in sync. Bill status is colour-coded (overdue, due in 1, 3 or 7 days, billed, unbilled, paid).
- **Savings accounts:** bank-style credits and debits, monthly statements with PDF, filters by date, category and type.
- **People:** tag the spends you make for friends or family, see what each person owes (billed and unbilled), record cash or bank repayments, and send a filtered PDF, image or WhatsApp message.
- **Reminders:** push notifications for upcoming and overdue bills at a time you choose, and an app-icon badge.
- **Analytics and calendar:** spend by category, month by month, and a calendar of due dates.
- **Look and feel:** 24 card looks, light and dark themes, phone layout and a desktop layout with keyboard shortcuts.
- **Safety:** encrypted backups, app lock (PIN, password or pattern), passkey and captcha sign-in.

## Screenshots

| Phone | | | | |
| --- | --- | --- | --- | --- |
| <img src="docs/screenshots/mobile-home.png" width="170"> | <img src="docs/screenshots/mobile-cards.png" width="170"> | <img src="docs/screenshots/mobile-bills.png" width="170"> | <img src="docs/screenshots/mobile-people.png" width="170"> | <img src="docs/screenshots/mobile-analytics.png" width="170"> |

| Desktop |
| --- |
| <img src="docs/screenshots/desktop-home.png" width="760"> |
| <img src="docs/screenshots/desktop-people.png" width="760"> |
| <img src="docs/screenshots/desktop-home-dark.png" width="760"> |

## Your data stays yours

- Only the **last 4 digits** of a card are ever stored. No full numbers, no CVV, no expiry.
- There is no company server and no analytics. You create your own free accounts (database, hosting, captcha) and the app runs under them.
- Every table is protected by row-level security, and public sign-ups are turned off in your own database.
- Public settings (database address, public keys) live in `public/config.js`. Secrets never go in this repository; `docs/SELF_HOSTING.md` shows where each value goes.

## Host it yourself

About 40 minutes, free tiers only. Follow [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md). In short: click **Use this template** to get a private copy, create a Supabase project and run one SQL file, paste two public values into `public/config.js`, and deploy on Vercel.

## Getting updates

Your copy checks for new releases every week and opens a pull request that you review and merge. Your own settings (`public/config.js`) are never touched. See [docs/UPDATING.md](docs/UPDATING.md). Release history: [CHANGELOG.md](CHANGELOG.md).

## Try it before you host it

A browser demo with sample data is planned. Until then, the tour above shows every main screen.

## For developers

```bash
npm ci          # Node 20.19 or newer
npm run dev
npm test
npm run build
```

Vite, React 19, TypeScript, Zustand, Supabase, Workbox. Start with [CLAUDE.md](CLAUDE.md) for the layout and the rules that must not be broken. The billing logic is in `src/lib/cycle.ts` and is covered by tests.

Using an AI coding agent? Give it this repository. It reads `CLAUDE.md` and the skills in `.claude/skills/`: `fynero-setup` walks you through hosting, `fynero-safety-check` checks your copy for leaked keys, `fynero-dev` helps change the code. The skills contain no personal data or keys.

Want to help? Read [CONTRIBUTING.md](CONTRIBUTING.md). How your data is protected: [docs/SECURITY_ARCHITECTURE.md](docs/SECURITY_ARCHITECTURE.md).

## Feedback wanted

Fynero started as one person's tool and is now public to learn from other people. The most useful things you can tell me:

- Which screen confused you in the first five minutes?
- Does the billing cycle (statement date, due date, billed and unbilled) match your bank? Which bank and card?
- Is the installable web app enough, or do you really need a native Windows or Android app?
- What is missing for you to use it every day?

Open an [issue](../../issues) (bug, idea or confusing screen) or start a [discussion](../../discussions).

## Not affiliated, not advice

Fynero is a personal tracking tool. It is not financial advice and it is not affiliated with any bank or card network. Bank names appear only as labels you choose.

## License

MIT. See [LICENSE](LICENSE).

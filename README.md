<div align="center">

<img src="public/icons/icon-512.png" alt="Fynero" width="96" height="96">

# Fynero

**Your credit cards and savings, tracked privately. Hosted by you, for you.**

Know which bill is due, what each card has billed, and who owes you money.<br>
No company server. No analytics. Your data lives in a database only you control.

[![CI](https://github.com/Devarajankp/fynero/actions/workflows/ci.yml/badge.svg)](https://github.com/Devarajankp/fynero/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/Devarajankp/fynero?label=release)](https://github.com/Devarajankp/fynero/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Free to host](https://img.shields.io/badge/hosting-free%20tiers-brightgreen)

[**Set it up with an AI guide**](#-set-it-up-with-an-ai-guide) &nbsp;·&nbsp; [Set it up by hand](#-set-it-up-by-hand) &nbsp;·&nbsp; [What it does](#-what-it-does) &nbsp;·&nbsp; [Your data](#-your-data-stays-yours) &nbsp;·&nbsp; [Updates](#-getting-updates)

<br>

### Just want to use it? [Open the offline app](https://devarajankp.github.io/fynero/) · [Android APK](https://github.com/Devarajankp/fynero/releases) · [Guide](docs/OFFLINE.md)

No account, no setup. Your data stays on your device.

<br>

<img src="docs/screenshots/tour-mobile.gif" alt="Fynero on a phone: Home, Cards, Bills, People, Analytics" width="250">
&nbsp;&nbsp;&nbsp;
<img src="docs/screenshots/tour-desktop.gif" alt="Fynero on a computer" width="620">

<sub>All screenshots in this repository use invented sample data.</sub>

</div>

---

## ✨ What it does

| | |
| --- | --- |
| 💳 **Credit cards** | Statement date, due date, billed and unbilled amounts and the usage bar are worked out from your transactions and each card's billing day. Nothing to keep in sync. Bills are colour-coded: overdue, due in 1, 3 or 7 days, billed, unbilled, paid. |
| 🏦 **Savings accounts** | Bank-style credits and debits, monthly statements as PDF, filters by date, category and type. |
| 👥 **People** | Tag spends you make for friends or family, see what each person owes (billed and unbilled), record cash or bank repayments, send a filtered PDF, image or WhatsApp message. |
| 🔔 **Reminders** | Push notifications for upcoming and overdue bills at a time you choose, plus an app-icon badge. |
| 📊 **Insights** | Spend by category, month by month, and a calendar of due dates. |
| 🎨 **Look and feel** | 24 card looks, light and dark themes, a phone layout and a desktop layout with keyboard shortcuts. |
| 🔐 **Safety** | Encrypted backups, app lock (PIN, password or pattern), passkey and captcha sign-in. |

<details>
<summary><b>See more screenshots</b></summary>

<br>

<p align="center">
  <img src="docs/screenshots/mobile-home.png" width="150">
  <img src="docs/screenshots/mobile-cards.png" width="150">
  <img src="docs/screenshots/mobile-bills.png" width="150">
  <img src="docs/screenshots/mobile-people.png" width="150">
  <img src="docs/screenshots/mobile-analytics.png" width="150">
</p>

<p align="center">
  <img src="docs/screenshots/desktop-home.png" width="720"><br><br>
  <img src="docs/screenshots/desktop-people.png" width="720"><br><br>
  <img src="docs/screenshots/desktop-home-dark.png" width="720">
</p>

</details>

---

## 🚀 Get your own Fynero

You do not need to know how to code. You create a few free accounts, and Fynero then runs under **your** accounts. About **40 minutes**, **no cost** on free tiers.

```mermaid
flowchart LR
    A["1. Use this template<br/>(your private copy)"] --> B["2. Supabase<br/>(your database)"]
    B --> C["3. Vercel<br/>(puts the app online)"]
    C --> D["4. Install it<br/>on your phone or PC"]
    B -.optional.-> E["Captcha, passkeys,<br/>push reminders"]
```

| Account | What it is for | Needed |
| --- | --- | --- |
| **GitHub** | Holds your private copy of the code | Yes |
| **Supabase** | Your database and sign-in | Yes |
| **Vercel** (or Netlify, Cloudflare Pages) | Puts the app online at a web address | Yes |
| **Cloudflare Turnstile** | Captcha on the sign-in page | Recommended |

Pick the way that suits you:

| | 🤖 **AI guide** (easiest) | 📖 **By hand** |
| --- | --- | --- |
| Best for | No technical background | People who like to follow a checklist |
| How | An AI assistant tells you each click, checks your work and asks before it does anything | You follow one written guide |
| You do | Create accounts and click Approve | Everything, from the guide |

---

## 🤖 Set it up with an AI guide

Copy one prompt below into your AI assistant. It will walk you through every step in plain words, one small step at a time. It cannot create accounts or pass captchas for you (nobody can do that on your behalf), so it tells you exactly where to click. Everything else it either does for you **after you say yes**, or shows you how to do.

**First, get your private copy** (30 seconds, the assistant needs this to exist):

1. Sign in to [GitHub](https://github.com/signup) (free).
2. Open **[Use this template → Create a new repository](https://github.com/Devarajankp/fynero/generate)**.
3. Name it anything, choose **Private**, and click **Create repository**.

Then pick your assistant:

<details open>
<summary><b>Option A: Claude (claude.ai or the Claude app)</b></summary>

<br>

Best if you have never used a terminal. Claude can use your **GitHub, Supabase and Vercel connectors** to look things up and make changes for you, and it asks before each action.

1. In Claude, open **Settings → Connectors** and connect **GitHub**, **Supabase** and **Vercel** (each is a normal "Sign in and allow" screen. You never paste a password or key). Connectors you skip are fine: Claude will give you the clicks for that part instead.
2. Start a new chat and paste this prompt:

```text
You are my patient setup guide for Fynero, a private credit-card and savings tracker that I will host myself.
Open https://github.com/Devarajankp/fynero and read README.md, docs/SELF_HOSTING.md and docs/UPDATING.md first. Follow docs/SELF_HOSTING.md as the source of truth.

About me: I have no technical background. Explain everything in plain words, one small step at a time, with a tiny example when something is new. Wait for me to say "done" before the next step. After each step tell me what I should see so I know it worked.

My private copy of Fynero is at: <PASTE THE ADDRESS OF YOUR NEW PRIVATE REPOSITORY HERE>

Start by asking which accounts I already have (GitHub, Supabase, Vercel, Cloudflare) and which connectors you can use here. Then guide me through, in this order:
1. Create my Supabase project (I do the clicks, you tell me where).
2. Create the database by running supabase/01_schema.sql, create my own login user, then turn public sign-ups off.
3. Put my two public values (Supabase URL and publishable key) into public/config.js in my copy.
4. Put the app online on Vercel from my private copy.
5. Install it on my phone and computer.
6. Optional, one at a time and only if I want them: captcha, passkeys, push reminders.
7. Finish with a read-only safety check and a record of my setup that contains no secrets.

Rules you must follow:
- You cannot create accounts or pass captchas. Tell me exactly where to click and I will do those parts.
- Ask my permission before EVERY action that changes something (running SQL, editing a file, creating or changing a project). Say what you will do, why, and what it affects, then wait for a clear yes. Reading and checking never needs asking.
- Before running any SQL, show me the exact SQL first. Never run SQL that deletes or changes existing data. If my database already has data, stop and ask me.
- NEVER ask me to paste a password, secret key, service_role key, database password, CRON_SECRET, push private key or captcha secret into this chat. If I paste one by accident, tell me at once that I must rotate it and show me how.
- Public values (Supabase URL, publishable/anon key, captcha site key, push public key) are safe and go in public/config.js. Secrets go only in the Supabase dashboard. Use the public/secret table in docs/SELF_HOSTING.md.
- Never put anything secret in any file in my repository.
- Keep my repository Private.
- If a connector is missing or an action is not allowed, do not work around it. Tell me what is missing and give me the manual clicks instead.
- If something fails, ask for the exact message or a screenshot with secrets covered, and use the troubleshooting section of docs/SELF_HOSTING.md first.
- Be honest about anything you could not check (for example my real phone or real push delivery).
```

</details>

<details>
<summary><b>Option B: An AI assistant on your computer (Claude Code, Codex, Cursor and similar)</b></summary>

<br>

Best if you already have one of these tools. It can read the project's built-in skills (`.claude/skills/`, `AGENTS.md`, `CLAUDE.md`) and edit files in your copy directly.

1. Open a terminal or the tool's chat, and clone your private copy (the tool can do this for you: "clone my repository at ..." and sign in to GitHub when asked).
2. Open that folder in the tool, then paste:

```text
You are my patient setup guide for Fynero. This folder is my private copy of the project.
Read AGENTS.md (or CLAUDE.md), then follow the skill in .claude/skills/fynero-setup/SKILL.md and use docs/SELF_HOSTING.md as the source of truth.

I have no technical background. Explain in plain words, one small step at a time, and wait for me to say "done" before moving on. Start by asking which accounts I already have (GitHub, Supabase, Vercel, Cloudflare).

Rules you must follow:
- You cannot create accounts or pass captchas. Tell me exactly where to click and I will do those parts.
- Ask my permission before EVERY command, file change or tool call that changes something. Say what it does and why, then wait for a clear yes. Reading files and read-only checks need no asking.
- Show me the exact SQL before anything runs against my database. Never run SQL that deletes or changes existing data.
- NEVER ask me to paste a password, secret key, service_role key, database password, CRON_SECRET, push private key or captcha secret into this chat. If I do by accident, tell me to rotate it and show me how.
- Public values go in public/config.js. Secrets go only in the Supabase dashboard. Never write a secret into any file in this folder.
- Keep my GitHub repository Private.
- Use the connected Supabase, Vercel and GitHub tools if they are available. If they are not, give me the manual clicks.
- When setup is done, run the fynero-safety-check skill (read-only) and help me fill in the "Keep a record of your setup" table without secrets.
```

</details>

<details>
<summary><b>Option C: Any other chat assistant (ChatGPT, Gemini and others)</b></summary>

<br>

Use the Option A prompt. Without connectors the assistant cannot touch your accounts, so it will simply tell you each click. You do all of them, and it reads `docs/SELF_HOSTING.md` from GitHub to stay accurate. If it cannot open the link, paste the text of [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md) into the chat after the prompt.

</details>

> **Safety promise built into the prompts:** the assistant asks before it acts, shows SQL before it runs, never asks for secrets, and keeps your repository private. If an assistant ever asks you to paste a secret key, stop, say no, and use the manual guide instead.

---

## 📖 Set it up by hand

Prefer a checklist? Follow **[docs/SELF_HOSTING.md](docs/SELF_HOSTING.md)**. In short:

1. Click **Use this template** and create a **private** repository.
2. Create a Supabase project and run one SQL file (`supabase/01_schema.sql`).
3. Paste two public values into `public/config.js`.
4. Deploy on Vercel from your private repository.
5. Open the web address and install it on your phone or computer.

Every step has what you should see afterwards, and the guide ends with a troubleshooting table and what to do if a key ever leaks.

---

## 🔒 Your data stays yours

- Only the **last 4 digits** of a card are ever stored. No full numbers, no CVV, no expiry.
- **No company server and no analytics.** You create your own free accounts and the app runs under them. Nobody else, including the author, can see your data.
- Every table is protected by **row-level security**, enforced by the database and not only by the app. The guide has you turn public sign-ups off in your own database once your account exists.
- **Public settings** (database address, public keys) live in `public/config.js`. **Secrets never go in this repository.** [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md) shows where each value goes.
- Backups are encrypted with a passphrase only you know.

How it all fits together: [docs/SECURITY_ARCHITECTURE.md](docs/SECURITY_ARCHITECTURE.md).

---

## 🔄 Getting updates

Your copy checks for new releases every week and opens a **pull request** in your own repository with the release notes and any warnings. You read it, press **Merge**, and Vercel rebuilds. Your own settings (`public/config.js`) are never touched, and nothing changes until you merge.

[docs/UPDATING.md](docs/UPDATING.md) &nbsp;·&nbsp; [CHANGELOG.md](CHANGELOG.md) &nbsp;·&nbsp; [Releases](https://github.com/Devarajankp/fynero/releases)

---

## ❓ Questions people ask

<details>
<summary><b>Do I need to know how to code?</b></summary>

No. Use the AI guide or the written guide. Both tell you which button to click.
</details>

<details>
<summary><b>What does it cost?</b></summary>

Nothing on the free tiers of GitHub, Supabase and Vercel. Your AI assistant may have its own plan limits.
</details>

<details>
<summary><b>Does it work on an iPhone, Android and Windows?</b></summary>

Yes, as an installable web app (PWA): **Share → Add to Home Screen** on iPhone, **Install app** in Chrome or Edge on Android, Windows and Mac. A native app is not planned until people say the web app is not enough.
</details>

<details>
<summary><b>Why "Use this template" and not "Fork"?</b></summary>

A template copy can be **private**; a fork of a public project is public. Updates still reach you, as a weekly pull request. Details in [docs/UPDATING.md](docs/UPDATING.md#fork-or-template).
</details>

<details>
<summary><b>Is it safe to let an AI do this?</b></summary>

The prompts make the assistant ask before every change, show SQL before it runs, and never request secrets. You can also do everything by hand. Even so, you stay in charge: read what it proposes, and say no if you are unsure.
</details>

<details>
<summary><b>I think I leaked a key. What now?</b></summary>

Rotate it (create a new one and delete the old one). The steps are in [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md) under **If a key ever leaks**, and the `fynero-safety-check` skill can scan your copy.
</details>

---

## 🛠️ For developers

```bash
npm ci          # Node 20.19 or newer
npm run dev
npm test
npm run build
```

Vite, React 19, TypeScript, Zustand, Supabase, Workbox. Start with [CLAUDE.md](CLAUDE.md) for the layout and the rules that must not be broken. The billing logic is in `src/lib/cycle.ts` and is covered by tests.

AI coding agents read `CLAUDE.md` / `AGENTS.md` and the skills in `.claude/skills/`: `fynero-setup` (hosting guide), `fynero-safety-check` (read-only leak check) and `fynero-dev` (changing the code). They contain no personal data or keys.

Want to help? Read [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Maintainers: [docs/RELEASING.md](docs/RELEASING.md).

## 💬 Feedback wanted

Fynero started as one person's tool and is now public to learn from other people. The most useful things you can tell me:

- Which screen confused you in the first five minutes?
- Does the billing cycle (statement date, due date, billed and unbilled) match your bank? Which bank and card?
- Is the installable web app enough, or do you really need a native Windows or Android app?
- What is missing for you to use it every day?

Open an [issue](../../issues) or start a [discussion](../../discussions).

---

<div align="center">

<sub>Fynero is a personal tracking tool. It is not financial advice and not affiliated with any bank or card network. Bank names appear only as labels you choose.<br>MIT licensed. See <a href="LICENSE">LICENSE</a>.</sub>

</div>

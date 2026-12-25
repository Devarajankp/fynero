# Getting Fynero updates

Short version: once a week your copy looks for a new Fynero release. If there is one, it opens a **pull request** in **your** repository. You read it, merge it, and Vercel rebuilds. Nothing changes until you press merge.

## Fork or template?

| | Use this template (recommended) | Fork |
| --- | --- | --- |
| Can be private | **Yes** | No. A fork of a public repo stays public |
| Starts with | A clean copy, no history | The full history, linked to the original |
| Bug fixes and new features | Arrive as a weekly pull request (this guide) | You press **Sync fork** and fix conflicts yourself |
| Your `config.js` | Stays yours; updates never touch it | Changes to it can clash with every update |
| Best for | Using the app for your own money | Changing the code and sending improvements back |

If you use the app, choose **template**. A public fork would put your Supabase address and settings where anyone can see them. Your keys are not secret by design, but there is no reason to publish them.

## Turn updates on (one time, 2 minutes)

1. In your repository open **Settings → Actions → General**.
2. Under **Workflow permissions** choose **Read and write permissions** and tick **Allow GitHub Actions to create and approve pull requests**. Save.
3. Open the **Actions** tab, click **Check for Fynero updates**, then **Run workflow**. It says "Up to date" if you have the newest release.

The file `.fynero-version` in your repository records which release your copy is on. Leave it alone; updates change it for you. The same number shows in the app under **Settings → About**.

## What an update pull request contains

- A summary: updated, added, removed and merged files.
- The release notes. A box at the top warns about **breaking changes**, **database changes** and **new settings**.
- Files that **need you**, if you changed the same lines as the release did. Your version is kept; apply the upstream change by hand (the PR links the comparison).

## How your own edits are protected

For every file the update compares three versions: the release you had, the new release, and your copy.

| What happened | Result |
| --- | --- |
| Release did not change the file | Left alone |
| You did not change it | Updated |
| You both changed it, in different places | Merged |
| You both changed the same lines | **Your file is kept** and listed for you |
| `public/config.js`, `.env` files | Never touched |
| `.github/workflows/*` | Only reported. GitHub does not allow automatic edits to workflow files, so copy them by hand if you want them |
| Paths you list in `.fynero-sync-ignore` | Never touched |

## Merging an update

1. Open the pull request and read the top boxes.
2. **Back up first:** Settings → Your data → Backup.
3. If it says **Database files changed**, open Supabase → SQL Editor and run the new `supabase/01_schema.sql` once. It is written to be safe on an existing database.
4. If it says **public/config.js has a new setting**, open the upstream `public/config.js` and copy the new line into yours.
5. Check the Vercel preview link on the pull request. If it opens and you can sign in, press **Merge**.
6. If something looks wrong, close the pull request. Your app is unchanged.

Not happy with an update later? On Vercel, open **Deployments** and promote the previous one.

## If the weekly check says it cannot open the pull request

The error names the setting in step 2 above. Turn it on and run the workflow again. If a branch named `fynero-update/vX.Y.Z` already exists, an update is already waiting. Merge or delete it.

## What the update check can and cannot see

It reads the public Fynero releases and your own repository. It uses the temporary token GitHub gives every workflow run, and it has no access to your Supabase, Vercel or any other account. The author of Fynero cannot see your repository or your data.

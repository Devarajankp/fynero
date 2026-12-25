#!/usr/bin/env node
/**
 * Fynero upstream sync.
 *
 * Runs inside YOUR copy of Fynero (made with "Use this template"), usually from
 * .github/workflows/upstream-update.yml. It compares the release you have
 * (.fynero-version) with the newest release of the original repository, and
 * prepares a branch with the changes. A pull request is then opened for you to review.
 * Nothing is ever merged for you.
 *
 * How it decides, file by file (a 3-way compare: old release, new release, your copy):
 *   - upstream did not change the file ........ left alone
 *   - you did not change the file ............. updated to the new release
 *   - you and upstream both changed it ......... merged if the edits do not overlap,
 *                                                otherwise YOUR file is kept and it is listed as a conflict
 *   - protected files (public/config.js, .env*, .github/workflows/*, paths in .fynero-sync-ignore)
 *                                              are never touched; workflow changes are only reported
 *
 * Environment: GITHUB_TOKEN, GITHUB_REPOSITORY (set by Actions), UPSTREAM_REPO (default Devarajankp/fynero).
 * For tests: UPSTREAM_URL, LATEST_TAG, RELEASE_NOTES, DRY_RUN=1.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, mkdirSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const git = (args, opts = {}) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts });
const gitBuf = (args, opts = {}) => execFileSync('git', args, { maxBuffer: 256 * 1024 * 1024, ...opts });

export const parseVersion = (v) => String(v).trim().replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
export const isNewer = (a, b) => {
  const x = parseVersion(a), y = parseVersion(b);
  for (let i = 0; i < 3; i++) { if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); }
  return false;
};

const ALWAYS_PROTECTED = ['public/config.js', '.fynero-version', '.fynero-sync-ignore'];
export const isProtected = (path, extra = []) =>
  ALWAYS_PROTECTED.includes(path) || /(^|\/)\.env($|\.)/.test(path) ||
  extra.some((e) => (e.endsWith('/') ? path.startsWith(e) : path === e));
export const isWorkflow = (path) => path.startsWith('.github/workflows/');

/** blob ids of every file in a tree: { path: blobId } */
const tree = (cwd, ref) => {
  const out = {};
  for (const line of git(['ls-tree', '-r', '-z', ref], { cwd }).split('\0').filter(Boolean)) {
    const [meta, path] = line.split('\t');
    const [mode, , id] = meta.split(' ');
    if (mode !== '160000') out[path] = id;
  }
  return out;
};

/**
 * Pure planning step. `read(id)` returns the bytes of a blob in the upstream scratch repo,
 * `readLocal(path)` the bytes of your file. Returns what would change.
 */
export function plan({ oldT, newT, localT, ignore, read, readLocal, mergeText }) {
  const res = { updated: [], added: [], removed: [], merged: [], conflicts: [], workflows: [], writes: {}, deletes: [] };
  const paths = new Set([...Object.keys(oldT), ...Object.keys(newT)]);
  for (const p of [...paths].sort()) {
    const o = oldT[p], n = newT[p], l = localT[p];
    if (o === n) continue;                      // upstream did not change it
    if (isProtected(p, ignore)) continue;
    if (isWorkflow(p)) { res.workflows.push(p); continue; }
    if (l === n) continue;                      // you already have exactly this
    if (l === o) {                              // you never changed it: take upstream
      if (n === undefined) { res.deletes.push(p); res.removed.push(p); }
      else { res.writes[p] = read(n); (o === undefined ? res.added : res.updated).push(p); }
      continue;
    }
    if (n === undefined || o === undefined || l === undefined) { res.conflicts.push({ path: p, why: l === undefined ? 'you deleted it, upstream changed it' : n === undefined ? 'upstream deleted it, you changed it' : 'you and upstream both added it' }); continue; }
    const merged = mergeText(read(o), readLocal(p), read(n));
    if (merged === null) res.conflicts.push({ path: p, why: 'both sides changed the same lines' });
    else { res.writes[p] = merged; res.merged.push(p); }
  }
  return res;
}

/** git merge-file does the line-level 3-way merge. Returns null on overlap or binary data. */
export function mergeText(base, mine, theirs) {
  if ([base, mine, theirs].some((b) => b.includes(0))) return null;
  const dir = mkdtempSync(join(tmpdir(), 'fynero-merge-'));
  try {
    const [a, b, c] = ['mine', 'base', 'theirs'].map((n) => join(dir, n));
    writeFileSync(a, mine); writeFileSync(b, base); writeFileSync(c, theirs);
    try { git(['merge-file', '-p', a, b, c]); } catch (e) { if (e.status > 0 && e.status < 128) return null; throw e; }
    return Buffer.from(git(['merge-file', '-p', a, b, c]), 'utf8');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const api = async (path, token) => {
  const r = await fetch(`https://api.github.com${path}`, { headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  if (!r.ok) throw new Error(`GitHub API ${path} answered ${r.status}`);
  return r.json();
};

export function buildBody({ from, to, res, notes, upstream, schemaChanged, configChanged }) {
  const list = (title, arr) => (arr.length ? `\n**${title} (${arr.length})**\n${arr.map((f) => `- \`${f}\``).join('\n')}\n` : '');
  const major = parseVersion(to)[0] > parseVersion(from)[0];
  const breaking = major || /breaking/i.test(notes);
  return [
    `Fynero **v${from} → v${to}**. Opened automatically. Nothing is merged until you do it.`,
    breaking ? '\n> ⚠️ **This release may contain breaking changes.** Read the release notes below before merging.\n' : '',
    schemaChanged ? '\n> 🗄️ **Database files changed.** After merging, open the Supabase SQL Editor and run the new `supabase/01_schema.sql` once. It is safe to run again on an existing database.\n' : '',
    configChanged ? '\n> ⚙️ **`public/config.js` has a new or changed setting upstream.** Your own `config.js` was not touched. Compare it with the upstream file and copy over anything new by hand.\n' : '',
    res.conflicts.length ? `\n> ✋ **${res.conflicts.length} file(s) need you.** Your version was kept. Open each one and apply the upstream change by hand (compare: https://github.com/${upstream}/compare/v${from}...v${to}).\n${res.conflicts.map((c) => `> - \`${c.path}\` (${c.why})`).join('\n')}\n` : '',
    res.workflows.length ? `\n> 🔧 **Workflow files changed upstream.** GitHub does not let an automatic update edit \`.github/workflows\`. Copy these by hand if you want them:\n${res.workflows.map((f) => `> - \`${f}\``).join('\n')}\n` : '',
    list('Updated', res.updated), list('Added', res.added), list('Removed', res.removed), list('Merged with your own edits', res.merged),
    `\n## Release notes\n\n${notes || `See https://github.com/${upstream}/releases/tag/v${to}`}\n`,
    `\n---\nYour \`public/config.js\`, \`.env\` files and anything in \`.fynero-sync-ignore\` are never changed by updates. Full guide: \`docs/UPDATING.md\`.`
  ].join('');
}

async function main() {
  const upstream = process.env.UPSTREAM_REPO || 'Devarajankp/fynero';
  const url = process.env.UPSTREAM_URL || `https://github.com/${upstream}.git`;
  const token = process.env.GITHUB_TOKEN, repo = process.env.GITHUB_REPOSITORY, dry = process.env.DRY_RUN === '1';
  const out = (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);

  if (repo && repo.toLowerCase() === upstream.toLowerCase()) { console.log('This is the original repository. Nothing to update.'); return; }
  if (!existsSync('.fynero-version')) throw new Error('.fynero-version is missing. It records which release your copy started from (see docs/UPDATING.md).');
  const from = readFileSync('.fynero-version', 'utf8').trim().replace(/^v/i, '');

  let release = null;
  if (process.env.LATEST_TAG) release = { tag_name: process.env.LATEST_TAG, body: process.env.RELEASE_NOTES ?? '' };
  else { release = await api(`/repos/${upstream}/releases/latest`, token); }
  const to = release.tag_name.replace(/^v/i, '');
  if (!isNewer(to, from)) { console.log(`Up to date (v${from}).`); out('updated', 'false'); return; }
  console.log(`Update available: v${from} -> v${to}`);

  const branch = `fynero-update/v${to}`;
  if (!dry) {
    const remote = git(['ls-remote', '--heads', 'origin', branch]).trim();
    if (remote) { console.log(`Branch ${branch} already exists, so its pull request is already open. Delete the branch to run again.`); out('updated', 'false'); return; }
  }

  const scratch = mkdtempSync(join(tmpdir(), 'fynero-up-'));
  try {
    git(['init', '-q'], { cwd: scratch });
    // Tag names are matched ignoring V/v, so a release tagged "V1.0.0" still works.
    const tagNames = git(['ls-remote', '--tags', '--refs', url], { cwd: scratch }).split('\n').map((l) => l.split('\t')[1]?.replace('refs/tags/', '')).filter(Boolean);
    const tagFor = (ver) => { const t = tagNames.find((n) => n.toLowerCase() === `v${ver}`); if (!t) throw new Error(`The original repository has no release tag for v${ver}.`); return t; };
    const [oldTag, newTag] = [tagFor(from), tagFor(to)];
    for (const t of [oldTag, newTag]) git(['fetch', '-q', '--depth=1', url, `refs/tags/${t}:refs/tags/${t}`], { cwd: scratch });
    const oldT = tree(scratch, oldTag), newT = tree(scratch, newTag);
    const localT = tree('.', 'HEAD');
    const ignore = existsSync('.fynero-sync-ignore') ? readFileSync('.fynero-sync-ignore', 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#')) : [];
    const res = plan({
      oldT, newT, localT, ignore, mergeText,
      read: (id) => gitBuf(['cat-file', 'blob', id], { cwd: scratch }),
      readLocal: (p) => readFileSync(p)
    });
    const touched = (re) => Object.keys({ ...oldT, ...newT }).some((p) => re.test(p) && oldT[p] !== newT[p]);
    const schemaChanged = touched(/^supabase\//), configChanged = touched(/^public\/config\.js$/);

    for (const [p, data] of Object.entries(res.writes)) { mkdirSync(dirname(p) || '.', { recursive: true }); writeFileSync(p, data); }
    for (const p of res.deletes) rmSync(p, { force: true });
    writeFileSync('.fynero-version', `${to}\n`);

    const body = buildBody({ from, to, res, notes: release.body ?? '', upstream, schemaChanged, configChanged });
    writeFileSync(process.env.PR_BODY_FILE || join(tmpdir(), 'fynero-pr-body.md'), body);
    console.log(`updated ${res.updated.length}, added ${res.added.length}, removed ${res.removed.length}, merged ${res.merged.length}, conflicts ${res.conflicts.length}, workflows ${res.workflows.length}`);
    if (dry) { console.log('DRY_RUN: not committing.'); return; }

    git(['config', 'user.name', 'fynero-update[bot]']); git(['config', 'user.email', 'fynero-update@users.noreply.github.com']);
    git(['checkout', '-q', '-b', branch]); git(['add', '-A']);
    git(['commit', '-q', '-m', `Update Fynero to v${to}`]);
    git(['push', '-q', 'origin', branch]);
    const base = process.env.BASE_BRANCH || (await api(`/repos/${repo}`, token)).default_branch;
    const r = await fetch(`https://api.github.com/repos/${repo}/pulls`, { method: 'POST', headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}` }, body: JSON.stringify({ title: `Update Fynero to v${to}`, head: branch, base, body }) });
    if (!r.ok) throw new Error(`Could not open the pull request (${r.status}). Check Settings > Actions > General > "Allow GitHub Actions to create and approve pull requests". ${await r.text()}`);
    console.log(`Opened ${(await r.json()).html_url}`);
    out('updated', 'true');
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e.message); process.exit(1); });

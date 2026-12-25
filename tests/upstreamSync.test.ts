import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
// @ts-expect-error plain JS module
import { isNewer, isProtected, plan, mergeText } from '../scripts/upstream-sync.mjs';

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8' });
const put = (root: string, files: Record<string, string | null>) => {
  for (const [p, c] of Object.entries(files)) {
    const f = join(root, p);
    if (c === null) { rmSync(f, { force: true }); continue; }
    mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, c);
  }
};
const lines = (n: number, edit: Record<number, string> = {}) => Array.from({ length: n }, (_, i) => edit[i] ?? `line ${i}`).join('\n') + '\n';

describe('versions and protected paths', () => {
  it('compares semantic versions', () => {
    expect(isNewer('v1.10.0', '1.9.9')).toBe(true);
    expect(isNewer('1.0.0', '1.0.0')).toBe(false);
    expect(isNewer('2.0.0', '10.0.0')).toBe(false);
  });
  it('never touches config, env files or ignored paths', () => {
    expect(isProtected('public/config.js')).toBe(true);
    expect(isProtected('.env.local')).toBe(true);
    expect(isProtected('src/lib/env.ts')).toBe(false);
    expect(isProtected('src/mine/a.ts', ['src/mine/'])).toBe(true);
  });
});

describe('end to end on throwaway repos', () => {
  it('updates untouched files, merges separate edits, keeps conflicts and protected files', () => {
    const root = mkdtempSync(join(tmpdir(), 'fynero-t-'));
    const up = join(root, 'up'), mine = join(root, 'mine'), body = join(root, 'body.md');
    mkdirSync(up); sh(up, 'init', '-q', '-b', 'main');
    put(up, { '.fynero-version': '1.0.0\n', 'public/config.js': '// empty\n', 'a.txt': lines(20), 'b.txt': lines(20), 'c.txt': lines(5), 'gone.txt': 'x\n', '.github/workflows/ci.yml': 'v1\n', 'supabase/01_schema.sql': '-- 1\n' });
    sh(up, 'add', '-A'); sh(up, 'commit', '-qm', 'v1'); sh(up, 'tag', 'v1.0.0');
    // your copy starts from v1.0.0
    execFileSync('git', ['clone', '-q', up, mine]);
    put(mine, { 'public/config.js': 'window.X = { url: "https://mine.supabase.co" };\n', 'b.txt': lines(20, { 0: 'MINE top' }), 'c.txt': lines(5, { 2: 'MINE c' }) });
    sh(mine, 'add', '-A'); sh(mine, 'commit', '-qm', 'my edits');
    // upstream releases 1.1.0
    put(up, { '.fynero-version': '1.1.0\n', 'public/config.js': '// new setting\n', 'a.txt': lines(20, { 5: 'NEW a' }), 'b.txt': lines(20, { 19: 'NEW end' }), 'c.txt': lines(5, { 2: 'THEIRS c' }), 'gone.txt': null, 'new.txt': 'hi\n', '.github/workflows/ci.yml': 'v2\n', 'supabase/01_schema.sql': '-- 2\n' });
    sh(up, 'add', '-A'); sh(up, 'commit', '-qm', 'v1.1'); sh(up, 'tag', 'v1.1.0');

    const env = { ...process.env, UPSTREAM_URL: up, LATEST_TAG: 'v1.1.0', RELEASE_NOTES: 'Breaking: none really', DRY_RUN: '1', PR_BODY_FILE: body, GITHUB_REPOSITORY: 'someone/their-copy' };
    const out = execFileSync('node', [join(process.cwd(), 'scripts/upstream-sync.mjs')], { cwd: mine, env, encoding: 'utf8' });
    expect(out).toContain('v1.0.0 -> v1.1.0');

    const read = (p: string) => readFileSync(join(mine, p), 'utf8');
    expect(read('a.txt')).toContain('NEW a');                       // untouched locally: updated
    expect(read('b.txt')).toContain('MINE top');                    // merged: both edits present
    expect(read('b.txt')).toContain('NEW end');
    expect(read('c.txt')).toContain('MINE c');                      // conflict: yours kept
    expect(read('c.txt')).not.toContain('THEIRS c');
    expect(existsSync(join(mine, 'gone.txt'))).toBe(false);         // removed upstream, untouched locally
    expect(read('new.txt')).toBe('hi\n');
    expect(read('public/config.js')).toContain('mine.supabase.co'); // never overwritten
    expect(read('.github/workflows/ci.yml')).toBe('v1\n');          // workflows only reported
    expect(read('.fynero-version').trim()).toBe('1.1.0');
    const pr = readFileSync(body, 'utf8');
    expect(pr).toContain('c.txt'); expect(pr).toContain('Database files changed'); expect(pr).toContain('config.js'); expect(pr).toContain('ci.yml'); expect(pr).toContain('breaking');
    rmSync(root, { recursive: true, force: true });
  });

  it('reports nothing to do when already current', () => {
    const root = mkdtempSync(join(tmpdir(), 'fynero-t-'));
    writeFileSync(join(root, '.fynero-version'), '1.2.0\n');
    const out = execFileSync('node', [join(process.cwd(), 'scripts/upstream-sync.mjs')], { cwd: root, env: { ...process.env, LATEST_TAG: 'v1.2.0', DRY_RUN: '1', GITHUB_REPOSITORY: 'a/b' }, encoding: 'utf8' });
    expect(out).toContain('Up to date');
    expect(typeof mergeText).toBe('function'); expect(typeof plan).toBe('function');
    rmSync(root, { recursive: true, force: true });
  });
});

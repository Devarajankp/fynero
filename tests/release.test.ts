import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('release bookkeeping', () => {
  const version = JSON.parse(read('package.json')).version as string;
  it('keeps package.json and .fynero-version equal', () => {
    expect(read('.fynero-version').trim()).toBe(version);
  });
  it('is a plain x.y.z version', () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  });
  it('has a changelog section for the current version', () => {
    expect(read('CHANGELOG.md')).toMatch(new RegExp(`^## \\[${version.replace(/\./g, '\\.')}\\]`, 'm'));
  });
});

import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// A dependency override once left the file matcher finding nothing, so the app saved no files for offline use.
describe('offline file list', () => {
  it('can match the app files the service worker saves', () => {
    const { globSync } = require(require.resolve('glob', { paths: [require.resolve('workbox-build')] }));
    expect(globSync('**/*.{ts,tsx,css}', { cwd: 'src' }).length).toBeGreaterThan(20);
  });
});

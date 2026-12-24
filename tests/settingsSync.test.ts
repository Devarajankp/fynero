import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/data/types';
import { layerPending, pickKeys } from '../src/lib/settingsSync';

describe('settings sync helpers', () => {
  it('pickKeys returns only the named keys', () => {
    const s = { ...DEFAULT_SETTINGS, displayName: 'ALEX MORGAN', hideAmounts: true };
    expect(pickKeys(s, ['hideAmounts'])).toEqual({ hideAmounts: true });
  });

  it('layerPending keeps the server profile and lays this device\'s changes on top', () => {
    const server = { ...DEFAULT_SETTINGS, displayName: 'ALEX MORGAN', lock: { enabled: true, minutes: 1 } };
    const local = { ...DEFAULT_SETTINGS, hideAmounts: true }; // a fresh install: defaults + one tap
    const out = layerPending(server, local, new Set(['hideAmounts']));
    expect(out.displayName).toBe('ALEX MORGAN');
    expect(out.lock.enabled).toBe(true);
    expect(out.hideAmounts).toBe(true);
  });

  it('layerPending with nothing pending is exactly the server copy', () => {
    const server = { ...DEFAULT_SETTINGS, displayName: 'X' };
    expect(layerPending(server, { ...DEFAULT_SETTINGS }, new Set())).toEqual(server);
  });
});

// ---- cloudRepo.patchSettings against a fake Supabase ----
type Row = { user_id: string; settings: Record<string, unknown> } | null;
const db: { row: Row; calls: string[] } = { row: null, calls: [] };

vi.mock('../src/lib/supabase', () => {
  const table = () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.row, error: null }) }) }),
    upsert: async (v: { user_id: string; settings: Record<string, unknown> }, o: { ignoreDuplicates?: boolean }) => {
      db.calls.push(o?.ignoreDuplicates ? 'insert-ignore' : 'upsert');
      if (!(o?.ignoreDuplicates && db.row)) db.row = { user_id: v.user_id, settings: v.settings };
      return { error: null };
    },
    update: (v: { settings: Record<string, unknown> }) => ({
      eq: async () => { db.calls.push('update'); if (db.row) db.row = { ...db.row, settings: v.settings }; return { error: null }; }
    })
  });
  return { cloudConfigured: true, sb: { auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) }, from: table } };
});

describe('cloudRepo.patchSettings', () => {
  beforeEach(() => { db.row = null; db.calls = []; });

  it('changes only the patched keys and keeps the rest of the saved profile', async () => {
    const { cloudRepo } = await import('../src/data/repo');
    db.row = { user_id: 'u1', settings: { displayName: 'ALEX MORGAN', limitGroups: [{ id: 'g' }], hideAmounts: false } };
    await cloudRepo.patchSettings({ hideAmounts: true }, { ...DEFAULT_SETTINGS, hideAmounts: true });
    expect(db.row?.settings).toEqual({ displayName: 'ALEX MORGAN', limitGroups: [{ id: 'g' }], hideAmounts: true });
    expect(db.calls).toEqual(['update']);
  });

  it('creates the profile for a new account without ever replacing an existing one', async () => {
    const { cloudRepo } = await import('../src/data/repo');
    await cloudRepo.patchSettings({}, { ...DEFAULT_SETTINGS, displayName: 'New' });
    expect(db.row?.settings.displayName).toBe('New');
    expect(db.calls).toEqual(['insert-ignore']);
  });
});

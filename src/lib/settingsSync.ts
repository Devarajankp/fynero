import type { Settings } from '../data/types';

/** just the named settings keys, e.g. the ones changed on this device */
export function pickKeys(s: Settings, keys: Iterable<keyof Settings>): Partial<Settings> {
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = s[k];
  return out as Partial<Settings>;
}

/**
 * The profile the server sent, with anything changed on this device before the answer arrived laid on top.
 * Used so a slow first load can neither hide a change nor be overwritten by one.
 */
export function layerPending(server: Settings, local: Settings, pending: ReadonlySet<keyof Settings>): Settings {
  return { ...server, ...pickKeys(local, pending) };
}

import { describe, expect, it } from 'vitest';
import { fxAllowed } from '../src/lib/fx';
import { DEFAULT_SETTINGS } from '../src/data/types';
import { mergeSettings } from '../src/data/store';

describe('light effects switch', () => {
  it('is on by default, also for settings saved before it existed', () => {
    expect(DEFAULT_SETTINGS.fx).toBe(true);
    expect(mergeSettings({ hideAmounts: true }).fx).toBe(true);
    expect(mergeSettings({ fx: false }).fx).toBe(false);
  });
  it('always gives way to reduce motion, in the app or on the phone', () => {
    expect(fxAllowed({ fx: true, reduceMotion: false }, false)).toBe(true);
    expect(fxAllowed({ fx: true, reduceMotion: true }, false)).toBe(false);
    expect(fxAllowed({ fx: true, reduceMotion: false }, true)).toBe(false);
    expect(fxAllowed({ fx: false, reduceMotion: false }, false)).toBe(false);
  });
});

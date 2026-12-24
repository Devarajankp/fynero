import { describe, expect, it } from 'vitest';
import { matchPerson } from '../src/lib/names';
import { suggestTheme } from '../src/lib/bankThemes';

const people = [
  { id: 'p1', name: 'Priya' }, { id: 'p2', name: 'Alex Morgan' }, { id: 'p3', name: 'Nora' }, { id: 'p4', name: 'Jo' }
] as never[];

describe('names in descriptions', () => {
  it('finds a whole-word name, any case', () => {
    expect(matchPerson('Zomato dinner for priya', people)?.id).toBe('p1');
    expect(matchPerson('PRIYA - petrol', people)?.id).toBe('p1');
  });
  it('does not match inside another word', () => {
    expect(matchPerson('Harissa wrap', people)).toBeUndefined();
    expect(matchPerson('Hariharan travel', people)).toBeUndefined();
  });
  it('handles two-word names and ignores names under 3 letters', () => {
    expect(matchPerson('alex  morgan recharge', people)?.id).toBe('p2');
    expect(matchPerson('Jo lunch', people)).toBeUndefined();
  });
  it('the earliest name in the text wins', () => {
    expect(matchPerson('Nora and Priya movie', people)?.id).toBe('p3');
  });
  it('returns nothing for no match or empty text', () => {
    expect(matchPerson('Amazon order', people)).toBeUndefined();
    expect(matchPerson('', people)).toBeUndefined();
  });
});

describe('bank colour presets', () => {
  it('knows common Indian banks and returns a hex colour', () => {
    const h = suggestTheme('HDFC Bank', 'Millennia');
    expect(h?.hex).toMatch(/^#[0-9a-f]{6}$/i);
    expect(suggestTheme('Federal Bank', 'Scapia')?.hex).toMatch(/^#/);
  });
  it('returns null for an unknown bank', () => {
    expect(suggestTheme('Zzyzx Credit Union', '')).toBeNull();
  });
});

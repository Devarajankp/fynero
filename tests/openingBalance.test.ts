import { describe, expect, it } from 'vitest';
import { openingPatch, parseOpening } from '../src/lib/openingBalance';

describe('earlier balance of a card', () => {
  it('a new card takes whatever was typed (empty = 0)', () => {
    expect(openingPatch(null, '90,000', true)).toEqual({ openingBalance: 90000 });
    expect(openingPatch(null, '', false)).toEqual({ openingBalance: 0 });
  });
  it('editing a saved card without touching the field never sends it', () => {
    expect(openingPatch(90000, '', false)).toEqual({});
    expect(openingPatch(90000, '90,000', false)).toEqual({});
  });
  it('a touched field with the same number sends nothing', () => {
    expect(openingPatch(90000, '90,000', true)).toEqual({});
  });
  it('clearing the field on purpose is a real change (and the form asks twice)', () => {
    expect(openingPatch(90000, '', true)).toEqual({ openingBalance: 0 });
  });
  it('keeps a minus sign', () => {
    expect(parseOpening('-1,500')).toBe(-1500);
  });
});

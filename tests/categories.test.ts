import { describe, expect, it } from 'vitest';
import { catOf, customCategories, guessIconKey, setCustomCategories } from '../src/lib/categories';

describe('custom categories', () => {
  it('matches an icon from the name', () => {
    expect(guessIconKey('Gym fees')).toBe('dumbbell');
    expect(guessIconKey('Pet food')).toBe('paw');
    expect(guessIconKey('Zzzqx')).toBe('tag');
  });
  it('resolves your own category by name, and separates spend from credit', () => {
    setCustomCategories([{ name: 'Gym', icon: 'dumbbell', kind: 'spend' }, { name: 'Freelance', icon: 'wallet', kind: 'credit' }]);
    expect(catOf('Gym').custom).toBe(true);
    expect(customCategories('spend').map((c) => c.name)).toEqual(['Gym']);
    expect(customCategories('credit').map((c) => c.name)).toEqual(['Freelance']);
    expect(catOf('Groceries').custom).toBeUndefined();
    setCustomCategories([]);
  });
});

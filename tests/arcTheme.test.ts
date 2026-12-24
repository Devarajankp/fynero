import { describe, expect, it } from 'vitest';
import { arcRgb, arcVars, hexToHsl } from '../src/lib/arcTheme';

const lum = ([r, g, b]: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrastWhite = (c: number[]) => 1.05 / (lum(c) + 0.05);

describe('arc colours', () => {
  it('reads hex colours and falls back to the default blue for rubbish', () => {
    expect(hexToHsl('#ff0000')[0]).toBe(0);
    expect(arcVars('nonsense')['--b1']).toBe(arcVars('#2F4BF2')['--b1']);
  });
  it('keeps white text readable on the band and on buttons for any card colour', () => {
    for (const hex of ['#2F4BF2', '#F5C518', '#FFFFFF', '#000000', '#22C55E', '#EC4899', '#B45309', '#0F766E', '#D8D8D8']) {
      const c = arcRgb(hex);
      expect(contrastWhite(c.band), hex + ' band').toBeGreaterThan(4);
      expect(contrastWhite(c.accent), hex + ' accent').toBeGreaterThan(3.4);
    }
  });
});

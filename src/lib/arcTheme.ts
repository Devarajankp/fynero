/**
 * Arc look: turns one card colour (a hex like "#2F4BF2") into the set of colours the header band, buttons and
 * accents use. Everything is derived, so every card gets a matching look and white text always stays readable.
 */
export interface ArcVars {
  '--b1': string; '--b2': string; '--b3': string;
  '--a-l': string; '--a-d': string; '--aink-l': string; '--aink-d': string; '--at-l': string; '--at-d': string;
}

/** The default blue (the Arc 2 mock) */
export const ARC_BLUE = '#2F4BF2';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

const chan = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
/** Contrast of white text on this colour (1 to 21). */
const whiteContrast = (c: [number, number, number]) => 1.05 / (0.2126 * chan(c[0]) + 0.7152 * chan(c[1]) + 0.0722 * chan(c[2]) + 0.05);
/** Darkens a colour until white text on it reaches `min` contrast. Yellow, lime and cyan need this; blue and red barely move. */
function fit(h: number, s: number, l: number, min: number): number {
  let x = l;
  while (x > 0.1 && whiteContrast(hslToRgb(h, s, x)) < min) x -= 0.02;
  return x;
}

export function hexToHsl(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const v = m ? m[1] : '2F4BF2';
  const r = parseInt(v.slice(0, 2), 16) / 255, g = parseInt(v.slice(2, 4), 16) / 255, b = parseInt(v.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return [h, s, l];
}

const hsl = (h: number, s: number, l: number) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;

export function arcVars(hex: string | undefined | null): ArcVars {
  const [h, s0, l0] = hexToHsl(hex || ARC_BLUE);
  // very grey cards (silver, black) keep a little colour so the band does not look dead
  const grey = s0 < 0.12;
  const s = grey ? s0 : clamp(s0, 0.4, 0.9);
  const l = fit(h, s, clamp(l0, 0.3, 0.47), 4.6);
  const la = fit(h, s, clamp(l0, 0.34, 0.46), 4.2);
  return {
    '--b1': hsl(h, s, l),
    '--b2': hsl(h, s, Math.max(0.12, l - 0.1)),
    '--b3': hsl(h, s, Math.max(0.08, l - 0.2)),
    // buttons and fills: white text must stay readable on them
    '--a-l': hsl(h, s, la),
    '--a-d': hsl(h, s, fit(h, s, clamp(l0, 0.44, 0.56), 3.6)),
    // accent used as text or icon colour on a surface
    '--aink-l': hsl(h, s, fit(h, s, clamp(l0, 0.3, 0.42), 4.8)),
    '--aink-d': hsl(h, Math.min(1, s + 0.05), 0.74),
    '--at-l': hsl(h, grey ? 0.06 : 0.7, 0.94),
    '--at-d': hsl(h, grey ? 0.06 : 0.35, 0.2)
  };
}

/** Writes the colours onto <html> so sheets and pop-ups (which sit outside the page) get them too. */
export function applyArc(hex: string | undefined | null) {
  const r = document.documentElement.style;
  const v = arcVars(hex);
  for (const k of Object.keys(v) as (keyof ArcVars)[]) r.setProperty(k, v[k]);
  // keep the browser's own top colour in step with the header (Android Chrome, desktop PWAs)
  try { document.querySelector('meta[name="theme-color"]')?.setAttribute('content', v['--b2']); } catch { /* ignore */ }
}

export type RGB = [number, number, number];
function hslToRgb(h: number, s: number, l: number): RGB {
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

/** The same colours as arcVars, as plain RGB numbers, for places that cannot read CSS (PDFs and share images). */
export function arcRgb(hex: string | undefined | null): { band: RGB; deep: RGB; ink: RGB; tint: RGB; accent: RGB } {
  const [h, s0, l0] = hexToHsl(hex || ARC_BLUE);
  const grey = s0 < 0.12;
  const s = grey ? s0 : clamp(s0, 0.4, 0.9);
  const l = fit(h, s, clamp(l0, 0.3, 0.47), 4.6);
  return {
    band: hslToRgb(h, s, l),
    deep: hslToRgb(h, s, Math.max(0.12, l - 0.1)),
    ink: hslToRgb(h, s, fit(h, s, clamp(l0, 0.3, 0.42), 4.8)),
    accent: hslToRgb(h, s, fit(h, s, clamp(l0, 0.34, 0.46), 4.2)),
    tint: hslToRgb(h, grey ? 0.06 : 0.7, 0.94)
  };
}

/**
 * The "classic" card pattern layer: a fine line or shape drawn over the card colour.
 * Two kinds: small tiles that repeat (stripes, scales, plus signs...) and full-card art drawn on a 340 x 214 canvas
 * (rings, aurora glow, contour lines, flowing curves, stars...). Everything is plain SVG, white on the card colour, so it works with any colour.
 */
import type { ReactNode } from 'react';
import type { Pattern } from '../data/types';

const W = 340, H = 214;
const f = (n: number) => Math.round(n * 10) / 10;
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function blob(cx: number, cy: number, r: number, seed: number) {
  let d = '';
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const k = 1 + 0.16 * Math.sin(3 * a + seed) + 0.09 * Math.sin(5 * a + seed * 2.3) + 0.05 * Math.sin(2 * a + seed * 0.7);
    d += `${i ? 'L' : 'M'}${f(cx + Math.cos(a) * r * k * 1.25)} ${f(cy + Math.sin(a) * r * k * 0.9)}`;
  }
  return d + 'Z';
}
const star = (x: number, y: number, r: number) => `M${f(x)} ${f(y - r)}Q${f(x)} ${f(y)} ${f(x + r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y + r)}Q${f(x)} ${f(y)} ${f(x - r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y - r)}Z`;

const LINE = 'rgba(255,255,255,.55)';

export const PATTERN_LABEL: Record<Pattern, string> = {
  normal: 'Plain', diamond: 'Diamond', hex: 'Hex', waves: 'Waves', grid: 'Grid', dots: 'Dots',
  stripes: 'Stripes', chevron: 'Chevron', scales: 'Scales', bubbles: 'Bubbles', plus: 'Plus', carbon: 'Carbon', triangles: 'Triangles', zigzag: 'Zigzag',
  rings: 'Rings', aurora: 'Aurora', topo: 'Contour', flow: 'Flow', sheen: 'Glass sheen', stars: 'Stars', orbit: 'Orbit', lowpoly: 'Low-poly', sunburst: 'Sunburst'
};

/** repeating tiles */
const TILE: Partial<Record<Pattern, (id: string) => ReactNode>> = {
  diamond: (id) => <pattern id={id} width="34" height="34" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0H34V34H0z" fill="none" stroke={LINE} strokeWidth=".7" /><path d="M17 0V34M0 17H34" stroke={LINE} strokeWidth=".35" /></pattern>,
  hex: (id) => <pattern id={id} width="30" height="52" patternUnits="userSpaceOnUse"><path d="M15 0l15 8.7v17.3L15 34.6 0 26V8.7zM15 34.6v17.4M0 26l-0 0M30 26L30 26" fill="none" stroke={LINE} strokeWidth=".7" /><path d="M0 43.3L15 52l15-8.7" fill="none" stroke={LINE} strokeWidth=".7" /></pattern>,
  waves: (id) => <pattern id={id} width="60" height="22" patternUnits="userSpaceOnUse"><path d="M0 11Q15 0 30 11T60 11" fill="none" stroke={LINE} strokeWidth=".8" /></pattern>,
  grid: (id) => <pattern id={id} width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" fill="none" stroke={LINE} strokeWidth=".6" /></pattern>,
  dots: (id) => <pattern id={id} width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.3" fill={LINE} /></pattern>,
  stripes: (id) => <pattern id={id} width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><path d="M0 0V11" stroke="rgba(255,255,255,.4)" strokeWidth="3.2" /></pattern>,
  chevron: (id) => <pattern id={id} width="26" height="16" patternUnits="userSpaceOnUse"><path d="M0 13L13 3l13 10" fill="none" stroke={LINE} strokeWidth=".9" strokeLinejoin="round" /></pattern>,
  scales: (id) => <pattern id={id} width="28" height="14" patternUnits="userSpaceOnUse"><g fill="none" stroke={LINE} strokeWidth=".7"><path d="M0 14a14 14 0 0 1 28 0M5 14a9 9 0 0 1 18 0M10 14a4 4 0 0 1 8 0" /><path d="M-14 7a14 14 0 0 1 28 0M14 7a14 14 0 0 1 28 0M-9 7a9 9 0 0 1 18 0M19 7a9 9 0 0 1 18 0M-4 7a4 4 0 0 1 8 0M24 7a4 4 0 0 1 8 0" /></g></pattern>,
  bubbles: (id) => <pattern id={id} width="52" height="52" patternUnits="userSpaceOnUse"><g fill="none" stroke={LINE} strokeWidth=".8"><circle cx="11" cy="13" r="7" /><circle cx="35" cy="33" r="11" /><circle cx="42" cy="9" r="3.5" /><circle cx="14" cy="42" r="4.5" /></g><circle cx="35" cy="33" r="4" fill="rgba(255,255,255,.35)" /></pattern>,
  plus: (id) => <pattern id={id} width="20" height="20" patternUnits="userSpaceOnUse"><path d="M10 6.5v7M6.5 10h7" stroke={LINE} strokeWidth="1.1" strokeLinecap="round" /></pattern>,
  carbon: (id) => <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="rgba(255,255,255,.34)" /><rect x="4" y="4" width="4" height="4" fill="rgba(255,255,255,.34)" /><rect x="4" width="4" height="4" fill="rgba(0,0,0,.14)" /><rect y="4" width="4" height="4" fill="rgba(0,0,0,.14)" /></pattern>,
  triangles: (id) => <pattern id={id} width="30" height="26" patternUnits="userSpaceOnUse"><path d="M0 26H30M0 26L15 0M15 0L30 26" fill="none" stroke={LINE} strokeWidth=".7" /></pattern>,
  zigzag: (id) => <pattern id={id} width="20" height="12" patternUnits="userSpaceOnUse"><path d="M0 9L5 3l5 6 5-6 5 6" fill="none" stroke={LINE} strokeWidth=".9" strokeLinejoin="round" /></pattern>
};

/** full-card art (340 x 214) */
const ART: Partial<Record<Pattern, (id: string) => ReactNode>> = {
  rings: () => (
    <>
      <circle cx="318" cy="22" r="96" fill="rgba(255,255,255,.1)" />
      {Array.from({ length: 11 }, (_, i) => <circle key={i} cx="318" cy="22" r={34 + i * 27} fill="none" stroke="#fff" strokeOpacity={f(Math.max(0.1, 0.5 - i * 0.04))} strokeWidth="1.1" />)}
    </>
  ),
  aurora: (id) => (
    <>
      <defs>
        <radialGradient id={id + 'a'} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fff" stopOpacity=".7" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <radialGradient id={id + 'b'} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fff" stopOpacity=".4" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="262" cy="34" rx="150" ry="96" fill={`url(#${id}a)`} />
      <ellipse cx="40" cy="196" rx="150" ry="90" fill={`url(#${id}b)`} />
      <g fill="none" stroke="#fff" strokeOpacity=".42" strokeWidth="1">
        <path d="M-10 150C70 90 150 190 230 120S330 70 350 90" /><path d="M-10 168C70 108 150 208 230 138S330 88 350 108" strokeOpacity=".3" /><path d="M-10 186C70 126 150 226 230 156S330 106 350 126" strokeOpacity=".2" />
      </g>
    </>
  ),
  topo: () => (
    <g fill="none" stroke="#fff" strokeWidth="1">
      {Array.from({ length: 9 }, (_, i) => <path key={i} d={blob(252, 74, 12 + i * 12, 1.3)} strokeOpacity={f(0.62 - i * 0.05)} />)}
      {Array.from({ length: 5 }, (_, i) => <path key={'b' + i} d={blob(56, 176, 10 + i * 13, 4.1)} strokeOpacity={f(0.5 - i * 0.07)} />)}
    </g>
  ),
  flow: () => (
    <g fill="none" stroke="#fff" strokeWidth="1">
      {Array.from({ length: 16 }, (_, i) => { const y = 6 + i * 13; return <path key={i} d={`M-10 ${y}C90 ${y - 70} 200 ${y + 80} 350 ${y - 28}`} strokeOpacity={f(0.5 - Math.abs(i - 8) * 0.04)} />; })}
    </g>
  ),
  sheen: (id) => (
    <>
      <defs>
        <linearGradient id={id + 'a'} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <radialGradient id={id + 'b'} cx=".12" cy=".05" r=".6"><stop offset="0" stopColor="#fff" stopOpacity=".6" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}b)`} />
      <g transform="rotate(-24 170 107)"><rect x="80" y="-60" width="70" height="340" fill={`url(#${id}a)`} opacity=".55" /><rect x="190" y="-60" width="26" height="340" fill={`url(#${id}a)`} opacity=".4" /><rect x="236" y="-60" width="10" height="340" fill={`url(#${id}a)`} opacity=".4" /></g>
    </>
  ),
  stars: () => {
    const r = rng(11);
    const dots: ReactNode[] = [];
    for (let i = 0; i < 46; i++) dots.push(<circle key={'d' + i} cx={f(r() * W)} cy={f(r() * H)} r={f(0.5 + r() * 1.3)} fill="#fff" fillOpacity={f(0.3 + r() * 0.5)} />);
    const sp: ReactNode[] = [];
    for (let i = 0; i < 7; i++) sp.push(<path key={'s' + i} d={star(r() * W, r() * H, 5 + r() * 8)} fill="#fff" fillOpacity={f(0.55 + r() * 0.35)} />);
    return <>{dots}{sp}</>;
  },
  orbit: () => (
    <g fill="none" stroke="#fff" strokeWidth="1">
      {[[-18, 1], [14, 0.8], [46, 0.6], [-52, 0.5]].map(([rot, o], i) => <ellipse key={i} cx="262" cy="96" rx={150 - i * 16} ry={42 + i * 6} transform={`rotate(${rot} 262 96)`} strokeOpacity={o * 0.5} />)}
      <circle cx="262" cy="96" r="26" fill="rgba(255,255,255,.22)" stroke="none" /><circle cx="262" cy="96" r="12" fill="rgba(255,255,255,.4)" stroke="none" />
      <circle cx="132" cy="60" r="4" fill="#fff" stroke="none" /><circle cx="372" cy="120" r="3" fill="#fff" stroke="none" /><circle cx="196" cy="140" r="2.5" fill="#fff" stroke="none" />
    </g>
  ),
  lowpoly: () => {
    const r = rng(5), cols = 8, rows = 5, cw = W / (cols - 1), ch = H / (rows - 1);
    const pts: [number, number][][] = [];
    for (let j = 0; j < rows; j++) { const row: [number, number][] = []; for (let i = 0; i < cols; i++) row.push([f(i * cw + (i > 0 && i < cols - 1 ? (r() - 0.5) * cw * 0.7 : 0)), f(j * ch + (j > 0 && j < rows - 1 ? (r() - 0.5) * ch * 0.7 : 0))]); pts.push(row); }
    const tris: ReactNode[] = [];
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = pts[j][i], b = pts[j][i + 1], c = pts[j + 1][i], d = pts[j + 1][i + 1];
      [[a, b, c], [b, d, c]].forEach((t, k) => { const light = r(); tris.push(<path key={`${i}-${j}-${k}`} d={`M${t[0]}L${t[1]}L${t[2]}Z`} fill={light > 0.5 ? '#fff' : '#000'} fillOpacity={f(Math.abs(light - 0.5) * 0.4)} stroke="#fff" strokeOpacity=".22" strokeWidth=".7" />); });
    }
    return <>{tris}</>;
  },
  sunburst: () => (
    <g>
      {Array.from({ length: 28 }, (_, i) => {
        const a0 = (i / 28) * Math.PI, a1 = ((i + 0.5) / 28) * Math.PI;
        const R = 420, cx = 330, cy = -14;
        return <path key={i} d={`M${cx} ${cy}L${f(cx - Math.cos(a0) * R)} ${f(cy + Math.sin(a0) * R)}L${f(cx - Math.cos(a1) * R)} ${f(cy + Math.sin(a1) * R)}Z`} fill="#fff" fillOpacity={i % 2 ? 0.1 : 0.2} />;
      })}
      <circle cx="330" cy="-14" r="64" fill="rgba(255,255,255,.2)" />
    </g>
  )
};

export function PatternLayer({ pattern }: { pattern: Pattern }) {
  if (!pattern || pattern === 'normal') return null;
  const id = `p-${pattern}`;
  const tile = TILE[pattern];
  if (tile) {
    return (
      <svg className="cc-pat" preserveAspectRatio="none" aria-hidden>
        <defs>{tile(id)}</defs>
        <rect width="100%" height="100%" fill={`url(#${id})`} />
      </svg>
    );
  }
  const art = ART[pattern];
  if (!art) return null;
  return <svg className="cc-pat art" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden>{art(id)}</svg>;
}

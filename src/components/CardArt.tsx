/**
 * Original artwork for the 24 card looks. Every look is a plain SVG that fills the card (340 x 214), so it is sharp at any size
 * and needs no image files. Names and colours of the looks live in src/lib/cardLooks.ts.
 */
import { useId, type ReactNode } from 'react';

const W = 340, H = 214;

/** tiny seeded random numbers so the generated looks (facets, constellation...) are always the same */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const f = (n: number) => Math.round(n * 10) / 10;
const stops = (list: [number, string, number?][]) => list.map(([o, c, a], i) => <stop key={i} offset={o} stopColor={c} stopOpacity={a ?? 1} />);

function lin(id: string, list: [number, string, number?][], x1 = 0, y1 = 0, x2 = 1, y2 = 1) {
  return <linearGradient id={id} x1={x1} y1={y1} x2={x2} y2={y2}>{stops(list)}</linearGradient>;
}
function rad(id: string, cx: number, cy: number, r: number, list: [number, string, number?][]) {
  return <radialGradient id={id} cx={cx} cy={cy} r={r}>{stops(list)}</radialGradient>;
}
const full = (fill: string) => <rect width={W} height={H} fill={fill} />;

/** a smooth wave as an SVG path across the card */
function wave(y: number, amp: number, len: number, phase = 0, from = -10, to = W + 10) {
  let d = '';
  for (let x = from; x <= to; x += 6) d += `${d ? 'L' : 'M'}${x} ${f(y + Math.sin((x / len) * Math.PI * 2 + phase) * amp)}`;
  return d;
}
/** a wobbly closed loop (for contour lines) */
function blob(cx: number, cy: number, r: number, seed: number) {
  let d = '';
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const k = 1 + 0.16 * Math.sin(3 * a + seed) + 0.09 * Math.sin(5 * a + seed * 2.3) + 0.05 * Math.sin(2 * a + seed * 0.7);
    d += `${i ? 'L' : 'M'}${f(cx + Math.cos(a) * r * k * 1.25)} ${f(cy + Math.sin(a) * r * k * 0.9)}`;
  }
  return d + 'Z';
}

const LEAF = 'M0 0C28-42 84-44 108 0C84 44 28 42 0 0Z';
const leaf = (x: number, y: number, rot: number, s: number, fill: string, op: number) => (
  <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
    <path d={LEAF} fill={fill} opacity={op} />
    <path d="M4 0H100" stroke="#fff" strokeOpacity=".16" strokeWidth="1.2" />
  </g>
);

type Art = (u: string) => ReactNode;

const ART: Record<string, Art> = {
  aurora: (u) => (
    <>
      <defs>
        {lin(u + 'a', [[0, '#9A6BFF'], [0.5, '#4B2FCB'], [1, '#26197F']])}
        {rad(u + 'b', 0.6, 0.12, 0.5, [[0, '#FF7AC8', 0.9], [1, '#FF7AC8', 0]])}
        {rad(u + 'c', 0.95, 0.98, 0.62, [[0, '#22D3EE', 0.95], [1, '#22D3EE', 0]])}
        {rad(u + 'd', 0.02, 0.05, 0.5, [[0, '#C4B5FD', 0.55], [1, '#C4B5FD', 0]])}
      </defs>
      {full(`url(#${u}a)`)}{full(`url(#${u}d)`)}{full(`url(#${u}b)`)}{full(`url(#${u}c)`)}
    </>
  ),
  marble: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#19B5A5'], [0.5, '#0F6C96'], [1, '#1B3C86']])}</defs>
      {full(`url(#${u}a)`)}
      {[0, 1, 2, 3, 4, 5, 6].map((i) => <path key={i} d={wave(40 + i * 24, 12 + (i % 3) * 5, 150 + i * 14, i * 0.9)} fill="none" stroke="#fff" strokeOpacity={0.12 + (i % 3) * 0.07} strokeWidth={1.2 + (i % 2)} />)}
      <path d={wave(150, 20, 220, 1.4) + `L${W + 10} ${H}L-10 ${H}Z`} fill="#fff" fillOpacity=".06" />
    </>
  ),
  orbs: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#FFB23E'], [0.45, '#F0467F'], [1, '#8F34E6']], 0, 0, 1, 1)}</defs>
      {full(`url(#${u}a)`)}
      <circle cx="262" cy="48" r="70" fill="#fff" fillOpacity=".14" stroke="#fff" strokeOpacity=".4" />
      <circle cx="70" cy="196" r="62" fill="#fff" fillOpacity=".1" stroke="#fff" strokeOpacity=".35" />
      <circle cx="226" cy="150" r="40" fill="#fff" fillOpacity=".1" stroke="#fff" strokeOpacity=".4" />
      <circle cx="318" cy="196" r="30" fill="#fff" fillOpacity=".16" stroke="#fff" strokeOpacity=".4" />
    </>
  ),
  bloom: (u) => (
    <>
      <defs>
        {rad(u + 'a', 0.12, 0.08, 0.6, [[0, '#C026D3', 0.9], [0.5, '#6D28D9', 0.45], [1, '#6D28D9', 0]])}
        {rad(u + 'b', 0.96, 0.98, 0.55, [[0, '#06B6D4', 0.95], [1, '#06B6D4', 0]])}
      </defs>
      {full('#0A0614')}{full(`url(#${u}a)`)}{full(`url(#${u}b)`)}
      {[28, 46, 66].map((r) => <circle key={r} cx="282" cy="66" r={r} fill="none" stroke="#fff" strokeOpacity={0.16 - r / 600} />)}
    </>
  ),
  silk: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#5B76FF'], [0.55, '#2F43E6'], [1, '#1A2299']])}</defs>
      {full(`url(#${u}a)`)}
      <path d="M0 176C70 196 140 112 340 112V214H0Z" fill="#fff" fillOpacity=".1" />
      <path d="M0 194C90 206 170 140 340 140V214H0Z" fill="#fff" fillOpacity=".1" />
      <path d="M0 206C110 210 210 168 340 170V214H0Z" fill="#0B1260" fillOpacity=".25" />
    </>
  ),
  peach: (u) => (
    <>
      <defs>
        {lin(u + 'a', [[0, '#FFD9C2'], [0.55, '#FFC4D6'], [1, '#F6B3E8']])}
        {rad(u + 'b', 0.55, 1.1, 0.55, [[0, '#FFE259', 1], [1, '#FFE259', 0]])}
        {rad(u + 'c', 0.95, 0.05, 0.5, [[0, '#FF9FE0', 0.8], [1, '#FF9FE0', 0]])}
      </defs>
      {full(`url(#${u}a)`)}{full(`url(#${u}c)`)}{full(`url(#${u}b)`)}
    </>
  ),

  hills: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#A98BE0'], [0.6, '#E7A3CC'], [1, '#F6C9B5']], 0, 0, 0, 1)}</defs>
      {full(`url(#${u}a)`)}
      <circle cx="264" cy="64" r="26" fill="#FBE9D6" fillOpacity=".92" />
      <path d="M0 150L60 100L110 140L170 82L232 140L292 104L340 134V214H0Z" fill="#A27FCB" />
      <path d="M0 176L70 128L132 170L204 118L272 170L340 138V214H0Z" fill="#7A54AE" />
      <path d="M0 198L92 160L170 196L250 164L340 196V214H0Z" fill="#573783" />
    </>
  ),
  leaf: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#16A05B'], [1, '#34D58F']], 0, 0, 1, 1)}</defs>
      {full(`url(#${u}a)`)}
      {leaf(168, -4, 62, 0.95, '#0B6B3A', 0.75)}
      {leaf(240, 214, -118, 1.5, '#0A5A31', 0.85)}
      {leaf(344, 40, 150, 1.25, '#0F7A43', 0.8)}
      {leaf(-16, 150, -34, 0.9, '#0A5A31', 0.6)}
    </>
  ),
  dunes: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#FFC27A'], [0.5, '#F58E3E'], [1, '#D9601C']], 0, 0, 0.4, 1)}</defs>
      {full(`url(#${u}a)`)}
      <circle cx="250" cy="150" r="26" fill="#FFE0B2" fillOpacity=".85" />
      <path d="M0 168C70 138 150 192 232 160S320 150 340 158V214H0Z" fill="#CA5A1A" />
      <path d="M0 194C90 172 170 206 340 178V214H0Z" fill="#8E3711" />
      <path d="M0 208C120 196 220 214 340 200V214H0Z" fill="#5E2209" />
    </>
  ),
  forest: (u) => {
    const trees = [[18, 74], [48, 96], [78, 64], [104, 88], [138, 112], [172, 70], [204, 100], [236, 66], [268, 92], [300, 76], [330, 104]];
    return (
      <>
        <defs>
          {lin(u + 'a', [[0, '#12535B'], [1, '#04262B']], 0, 0, 0, 1)}
          <mask id={u + 'm'}><rect width={W} height={H} fill="#fff" /><circle cx="296" cy="32" r="15" fill="#000" /></mask>
        </defs>
        {full(`url(#${u}a)`)}
        <circle cx="288" cy="38" r="18" fill="#F4EFC6" mask={`url(#${u}m)`} />
        {trees.map(([x, h], i) => (
          <g key={i} fill={i % 2 ? '#05262A' : '#031A1D'}>
            <path d={`M${x} ${H - h}L${x - 17} ${H - h + 44}H${x + 17}Z`} />
            <path d={`M${x} ${H - h + 20}L${x - 22} ${H - h + 66}H${x + 22}Z`} />
            <path d={`M${x} ${H - h + 42}L${x - 26} ${H}H${x + 26}Z`} />
          </g>
        ))}
        <rect y={H - 10} width={W} height="10" fill="#021215" />
      </>
    );
  },
  ocean: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#4C9CC4'], [0.6, '#21648F'], [1, '#14476E']], 0, 0, 0.3, 1)}</defs>
      {full(`url(#${u}a)`)}
      <circle cx="262" cy="104" r="14" fill="#FFF2BE" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <path key={i} d={wave(58 + i * 19, 9, 120 + i * 18, i * 1.1)} fill="none" stroke="#fff" strokeOpacity={0.14 + (i % 3) * 0.08} strokeWidth="1.3" />)}
    </>
  ),
  petals: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#D45686'], [1, '#A12C5C']], 0, 0, 1, 1)}</defs>
      {full(`url(#${u}a)`)}
      <g transform="translate(280 160)">
        {Array.from({ length: 10 }, (_, i) => <ellipse key={i} cx="0" cy="-34" rx="12" ry="32" transform={`rotate(${i * 36})`} fill="#fff" fillOpacity=".2" stroke="#fff" strokeOpacity=".5" />)}
        {Array.from({ length: 8 }, (_, i) => <ellipse key={i} cx="0" cy="-18" rx="6" ry="16" transform={`rotate(${i * 45 + 22})`} fill="#fff" fillOpacity=".25" />)}
        <circle r="7" fill="#FFE27A" />
      </g>
    </>
  ),

  contour: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#E6F5EF'], [1, '#F6FBF9']])}</defs>
      {full(`url(#${u}a)`)}
      {Array.from({ length: 11 }, (_, i) => <path key={i} d={blob(236, 78, 12 + i * 11, 1.2 + i * 0.12)} fill="none" stroke="#14A38B" strokeOpacity={0.55 - i * 0.025} strokeWidth="1" />)}
      {Array.from({ length: 4 }, (_, i) => <path key={'b' + i} d={blob(40, 190, 18 + i * 14, 4 + i * 0.2)} fill="none" stroke="#14A38B" strokeOpacity={0.32} strokeWidth="1" />)}
    </>
  ),
  mandala: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#F3EEFF'], [1, '#E2D8FA']])}</defs>
      {full(`url(#${u}a)`)}
      <g transform="translate(292 36)" fill="none" stroke="#7C4DFF">
        {Array.from({ length: 24 }, (_, i) => <ellipse key={i} cx="0" cy="-34" rx="7" ry="36" transform={`rotate(${i * 15})`} strokeOpacity=".6" strokeWidth=".9" />)}
        {Array.from({ length: 12 }, (_, i) => <ellipse key={'i' + i} cx="0" cy="-17" rx="5" ry="18" transform={`rotate(${i * 30 + 15})`} strokeOpacity=".7" strokeWidth=".9" />)}
        <circle r="72" strokeOpacity=".25" /><circle r="42" strokeOpacity=".4" /><circle r="6" fill="#7C4DFF" fillOpacity=".4" />
      </g>
    </>
  ),
  facets: (u) => {
    const r = rng(7), cols = 9, rows = 6, cw = W / (cols - 1), ch = H / (rows - 1);
    const pts: [number, number][][] = [];
    for (let j = 0; j < rows; j++) {
      const row: [number, number][] = [];
      for (let i = 0; i < cols; i++) row.push([f(i * cw + (i > 0 && i < cols - 1 ? (r() - 0.5) * cw * 0.7 : 0)), f(j * ch + (j > 0 && j < rows - 1 ? (r() - 0.5) * ch * 0.7 : 0))]);
      pts.push(row);
    }
    const tris: ReactNode[] = [];
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = pts[j][i], b = pts[j][i + 1], c = pts[j + 1][i], d = pts[j + 1][i + 1];
      for (const [t, k] of [[[a, b, c], 0], [[b, d, c], 1]] as [[number, number][], number][]) {
        const light = r();
        tris.push(<path key={`${i}-${j}-${k}`} d={`M${t[0]}L${t[1]}L${t[2]}Z`} fill={light > 0.5 ? '#fff' : '#0B1580'} fillOpacity={f(Math.abs(light - 0.5) * 0.34)} stroke="#fff" strokeOpacity=".08" />);
      }
    }
    return <><defs>{lin(u + 'a', [[0, '#5B7BFF'], [0.55, '#2F48E6'], [1, '#1C2AA8']])}</defs>{full(`url(#${u}a)`)}{tris}</>;
  },
  hexgrid: (u) => (
    <>
      <defs>
        {lin(u + 'a', [[0, '#4A5568'], [1, '#222A39']])}
        <pattern id={u + 'p'} width="31.18" height="54" patternUnits="userSpaceOnUse">
          <path d="M15.59 0L31.18 9V27L15.59 36L0 27V9ZM15.59 36V54" fill="none" stroke="#CBD5E1" strokeOpacity=".28" strokeWidth="1" />
        </pattern>
      </defs>
      {full(`url(#${u}a)`)}{full(`url(#${u}p)`)}
    </>
  ),
  guilloche: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#27479B'], [1, '#101E55']])}</defs>
      {full(`url(#${u}a)`)}
      <g transform="translate(296 176)" fill="none" stroke="#E9C76A">
        {Array.from({ length: 44 }, (_, i) => <ellipse key={i} rx="62" ry="22" transform={`rotate(${i * (180 / 44)})`} strokeOpacity=".7" strokeWidth=".8" />)}
        <circle r="8" fill="#E9C76A" fillOpacity=".6" stroke="none" />
      </g>
      <g transform="translate(46 24)" fill="none" stroke="#E9C76A" strokeOpacity=".22">
        {Array.from({ length: 20 }, (_, i) => <ellipse key={i} rx="26" ry="9" transform={`rotate(${i * 9})`} strokeWidth=".7" />)}
      </g>
    </>
  ),
  halftone: (u) => {
    const dots: ReactNode[] = [];
    for (let y = 8, j = 0; y < H; y += 10, j++) for (let x = 150 + (j % 2) * 5; x < W; x += 10) {
      const t = (x - 150) / 190, v = 0.35 + t * 3.4 - Math.abs(y - 107) / 160;
      if (v > 0.4) dots.push(<circle key={`${x}-${y}`} cx={x} cy={y} r={f(Math.min(v, 4.2))} fill="#2F4BF2" fillOpacity={f(0.35 + t * 0.55)} />);
    }
    return <><defs>{lin(u + 'a', [[0, '#FFFFFF'], [1, '#EAF0FF']])}</defs>{full(`url(#${u}a)`)}{dots}</>;
  },

  horizon: (u) => {
    const rays: ReactNode[] = [];
    for (let x = -360; x <= 700; x += 48) rays.push(<line key={x} x1="170" y1="134" x2={x} y2={H} stroke="#F062E6" strokeOpacity=".6" strokeWidth=".9" />);
    return (
      <>
        <defs>
          {lin(u + 'a', [[0, '#2B0A5C'], [0.55, '#7A1FA6'], [1, '#F0508C']], 0, 0, 0, 1)}
          {lin(u + 'b', [[0, '#FFD66B'], [1, '#FF3D8F']], 0, 0, 0, 1)}
          <mask id={u + 'm'}>
            <rect width={W} height={H} fill="#fff" />
            {[104, 112, 119, 125].map((y, i) => <rect key={y} x="180" y={y} width="100" height={1.5 + i * 0.9} fill="#000" />)}
          </mask>
        </defs>
        {full(`url(#${u}a)`)}
        <circle cx="228" cy="104" r="34" fill={`url(#${u}b)`} mask={`url(#${u}m)`} />
        <rect y="134" width={W} height={H - 134} fill="#1B0638" />
        {rays}
        {[140, 148, 158, 172, 192].map((y) => <line key={y} x1="0" y1={y} x2={W} y2={y} stroke="#F062E6" strokeOpacity=".6" strokeWidth=".9" />)}
      </>
    );
  },
  tunnel: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#101A4A'], [1, '#080C24']])}</defs>
      {full(`url(#${u}a)`)}
      {Array.from({ length: 8 }, (_, i) => <rect key={i} x={70 + i * 21} y={8 + i * 14} width={280 - i * 40} height={198 - i * 28} rx={26 - i * 2.4} fill="none" stroke="#5A72FF" strokeOpacity={0.9 - i * 0.09} strokeWidth="1.2" />)}
      <rect x="226" y="82" width="46" height="46" rx="8" fill="#5A72FF" fillOpacity=".12" />
    </>
  ),
  signal: (u) => {
    const lines: [string, string, number, number, number][] = [['#22D3EE', 'c', 150, 22, 90], ['#34D399', 'g', 160, 16, 70], ['#F472B6', 'p', 158, 12, 120]];
    return (
      <>
        <defs>{lin(u + 'a', [[0, '#0B1030'], [1, '#04061A']])}<filter id={u + 'b'} x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="3" /></filter></defs>
        {full(`url(#${u}a)`)}
        {lines.map(([c, k, y, a, len], i) => (
          <g key={k}>
            <path d={wave(y, a, len, i * 1.3)} fill="none" stroke={c} strokeWidth="3" strokeOpacity=".7" filter={`url(#${u}b)`} />
            <path d={wave(y, a, len, i * 1.3)} fill="none" stroke={c} strokeWidth="1.4" />
          </g>
        ))}
      </>
    );
  },
  circuit: (u) => (
    <>
      <defs>{lin(u + 'a', [[0, '#0A3B2B'], [1, '#05221A']])}</defs>
      {full(`url(#${u}a)`)}
      <g fill="none" stroke="#34D399" strokeOpacity=".7" strokeWidth="1.2">
        <path d="M150 40H210L226 56H290" /><path d="M150 40V10" /><path d="M200 214V160L222 138H300V96" />
        <path d="M60 214V176H110L128 158H170" /><path d="M250 214V190H340" /><path d="M240 10V30L262 52H340" />
        <path d="M120 100H176L192 116H250" /><path d="M20 120H80L96 104" />
      </g>
      <g fill="#05221A" stroke="#34D399" strokeWidth="1.3">
        {[[290, 56], [300, 96], [170, 158], [340, 190], [250, 116], [96, 104], [240, 10], [150, 10], [120, 100]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.2" />)}
      </g>
    </>
  ),
  radar: (u) => (
    <>
      <defs>
        {lin(u + 'a', [[0, '#0E2144'], [1, '#07132B']])}
        <linearGradient id={u + 'w'} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#22D3EE" stopOpacity=".5" /><stop offset="1" stopColor="#22D3EE" stopOpacity="0" /></linearGradient>
      </defs>
      {full(`url(#${u}a)`)}
      <g transform="translate(262 98)" fill="none" stroke="#22D3EE">
        {[24, 50, 78, 108].map((r) => <circle key={r} r={r} strokeOpacity=".35" />)}
        <path d="M-120 0H120M0-120V120" strokeOpacity=".22" />
        <path d="M0 0L108 -30A112 112 0 0 1 108 30Z" fill={`url(#${u}w)`} stroke="none" transform="rotate(-28)" />
        {[[-40, -30], [30, 40], [-74, 20], [58, -20]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="2.6" fill="#22D3EE" stroke="none" />)}
      </g>
    </>
  ),
  constellation: (u) => {
    const r = rng(11);
    const pts: [number, number, number][] = Array.from({ length: 26 }, () => [f(60 + r() * 290), f(8 + r() * 198), f(1 + r() * 2.2)]);
    const links: ReactNode[] = [];
    pts.forEach((a, i) => pts.slice(i + 1).forEach((b, j) => { if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 62) links.push(<line key={`${i}-${j}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#A78BFA" strokeOpacity=".5" strokeWidth=".8" />); }));
    return (
      <>
        <defs>{lin(u + 'a', [[0, '#34127F'], [1, '#12073A']])}</defs>
        {full(`url(#${u}a)`)}{links}
        {pts.map(([x, y, rr], i) => <circle key={i} cx={x} cy={y} r={rr} fill="#E4DDFF" fillOpacity={f(0.6 + rr / 8)} />)}
      </>
    );
  }
};

export function CardArt({ look }: { look: string }) {
  const u = 'ca' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const art = ART[look];
  if (!art) return null;
  return <svg className="cc-art" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden>{art(u)}</svg>;
}

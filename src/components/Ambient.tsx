import { useMemo } from 'react';

/**
 * A faint, still banknote rosette behind the app, fading out towards the bottom (the same artwork as the
 * lock and login screens). It never moves, so it costs no battery.
 */
export function Ambient() {
  const rings = useMemo(() => [
    { n: 48, r: 92, off: 58, op: 0.5 },
    { n: 36, r: 64, off: 34, op: 0.55 },
    { n: 60, r: 150, off: 46, op: 0.3 }
  ].map((g) => ({ ...g, c: Array.from({ length: g.n }, (_, i) => { const a = (i / g.n) * Math.PI * 2; return { x: 200 + Math.cos(a) * g.off, y: 200 + Math.sin(a) * g.off }; }) })), []);
  return (
    <div className="ambient" aria-hidden>
      <svg viewBox="0 0 400 400">
        <g fill="none" stroke="var(--brass)" strokeWidth="0.5" vectorEffect="non-scaling-stroke">
          {rings.map((g, k) => <g key={k} opacity={g.op}>{g.c.map((c, i) => <circle key={i} cx={c.x} cy={c.y} r={g.r} />)}</g>)}
          <circle cx="200" cy="200" r="196" opacity=".5" />
        </g>
      </svg>
    </div>
  );
}

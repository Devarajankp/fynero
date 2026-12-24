import { useRef, useState } from 'react';
import { motion } from 'motion/react';
import { fmtMoney } from '../lib/format';
import { useStore } from '../data/store';
import { currencySymbol } from '../lib/format';

export interface Slice { label: string; value: number; color: string }

/** Donut with thin 2px gaps. Selected slice grows; centre shows the selected (or total) value. */
export function Donut({ data, size = 180, sel, onSel, centerLabel }: { data: Slice[]; size?: number; sel: number | null; onSel: (i: number | null) => void; centerLabel: string }) {
  const hide = useStore((s) => s.settings.hideAmounts);
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const stroke = 20;
  const r = (size - stroke - 8) / 2;
  const c = 2 * Math.PI * r;
  let acc = 0;
  const active = sel != null ? data[sel] : null;
  return (
    <div className="ring" style={{ width: size, height: size, margin: '0 auto' }}>
      <svg width={size} height={size} role="img" aria-label="Spending by category">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        {data.map((d, i) => {
          const len = (d.value / total) * c;
          const gap = data.length > 1 ? 2.5 : 0;
          const off = acc;
          acc += len;
          return (
            <motion.circle
              key={d.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color}
              strokeWidth={sel === i ? stroke + 6 : stroke} strokeLinecap="butt"
              strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-off}
              initial={{ opacity: 0 }} animate={{ opacity: sel == null || sel === i ? 1 : 0.35 }} transition={{ delay: i * 0.05, duration: 0.5 }}
              style={{ cursor: 'pointer', transition: 'stroke-width .25s' }}
              onPointerEnter={() => onSel(i)} onPointerLeave={() => onSel(null)} onClick={() => onSel(sel === i ? null : i)}
            />
          );
        })}
      </svg>
      <div className="ring-c">
        <div className="tiny muted" style={{ maxWidth: 90 }}>{active ? active.label : centerLabel}</div>
        <div className="num bold" style={{ fontSize: 20 }}>{hide ? `${currencySymbol()}•••` : fmtMoney(active ? active.value : total)}</div>
        {active && <div className="tiny muted">{Math.round((active.value / total) * 100)}%</div>}
      </div>
    </div>
  );
}

const roundTop = (x: number, y: number, w: number, h: number, r: number) => {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
};

/** Vertical bars with a tooltip. Marks are thin, 4px-rounded at the top, baseline-anchored. */
export function Bars({ values, labels, color = 'var(--cat-1)', highlight, highlightColor = 'var(--brass)', height = 150, unit }: {
  values: number[]; labels: string[]; color?: string; highlight?: number; highlightColor?: string; height?: number; unit?: (i: number) => string;
}) {
  const hide = useStore((s) => s.settings.hideAmounts);
  const [sel, setSel] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const W = 340, pad = 6, base = height - 20;
  const n = values.length;
  const max = Math.max(...values, 1);
  const slot = (W - pad * 2) / n;
  const bw = Math.max(4, Math.min(26, slot * 0.62));
  const every = Math.ceil(n / 8);
  const pick = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const i = Math.floor(((e.clientX - r.left) / r.width * W - pad) / slot);
    setSel(i >= 0 && i < n ? i : null);
  };
  const s = sel != null ? sel : null;
  return (
    <div className="chart" ref={box} style={{ position: 'relative' }} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setSel(null)}>
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label="Spending chart">
        {[0.5, 1].map((f) => <line key={f} x1={pad} x2={W - pad} y1={base - (base - 14) * f} y2={base - (base - 14) * f} stroke="var(--track)" strokeDasharray="3 5" />)}
        <text x={pad} y={10}>{hide ? '' : fmtMoney(max)}</text>
        {values.map((v, i) => {
          const h = Math.max(v > 0 ? 3 : 0, (v / max) * (base - 14));
          const x = pad + i * slot + (slot - bw) / 2;
          const on = s === i || highlight === i;
          return (
            <motion.path key={i} d={roundTop(x, base - h, bw, h, 4)} fill={highlight === i ? highlightColor : color}
              initial={{ opacity: 0, scaleY: 0 }} animate={{ opacity: s == null || on ? 1 : 0.45, scaleY: 1 }}
              style={{ transformOrigin: `${x + bw / 2}px ${base}px` }}
              transition={{ delay: Math.min(i * 0.012, 0.4), duration: 0.5 }} />
          );
        })}
        <line x1={pad} x2={W - pad} y1={base} y2={base} stroke="var(--line2)" />
        {labels.map((l, i) => (i % every === 0 ? <text key={i} x={pad + i * slot + slot / 2} y={height - 4} textAnchor="middle">{l}</text> : null))}
      </svg>
      {s != null && (
        <div className="tip" style={{ left: `${((pad + s * slot + slot / 2) / W) * 100}%`, top: `${((base - (values[s] / max) * (base - 14)) / height) * 100}%` }}>
          {unit ? unit(s) : labels[s]} · {hide ? '•••' : fmtMoney(values[s])}
        </div>
      )}
    </div>
  );
}

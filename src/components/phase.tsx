import { AlarmClock, BellRing, CalendarClock, CheckCircle2, Flame, Hourglass, Layers, Moon, Receipt, Timer, type LucideIcon } from 'lucide-react';
import { phaseInfo, type Phase } from '../lib/billstate';
import { vars } from './ui';

/** Every phase has an icon and a word as well as a colour, so nothing depends on colour alone. */
export const PHASE_ICON: Record<Phase, LucideIcon> = {
  overdue: Flame, today: BellRing, d1: AlarmClock, d3: Timer, d7: Hourglass, billed: Receipt, unbilled: Layers, paid: CheckCircle2, unused: Moon, scheduled: CalendarClock
};

export function PhasePill({ phase, text }: { phase: Phase; text?: string }) {
  const i = phaseInfo(phase);
  const Icon = PHASE_ICON[phase];
  return <span className="ph-pill" style={vars({ '--c': i.color })}><Icon strokeWidth={2.4} />{text ?? i.label}</span>;
}

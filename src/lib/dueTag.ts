import type { CardState } from './cycle';
import { fmtDate } from './dates';

export type Tone = 'bad' | 'warn' | 'good' | 'calm';
export interface DueTag { text: string; short: string; tone: Tone }

/** "Due in 8 days" / "Bill paid" / "Overdue 6d" for a card, with a colour tone. Used on the Cards stack and the pop-out. */
export function dueTag(st: CardState): DueTag {
  const owing = st.billedDue > 0.005 && st.dueDate != null && st.daysToDue != null;
  if (owing) {
    const d = st.daysToDue!;
    const tone: Tone = d <= 3 ? 'bad' : d <= 10 ? 'warn' : 'calm';
    const text = d < 0 ? `Overdue ${-d}d` : d === 0 ? 'Due today' : `Due in ${d} day${d === 1 ? '' : 's'}`;
    return { text, short: `Due ${fmtDate(st.dueDate!)}`, tone };
  }
  if (st.billedTotal > 0.005) return { text: 'Bill paid', short: 'Paid', tone: 'good' };
  return { text: 'No bill yet', short: '', tone: 'calm' };
}

/** 1 → "1st", 2 → "2nd", 3 → "3rd", 11 → "11th" */
export function ordinal(n: number): { n: number; sfx: string } {
  const t = n % 100;
  const sfx = t >= 11 && t <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return { n, sfx };
}

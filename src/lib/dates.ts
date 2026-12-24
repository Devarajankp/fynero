import type { ISO } from '../data/types';

const pad = (n: number) => String(n).padStart(2, '0');

export function toISO(d: Date): ISO {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Today in the device's local time zone. */
export function todayISO(): ISO {
  return toISO(new Date());
}

export function parts(s: ISO): { y: number; m: number; d: number } {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

export function dayNum(s: ISO): number {
  const { y, m, d } = parts(s);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function fromDayNum(n: number): ISO {
  const d = new Date(n * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export const addDays = (s: ISO, n: number): ISO => fromDayNum(dayNum(s) + n);
/** a − b in whole days */
export const diffDays = (a: ISO, b: ISO): number => dayNum(a) - dayNum(b);

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function clampedDate(y: number, m: number, day: number): ISO {
  const d = Math.max(1, Math.min(day, daysInMonth(y, m)));
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function addMonths(y: number, m: number, delta: number): { y: number; m: number } {
  const idx = y * 12 + (m - 1) + delta;
  return { y: Math.floor(idx / 12), m: (idx % 12) + 1 };
}

export const monthKey = (s: ISO) => s.slice(0, 7);
export const yearOf = (s: ISO) => Number(s.slice(0, 4));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const monthName = (m: number, long = false) => (long ? MONTHS_LONG : MONTHS)[m - 1];

/** "24 Nov" or "24 Nov 2026" */
export function fmtDate(s: ISO, withYear = false): string {
  const { y, m, d } = parts(s);
  return `${d} ${MONTHS[m - 1]}${withYear ? ' ' + y : ''}`;
}

export function weekday(s: ISO): string {
  return WEEKDAYS[new Date(dayNum(s) * 86400000).getUTCDay()];
}

/** Friendly relative label for a day header. */
export function fmtDayHeader(s: ISO, today: ISO): string {
  const diff = diffDays(today, s);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  const { y } = parts(s);
  return `${weekday(s)}, ${fmtDate(s, y !== parts(today).y)}`;
}

export function fmtMonthYear(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS_LONG[m - 1]} ${y}`;
}

export function daysLabel(n: number): string {
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

// The time of day your reminders are sent ("09:00", 24 hour, in your own time zone).
export const DEFAULT_REMIND = '09:00';

/** A safe "HH:MM" from anything; unreadable text means 09:00. */
export function normTime(t: unknown): string {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(t ?? '').trim());
  return m ? `${String(Number(m[1])).padStart(2, '0')}:${m[2]}` : DEFAULT_REMIND;
}

/** "18:30" → "6:30 PM" */
export function time12(t: string): string {
  const [h, m] = normTime(t).split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Quick picks shown under the time box. */
export const TIME_PRESETS: { t: string; label: string }[] = [
  { t: '07:00', label: '7 AM' }, { t: '09:00', label: '9 AM' }, { t: '12:00', label: '12 PM' }, { t: '18:00', label: '6 PM' }, { t: '21:00', label: '9 PM' }
];

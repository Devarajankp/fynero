import type { Account, ISO, Statement } from '../data/types';
import { addDays } from './dates';
import { buildCycles } from './cycle';

const day = (d: ISO) => d.replace(/-/g, '');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');

/**
 * Due dates for the next year as a calendar file, so the phone's own calendar can remind you while Fynero is closed.
 * Dates and card names only: no amounts and no transactions.
 */
export function dueDatesICS(accounts: Account[], statements: Statement[], today: ISO, daysBefore = 2): { text: string; count: number } {
  const events: string[] = [];
  const end = addDays(today, 366);
  for (const a of accounts) {
    if (a.kind !== 'credit' || a.archived) continue;
    const name = `${a.bank}${a.last4 ? ` ••${a.last4}` : ''}`;
    for (const c of buildCycles(a, statements, today, end)) {
      if (c.due < today || c.due > end) continue;
      events.push([
        'BEGIN:VEVENT', `UID:${a.id}-${c.key}@fynero`, `DTSTAMP:${day(today)}T000000Z`,
        `DTSTART;VALUE=DATE:${day(c.due)}`, `DTEND;VALUE=DATE:${day(addDays(c.due, 1))}`,
        `SUMMARY:${esc(`${name} card bill due`)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`${name} card bill due soon`)}`, `TRIGGER:-P${daysBefore}D`, 'END:VALARM',
        'END:VEVENT'
      ].join('\r\n'));
    }
  }
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fynero//Due dates//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR', ''].join('\r\n');
  return { text, count: events.length };
}

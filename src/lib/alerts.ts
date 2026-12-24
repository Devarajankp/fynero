import type { Account, ISO, Settlement, Settings, Statement, Tag, Txn } from '../data/types';
import { cardState, limitGroupStates, personLedger, statusFor, type CardState } from './cycle';
import { fmtDate } from './dates';
import { fmtMoney } from './format';

export interface Alert {
  id: string; // stable key (used to dedupe local notifications)
  level: 'bad' | 'serious' | 'warn' | 'info' | 'good';
  title: string;
  body: string;
  accountId?: string;
  tab?: 'home' | 'bills' | 'credits';
}

export function buildAlerts(
  accounts: Account[], txns: Txn[], tags: Tag[], settlements: Settlement[], settings: Settings, today: ISO, statements: Statement[] = []
): Alert[] {
  const out: Alert[] = [];
  const map = new Map(accounts.map((a) => [a.id, a]));
  const states = new Map<string, CardState>();
  const cards = accounts.filter((a) => a.kind === 'credit' && !a.archived);
  for (const a of cards) {
    const s = cardState(a, txns, today, statements);
    states.set(a.id, s);
    const label = `${a.bank} ${a.name}`.trim();
    // a due / overdue alert only ever exists for a statement that has been generated and is still unpaid
    if (s.billedDue > 0 && s.dueDate != null && s.daysToDue != null) {
      const lvl = statusFor(s.daysToDue);
      const stmt = fmtDate(s.lastStmt);
      if (lvl === 'overdue') {
        out.push({ id: `overdue:${a.id}:${s.lastStmt}`, level: 'bad', title: `${label} bill is overdue`, body: `${fmtMoney(s.billedDue)} from your ${stmt} statement was due on ${fmtDate(s.dueDate)}. Pay now to avoid late fees.`, accountId: a.id, tab: 'bills' });
      } else if (s.daysToDue <= 7) {
        out.push({
          id: `due:${a.id}:${s.lastStmt}:${Math.min(s.daysToDue, 7)}`, level: lvl === 'urgent' ? 'serious' : 'warn',
          title: s.daysToDue === 0 ? `${label} bill is due today` : `${label} bill due in ${s.daysToDue} day${s.daysToDue === 1 ? '' : 's'}`,
          body: `${fmtMoney(s.billedDue)} left to pay on your ${stmt} statement. Due ${fmtDate(s.dueDate)}.`, accountId: a.id, tab: 'bills'
        });
      }
    }
    if (s.daysSinceStmt === 0 && s.billedTotal > 0) {
      out.push({ id: `stmt:${a.id}:${s.lastStmt}`, level: 'info', title: `${label} statement generated`, body: `${fmtMoney(s.billedTotal)} billed. Due on ${fmtDate(s.lastDue)}.`, accountId: a.id, tab: 'bills' });
    }
  }

  // high usage: once per shared limit, once per card that has its own limit
  const limitPct = settings.notify.utilization;
  if (limitPct > 0) {
    const groups = limitGroupStates(settings.limitGroups, accounts, states);
    const done = new Set<string>();
    for (const a of cards) {
      const g = groups.get(a.id);
      if (g) {
        if (done.has(g.id)) continue;
        done.add(g.id);
        if (g.utilization * 100 >= limitPct) {
          out.push({ id: `util:g:${g.id}:${today.slice(0, 7)}`, level: 'serious', title: `${g.name} shared limit is ${Math.round(g.utilization * 100)}% used`, body: `Only ${fmtMoney(Math.max(0, g.available))} of the shared ${fmtMoney(g.limit)} limit is left.`, accountId: a.id, tab: 'home' });
        }
        continue;
      }
      const s = states.get(a.id)!;
      if (s.utilization * 100 >= limitPct) {
        out.push({ id: `util:${a.id}:${today.slice(0, 7)}`, level: 'serious', title: `${`${a.bank} ${a.name}`.trim()} usage is ${Math.round(s.utilization * 100)}%`, body: `Only ${fmtMoney(Math.max(0, s.available))} of your limit is left.`, accountId: a.id, tab: 'home' });
      }
    }
  }
  if (settings.features.people) {
    for (const t of tags) {
      if (t.archived) continue;
      const l = personLedger(t, txns, settlements, map, today, statements);
      if (l.overdue) {
        out.push({ id: `person:${t.id}:${today.slice(0, 7)}`, level: 'warn', title: `${t.name} still owes ${fmtMoney(l.outstanding)}`, body: `The card bill for their spend is already due. Send a reminder.`, tab: 'credits' });
      }
    }
  }
  const rank = { bad: 0, serious: 1, warn: 2, info: 3, good: 4 } as const;
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

// Fynero — push notification sender (Supabase Edge Function, Deno)
//
// Called every 15 minutes by pg_cron (header x-cron-secret) and by the app's
// "Send test" button (header Authorization: Bearer <user token>).
// Each person picks their own reminder time in Settings (notify.time, default 09:00 in their time zone).
// A run only does something for a person once their time has been reached today, and only once per day.
//
// Secrets to set (Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:you@example.com), CRON_SECRET
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
//
// Deploy with "Verify JWT" turned OFF (we check the secret / token ourselves).
//
// HOW THE NUMBERS STAY CORRECT
// The block between "PURE LOGIC: START" and "PURE LOGIC: END" is a copy of the billing rules in
// src/lib/cycle.ts (statement dates, per-statement edits, "bill on a later statement" pins,
// payments, shared limits). It has no imports on purpose, so one automated test (tests/notify.test.ts)
// can run this exact text next to the app's own engine and fail if they ever disagree.
// Only ever send a "bill due" reminder for a statement that has been GENERATED and is still unpaid.

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

// ===== PURE LOGIC: START ===================================================================
type ISO = string;
export interface AccountIn { id: string; kind: string; bank: string; name: string; billingDay: number; dueDays: number; openingBalance: number; limit: number; archived: boolean }
export interface TxnIn { accountId: string; date: ISO; amount: number; type: string; billedOn: ISO | null }
export interface StatementIn { accountId: string; cycle: ISO; stmtDate: ISO | null; dueDate: ISO | null; billed: number | null }
export interface GroupIn { id: string; name: string; limit: number; cardIds: string[] }
export interface Msg { key: string; title: string; body: string; url: string }

const pad = (n: number) => String(n).padStart(2, '0');
const dayNum = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
const fromDayNum = (n: number) => { const d = new Date(n * 864e5); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const addDays = (s: string, n: number) => fromDayNum(dayNum(s) + n);
const diffDays = (a: string, b: string) => dayNum(a) - dayNum(b);
const dim = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const clamp = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(Math.max(1, Math.min(d, dim(y, m))))}`;
const addMonths = (y: number, m: number, k: number) => { const i = y * 12 + (m - 1) + k; return { y: Math.floor(i / 12), m: (i % 12) + 1 }; };
const parts = (s: string) => { const [y, m, d] = s.split('-').map(Number); return { y, m, d }; };
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const EPS = 0.005;

function lastStatementDate(bd: number, today: ISO): ISO {
  const { y, m } = parts(today);
  const a = clamp(y, m, bd);
  if (a <= today) return a;
  const p = addMonths(y, m, -1);
  return clamp(p.y, p.m, bd);
}
function nextStatementAfter(bd: number, ref: ISO): ISO {
  const { y, m } = parts(lastStatementDate(bd, ref));
  const n = addMonths(y, m, 1);
  return clamp(n.y, n.m, bd);
}
function prevStatementBefore(bd: number, stmt: ISO): ISO {
  const { y, m } = parts(stmt);
  const p = addMonths(y, m, -1);
  return clamp(p.y, p.m, bd);
}
function statementDateFor(bd: number, d: ISO): ISO {
  const last = lastStatementDate(bd, d);
  return last === d ? last : nextStatementAfter(bd, d);
}

interface Cycle { key: ISO; stmt: ISO; due: ISO; billed: number | null }

/** Same cycles as the app: normal billing-day dates, with any per-statement edits applied. */
function buildCycles(acc: AccountIn, statements: StatementIn[], lo: ISO, hi: ISO): Cycle[] {
  const bd = acc.billingDay || 1;
  const ov = new Map<string, StatementIn>();
  for (const s of statements) if (s.accountId === acc.id) ov.set(s.cycle, s);
  const floor = addDays(hi, -3650);
  let key = prevStatementBefore(bd, statementDateFor(bd, lo < floor ? floor : lo));
  let prev = prevStatementBefore(bd, key);
  const out: Cycle[] = [];
  for (let guard = 0; guard < 700; guard++) {
    const o = ov.get(key);
    let stmt = o?.stmtDate || key;
    if (stmt <= prev) stmt = addDays(prev, 1); // never let two statements overlap
    out.push({ key, stmt, due: o?.dueDate || addDays(stmt, acc.dueDays), billed: o?.billed ?? null });
    prev = stmt;
    if (stmt >= hi && key >= hi) break;
    key = nextStatementAfter(bd, key);
  }
  return out;
}

/** Which cycle a spend is billed on. Payments always go by date; spends honour "bill on a later statement". */
function cycleIndexOf(t: TxnIn, cycles: Cycle[]): number {
  if (t.billedOn && t.type !== 'payment') {
    const i = cycles.findIndex((c) => c.key === t.billedOn || c.stmt === t.billedOn);
    if (i >= 0) return i;
  }
  let lo = 0, hi = cycles.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cycles[mid].stmt >= t.date) hi = mid; else lo = mid + 1;
  }
  return lo;
}

export interface Facts {
  outstanding: number;
  lastStmt: ISO; lastKey: ISO; lastDue: ISO;
  daysSinceStmt: number;
  billedTotal: number; billedDue: number; unbilled: number;
  dueDate: ISO | null; daysToDue: number | null;
}

/** Where one credit card stands today (same rules as cardState() in the app). */
export function cardFacts(acc: AccountIn, all: TxnIn[], today: ISO, statements: StatementIn[]): Facts {
  const txns = all.filter((t) => t.accountId === acc.id && t.date <= today);
  let lo = today;
  for (const t of txns) { if (t.date < lo) lo = t.date; if (t.billedOn && t.billedOn < lo) lo = t.billedOn; }
  const cycles = buildCycles(acc, statements, lo, addDays(today, 62));
  let li = 0;
  for (let i = 0; i < cycles.length; i++) if (cycles[i].stmt <= today) li = i;
  const lastC = cycles[li];

  let outstanding = acc.openingBalance, atStmt = acc.openingBalance, paymentsAfter = 0;
  for (const t of txns) {
    const d = t.type === 'expense' ? t.amount : -t.amount;
    outstanding += d;
    if (t.type === 'payment') { if (t.date <= lastC.stmt) atStmt += d; else paymentsAfter += t.amount; }
    else if (cycleIndexOf(t, cycles) <= li) atStmt += d;
  }
  outstanding = round2(outstanding);
  const computed = round2(Math.max(0, atStmt));
  const billedTotal = lastC.billed != null ? round2(lastC.billed) : computed;
  const billedDue = round2(Math.max(0, billedTotal - paymentsAfter));
  const unbilled = round2(outstanding - billedDue);
  const unpaid = billedDue > EPS;
  return {
    outstanding, lastStmt: lastC.stmt, lastKey: lastC.key, lastDue: lastC.due,
    daysSinceStmt: diffDays(today, lastC.stmt), billedTotal, billedDue, unbilled,
    dueDate: unpaid ? lastC.due : null, daysToDue: unpaid ? diffDays(lastC.due, today) : null
  };
}

const inr = (n: number) => '₹' + new Intl.NumberFormat('en-IN', { minimumFractionDigits: Math.abs(n - Math.round(n)) < 0.005 ? 0 : 2, maximumFractionDigits: 2 }).format(n);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (s: string) => { const { m, d } = parts(s); return `${d} ${MONTHS[m - 1]}`; };

/** Cards that share one limit: only groups with 2+ live credit cards, a card in at most one group (same as validGroups() in the app). */
function liveGroups(groups: GroupIn[] | undefined, accounts: AccountIn[]): GroupIn[] {
  const live = new Map(accounts.filter((a) => a.kind === 'credit' && !a.archived).map((a) => [a.id, a]));
  const taken = new Set<string>();
  const out: GroupIn[] = [];
  for (const g of groups ?? []) {
    const ids = (g.cardIds ?? []).filter((id) => live.has(id) && !taken.has(id));
    if (ids.length < 2) continue;
    ids.forEach((id) => taken.add(id));
    out.push({ ...g, cardIds: ids, limit: g.limit > 0 ? g.limit : Math.max(...ids.map((id) => live.get(id)!.limit)) });
  }
  return out;
}

/** How many bills are generated and still unpaid. This is the number shown on the app icon. */
export function unpaidBills(accounts: AccountIn[], txns: TxnIn[], statements: StatementIn[], today: ISO): number {
  let n = 0;
  for (const a of accounts) if (a.kind === 'credit' && !a.archived && cardFacts(a, txns, today, statements).billedDue > EPS) n++;
  return n;
}

/**
 * The reminders to send today.
 * "Bill due" / "overdue" are ONLY sent for a statement that already exists and still has an unpaid amount.
 * Spends that are still collecting for the next statement (unbilled) never trigger a due reminder.
 */
export function buildMessages(
  accounts: AccountIn[], txns: TxnIn[], statements: StatementIn[],
  settings: { notify?: { enabled?: boolean; dueDays?: number[]; statement?: boolean; overdue?: boolean; utilization?: number }; limitGroups?: GroupIn[] },
  today: ISO
): Msg[] {
  const n = settings?.notify ?? {};
  if (n.enabled === false) return [];
  const dueDays: number[] = Array.isArray(n.dueDays) ? n.dueDays : [5, 2, 0];
  const lim = Number(n.utilization ?? 80);
  const out: Msg[] = [];
  const facts = new Map<string, Facts>();

  for (const a of accounts) {
    if (a.kind !== 'credit' || a.archived) continue;
    const f = cardFacts(a, txns, today, statements);
    facts.set(a.id, f);
    const label = `${a.bank} ${a.name}`.trim();

    if (f.billedDue > EPS && f.dueDate != null && f.daysToDue != null) {
      const stmt = fmtDate(f.lastStmt);
      if (f.daysToDue < 0) {
        if (n.overdue !== false) out.push({ key: `overdue:${a.id}:${f.lastKey}:${today}`, title: `⚠️ ${label} bill is overdue`, body: `${inr(f.billedDue)} from your ${stmt} statement was due on ${fmtDate(f.dueDate)}. Pay now to avoid late fees.`, url: '/#/bills' });
      } else if (dueDays.includes(f.daysToDue)) {
        out.push({
          key: `due:${a.id}:${f.lastKey}:${f.daysToDue}`,
          title: f.daysToDue === 0 ? `🔔 ${label} bill is due today` : `🔔 ${label} bill due in ${f.daysToDue} day${f.daysToDue === 1 ? '' : 's'}`,
          body: `${inr(f.billedDue)} left to pay on your ${stmt} statement. Due ${fmtDate(f.dueDate)}.`, url: '/#/bills'
        });
      }
    }
    if (n.statement !== false && f.daysSinceStmt === 0 && f.billedTotal > EPS) {
      out.push({ key: `stmt:${a.id}:${f.lastKey}`, title: `🧾 ${label} statement generated`, body: `${inr(f.billedTotal)} billed. Due on ${fmtDate(f.lastDue)}.`, url: '/#/bills' });
    }
  }

  // high-usage alerts: one per shared limit, one per card that has its own limit
  if (lim > 0) {
    const month = today.slice(0, 7);
    const linked = new Set<string>();
    for (const g of liveGroups(settings?.limitGroups, accounts)) {
      g.cardIds.forEach((id) => linked.add(id));
      const used = round2(g.cardIds.reduce((s, id) => s + Math.max(0, facts.get(id)?.outstanding ?? 0), 0));
      if (g.limit > 0 && (used / g.limit) * 100 >= lim) {
        out.push({ key: `util:g:${g.id}:${month}`, title: `📊 ${g.name} shared limit is ${Math.round((used / g.limit) * 100)}% used`, body: `Only ${inr(Math.max(0, round2(g.limit - used)))} of the shared ${inr(g.limit)} limit is left.`, url: '/#/home' });
      }
    }
    for (const a of accounts) {
      const f = facts.get(a.id);
      if (!f || linked.has(a.id) || !(a.limit > 0)) continue;
      const used = Math.max(0, f.outstanding);
      if ((used / a.limit) * 100 >= lim) {
        out.push({ key: `util:${a.id}:${month}`, title: `📊 ${`${a.bank} ${a.name}`.trim()} usage is ${Math.round((used / a.limit) * 100)}%`, body: `Only ${inr(Math.max(0, round2(a.limit - used)))} of your limit is left.`, url: '/#/home' });
      }
    }
  }
  return out;
}

/** "09:30" → minutes after midnight. Anything unreadable means 09:00. */
export function reminderMinutes(t: unknown): number {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(t ?? '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : 9 * 60;
}
/** True once the person's own clock has reached their reminder time. */
export function reminderTimeReached(t: unknown, nowMinutes: number): boolean {
  return nowMinutes >= reminderMinutes(t);
}
// ===== PURE LOGIC: END =====================================================================

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false }
});
webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!
);

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const todayIn = (tz: string) => {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date()); }
  catch { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()); }
};

/** Minutes since midnight right now in that time zone. */
const nowMinutesIn = (tz: string) => {
  const read = (zone: string) => {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    return Number(p.find((x) => x.type === 'hour')?.value ?? 0) * 60 + Number(p.find((x) => x.type === 'minute')?.value ?? 0);
  };
  try { return read(tz); } catch { return read('Asia/Kolkata'); }
};

// database rows (snake_case) → the shapes the logic above expects
// deno-lint-ignore no-explicit-any
type Row = any;
const toAccount = (r: Row): AccountIn => ({ id: r.id, kind: r.kind, bank: r.bank ?? '', name: r.name ?? '', billingDay: Number(r.billing_day), dueDays: Number(r.due_days), openingBalance: Number(r.opening_balance ?? 0), limit: Number(r.credit_limit ?? 0), archived: !!r.archived });
const toTxn = (r: Row): TxnIn => ({ accountId: r.account_id, date: r.date, amount: Number(r.amount), type: r.type, billedOn: r.billed_on ?? null });
const toStatement = (r: Row): StatementIn => ({ accountId: r.account_id, cycle: r.cycle, stmtDate: r.stmt_date ?? null, dueDate: r.due_date ?? null, billed: r.billed == null ? null : Number(r.billed) });

async function fetchAll(table: string, userId: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select('*').eq('user_id', userId).order('id').range(from, from + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

interface Result { id: string; ok: boolean; status?: number; removed?: boolean }

/** Sends to every device and reports, per device, whether the push service accepted it. Dead devices (404/410) are removed. */
async function pushTo(subs: Row[], payload: Record<string, unknown>): Promise<Result[]> {
  const results: Result[] = [];
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 12 });
      results.push({ id: s.id, ok: true });
    // deno-lint-ignore no-explicit-any
    } catch (e: any) {
      const status = Number(e?.statusCode) || undefined;
      if (status === 404 || status === 410) {
        await sb.from('push_subscriptions').delete().eq('id', s.id);
        results.push({ id: s.id, ok: false, status, removed: true });
      } else {
        console.error('push failed', status, e?.body);
        results.push({ id: s.id, ok: false, status });
      }
    }
  }
  return results;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const secret = req.headers.get('x-cron-secret');
    const isCron = !!secret && secret === Deno.env.get('CRON_SECRET');

    // --- test button from the app (user token) ---
    if (!isCron) {
      const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
      const { data: u } = await sb.auth.getUser(token);
      if (!u?.user) return json({ error: 'unauthorised' }, 401);
      const { data: subs, error: subErr } = await sb.from('push_subscriptions').select('*').eq('user_id', u.user.id);
      if (subErr) {
        // most often: "permission denied for table push_subscriptions" → the service_role grants at the end of 01_schema.sql were not run
        console.error('read subscriptions failed', subErr);
        return json({ sent: 0, error: subErr.message, note: `The server could not read your devices (${subErr.message}). Run the grants at the bottom of 01_schema.sql in the Supabase SQL Editor.` });
      }
      if (!subs?.length) return json({ sent: 0, results: [], note: 'No device is subscribed yet. Turn notifications on in Settings first.' });
      const [{ data: prof }, accounts, txns, statements] = await Promise.all([
        sb.from('profiles').select('settings').eq('user_id', u.user.id).maybeSingle(),
        fetchAll('accounts', u.user.id), fetchAll('transactions', u.user.id), fetchAll('statements', u.user.id)
      ]);
      const today = todayIn(prof?.settings?.timezone ?? 'Asia/Kolkata');
      const count = unpaidBills(accounts.map(toAccount), txns.map(toTxn), statements.map(toStatement), today);
      const results = await pushTo(subs, { title: '✅ Fynero push works', body: 'You will get bill reminders like this on this device.', url: '/#/bills', tag: 'neocard-test', count });
      const sent = results.filter((r) => r.ok).length;
      return json({ sent, results, note: sent ? `Delivered to ${sent} of ${subs.length} device${subs.length === 1 ? '' : 's'}` : 'Found your devices but the push service refused every one. Turn notifications off and on again in Settings.' });
    }

    // --- daily run ---
    const { data: allSubs, error } = await sb.from('push_subscriptions').select('*');
    if (error) throw error;
    const byUser = new Map<string, Row[]>();
    for (const s of allSubs ?? []) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);

    let sentTotal = 0, users = 0, processed = 0;
    for (const [userId, subs] of byUser) {
      users++;
      // the person's own time zone and reminder time (Settings → Reminders)
      const { data: prof } = await sb.from('profiles').select('settings').eq('user_id', userId).maybeSingle();
      const settings = prof?.settings ?? {};
      const tz = settings.timezone ?? 'Asia/Kolkata';
      const today = todayIn(tz);
      if (!reminderTimeReached(settings.notify?.time, nowMinutesIn(tz))) continue; // not their time yet today
      const runKey = `run:${today}`;
      const { data: ran } = await sb.from('notification_log').select('key').eq('user_id', userId).eq('key', runKey).maybeSingle();
      if (ran) continue; // already done today
      const [accountRows, txnRows, statementRows] = await Promise.all([
        fetchAll('accounts', userId), fetchAll('transactions', userId), fetchAll('statements', userId)
      ]);
      processed++;
      const accounts = accountRows.map(toAccount), txns = txnRows.map(toTxn), statements = statementRows.map(toStatement);
      const count = unpaidBills(accounts, txns, statements, today);
      for (const m of buildMessages(accounts, txns, statements, settings, today)) {
        // claim the key first so a retry never double-sends
        const { error: e } = await sb.from('notification_log').insert({ user_id: userId, key: m.key });
        if (e) continue; // already sent
        sentTotal += (await pushTo(subs, { title: m.title, body: m.body, url: m.url, tag: m.key, count })).filter((r) => r.ok).length;
      }
      // mark today as done, and tidy the markers of earlier days
      await sb.from('notification_log').upsert({ user_id: userId, key: runKey }, { onConflict: 'user_id,key', ignoreDuplicates: true });
      await sb.from('notification_log').delete().eq('user_id', userId).like('key', 'run:%').lt('key', `run:${addDays(today, -3)}`);
    }
    return json({ ok: true, users, processed, sent: sentTotal });
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});

import type { Snapshot, Settings, TableName } from './types';
import { sb } from '../lib/supabase';

export interface Repo {
  mode: 'local' | 'cloud';
  load(): Promise<Snapshot>;
  save(table: TableName, rows: unknown[]): Promise<void>;
  remove(table: TableName, ids: string[]): Promise<void>;
  /** Save ONLY the changed settings keys. `full` is used just to create a profile row that does not exist yet; it never replaces an existing one. */
  patchSettings(patch: Partial<Settings>, full: Settings): Promise<void>;
  wipe(): Promise<void>;
}

// ---------- local: the offline edition (VITE_OFFLINE=1) and test builds. Data stays in this browser. ----------

const KEY = 'neocard.local.v1';
const empty = (): Snapshot => ({ accounts: [], tags: [], txns: [], settlements: [], statements: [], settings: null });

function readLocal(): Snapshot {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    return { ...empty(), ...JSON.parse(raw) };
  } catch {
    return empty();
  }
}
function writeLocal(s: Snapshot) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export const localRepo: Repo = {
  mode: 'local',
  async load() { return readLocal(); },
  async save(table, rows) {
    const s = readLocal();
    const list = s[table] as { id: string }[];
    for (const r of rows as { id: string }[]) {
      const i = list.findIndex((x) => x.id === r.id);
      if (i >= 0) list[i] = r; else list.push(r);
    }
    writeLocal(s);
  },
  async remove(table, ids) {
    const s = readLocal();
    (s as unknown as Record<string, unknown[]>)[table] = (s[table] as { id: string }[]).filter((x) => !ids.includes(x.id));
    writeLocal(s);
  },
  async patchSettings(_patch, full) {
    const s = readLocal();
    s.settings = full;
    writeLocal(s);
  },
  async wipe() { const keep = readLocal().settings; writeLocal({ ...empty(), settings: keep }); }
};

// ---------- Supabase ----------

type Row = Record<string, unknown>;
const MAP: Record<TableName, { table: string; cols: [string, string][] }> = {
  accounts: {
    table: 'accounts',
    cols: [['id', 'id'], ['kind', 'kind'], ['bank', 'bank'], ['name', 'name'], ['last4', 'last4'], ['network', 'network'],
      ['holder', 'holder'], ['limit', 'credit_limit'], ['billingDay', 'billing_day'], ['dueDays', 'due_days'],
      ['openingBalance', 'opening_balance'], ['theme', 'theme'], ['pattern', 'pattern'], ['helpline', 'helpline'],
      ['archived', 'archived'], ['sortOrder', 'sort_order'], ['createdAt', 'created_at']]
  },
  tags: {
    table: 'tags',
    cols: [['id', 'id'], ['name', 'name'], ['emoji', 'emoji'], ['color', 'color'], ['phone', 'phone'], ['note', 'note'],
      ['archived', 'archived'], ['createdAt', 'created_at']]
  },
  txns: {
    table: 'transactions',
    cols: [['id', 'id'], ['accountId', 'account_id'], ['date', 'date'], ['amount', 'amount'], ['type', 'type'],
      ['category', 'category'], ['description', 'description'], ['tagId', 'tag_id'], ['tagAmount', 'tag_amount'],
      ['groupId', 'group_id'], ['note', 'note'], ['billedOn', 'billed_on'], ['extraTags', 'tag_extra'], ['createdAt', 'created_at']]
  },
  statements: {
    table: 'statements',
    cols: [['id', 'id'], ['accountId', 'account_id'], ['cycle', 'cycle'], ['stmtDate', 'stmt_date'], ['dueDate', 'due_date'],
      ['billed', 'billed'], ['note', 'note'], ['createdAt', 'created_at']]
  },
  settlements: {
    table: 'settlements',
    cols: [['id', 'id'], ['tagId', 'tag_id'], ['accountId', 'account_id'], ['amount', 'amount'], ['date', 'date'], ['note', 'note'], ['createdAt', 'created_at']]
  }
};
const NUMERIC = new Set(['limit', 'billingDay', 'dueDays', 'openingBalance', 'sortOrder', 'amount', 'tagAmount', 'billed']);
const NULLABLE = new Set(['tagId', 'tagAmount', 'extraTags', 'groupId', 'billedOn', 'stmtDate', 'dueDate', 'billed', 'accountId']);
/** Becomes true once the database has shown us a tag_extra column (the multi-person SQL has been run). */
let extraColumn = false;

/**
 * Extra payment facts ride in the note column so the database needs no new column:
 * `{billed}` / `{unbilled}` (a part-payment), `{cash}` / `{bank}` / `{split}` (how it was paid) and `{tx:id,id}` (the spends it was for).
 */
const TOKEN_RE = /^\{(billed|unbilled|cash|bank|split|tx:[^}]*)\}\s?/;
export const noteWithTokens = (o: { part?: unknown; method?: unknown; txnIds?: unknown; note?: unknown }): string => {
  const ids = Array.isArray(o.txnIds) ? o.txnIds.filter((x): x is string => typeof x === 'string' && !/[},\s]/.test(x)) : [];
  const pre = [
    o.part === 'billed' || o.part === 'unbilled' ? `{${o.part}}` : '',
    o.method === 'cash' || o.method === 'bank' || o.method === 'split' ? `{${o.method}}` : '',
    ids.length ? `{tx:${ids.join(',')}}` : ''
  ].join('');
  return pre ? `${pre} ${String(o.note ?? '')}`.trimEnd() : String(o.note ?? '');
};
export const toDb = (t: TableName, o: Row): Row => {
  const r: Row = {};
  for (const [c, s] of MAP[t].cols) {
    if (o[c] === undefined) continue;
    if (t === 'settlements' && c === 'accountId' && o[c] == null) continue; // older databases do not have this column yet
    if (t === 'txns' && c === 'extraTags') { // several people on one spend: older databases do not have this column yet
      const v = o[c];
      if (Array.isArray(v) && v.length) r[s] = v;
      else if (extraColumn) r[s] = null;
      continue;
    }
    r[s] = o[c];
  }
  if (t === 'settlements' && (o.part || o.method || (Array.isArray(o.txnIds) && o.txnIds.length))) r.note = noteWithTokens(o);
  return r;
};
export const fromDb = (t: TableName, r: Row): Row => {
  const o: Row = {};
  if (t === 'txns' && 'tag_extra' in r) extraColumn = true;
  for (const [c, s] of MAP[t].cols) {
    const v = r[s];
    o[c] = NUMERIC.has(c) && v != null ? Number(v) : v ?? (NULLABLE.has(c) ? null : v);
  }
  if (t === 'settlements' && typeof o.note === 'string') {
    let note: string = o.note;
    let m = TOKEN_RE.exec(note);
    while (m) {
      const k = m[1];
      if (k === 'billed' || k === 'unbilled') o.part = k;
      else if (k === 'cash' || k === 'bank' || k === 'split') o.method = k;
      else o.txnIds = k.slice(3).split(',').filter(Boolean);
      note = note.slice(m[0].length);
      m = TOKEN_RE.exec(note);
    }
    o.note = note;
  }
  return o;
};

async function fetchAll(table: string): Promise<Row[]> {
  const out: Row[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await sb!.from(table).select('*').order('id').range(from, from + size - 1);
    if (error) throw error;
    out.push(...((data ?? []) as Row[]));
    if (!data || data.length < size) break;
  }
  return out;
}

export const cloudRepo: Repo = {
  mode: 'cloud',
  async load() {
    if (!sb) throw new Error('Supabase is not configured');
    const [a, t, x, s, p, st] = await Promise.all([
      fetchAll('accounts'), fetchAll('tags'), fetchAll('transactions'), fetchAll('settlements'),
      sb.from('profiles').select('settings').maybeSingle(),
      // the statements table arrives with the v4 SQL; an older database simply has none yet
      fetchAll('statements').catch(() => [] as Row[])
    ]);
    if (p.error) throw p.error;
    return {
      accounts: a.map((r) => fromDb('accounts', r)) as unknown as Snapshot['accounts'],
      tags: t.map((r) => fromDb('tags', r)) as unknown as Snapshot['tags'],
      txns: x.map((r) => fromDb('txns', r)) as unknown as Snapshot['txns'],
      settlements: s.map((r) => fromDb('settlements', r)) as unknown as Snapshot['settlements'],
      statements: st.map((r) => fromDb('statements', r)) as unknown as Snapshot['statements'],
      settings: (p.data?.settings as Settings | undefined) ?? null
    };
  },
  async save(table, rows) {
    if (!rows.length) return;
    const payload = (rows as Row[]).map((r) => toDb(table, r));
    let noColumn = false;
    for (let i = 0; i < payload.length; i += 400) {
      const chunk = payload.slice(i, i + 400);
      const { error } = await sb!.from(MAP[table].table).upsert(chunk, { onConflict: 'id' });
      if (!error) continue;
      if (table === 'txns' && /tag_extra/.test(error.message ?? '')) {
        // the multi-person SQL has not been run yet: still save the spend (with its first person) and say what is missing
        const slim = chunk.map(({ tag_extra: _drop, ...rest }) => rest);
        const retry = await sb!.from(MAP[table].table).upsert(slim, { onConflict: 'id' });
        if (retry.error) throw retry.error;
        noColumn = true;
        continue;
      }
      throw error;
    }
    if (noColumn) throw new Error('Only the first person was kept. To keep everyone, run the one-time file supabase/03_multi_tag.sql in Supabase (SQL Editor).');
  },
  async remove(table, ids) {
    if (!ids.length) return;
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await sb!.from(MAP[table].table).delete().in('id', ids.slice(i, i + 200));
      if (error) throw error;
    }
  },
  async patchSettings(patch, full) {
    const { data: u } = await sb!.auth.getUser();
    if (!u.user) return;
    const uid = u.user.id;
    const cur = await sb!.from('profiles').select('settings').eq('user_id', uid).maybeSingle();
    if (cur.error) throw cur.error;
    if (!cur.data) {
      // no profile row yet: create it, but never replace one that may exist and merely was not visible to this request
      const { error } = await sb!.from('profiles').upsert({ user_id: uid, settings: full, updated_at: new Date().toISOString() }, { onConflict: 'user_id', ignoreDuplicates: true });
      if (error) throw error;
      return;
    }
    // an UPDATE of just the changed keys on top of what the server already holds: a device that is out of date,
    // or one that has only defaults in memory, can no longer wipe the rest of the profile
    const next = { ...((cur.data.settings as Partial<Settings> | null) ?? {}), ...patch };
    const { error } = await sb!.from('profiles').update({ settings: next, updated_at: new Date().toISOString() }).eq('user_id', uid);
    if (error) throw error;
  },
  async wipe() {
    // children first
    for (const t of ['statements', 'transactions', 'settlements', 'tags', 'accounts']) {
      const { error } = await sb!.from(t).delete().not('id', 'is', null);
      if (error) throw error;
    }
  }
};

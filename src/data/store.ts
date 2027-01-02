import { create } from 'zustand';
import {
  DEFAULT_SETTINGS, type Account, type ISO, type Settlement, type Settings, type Snapshot, type Statement, type Tag, type Txn
} from './types';
import { cloudRepo, localRepo, type Repo } from './repo';
import { cloudConfigured, sb } from '../lib/supabase';
import { todayISO } from '../lib/dates';
import { setDefaultCurrency, uid } from '../lib/format';
import { matchPerson } from '../lib/names';
import { isTaggedTo, withoutPerson } from '../lib/shares';
import { layerPending, pickKeys } from '../lib/settingsSync';

export interface Toast { id: number; msg: string; kind: 'ok' | 'err' | 'info'; action?: { label: string; run: () => void } }
type Phase = 'boot' | 'login' | 'ready';

interface State {
  phase: Phase;
  mode: 'local' | 'cloud';
  user: { id: string; email: string } | null;
  accounts: Account[];
  tags: Tag[];
  txns: Txn[];
  settlements: Settlement[];
  statements: Statement[];
  settings: Settings;
  today: string;
  syncing: boolean;
  online: boolean;
  locked: boolean;
  selectedId: string | null;
  toasts: Toast[];

  boot(): Promise<void>;
  signIn(email: string, password: string, captchaToken?: string): Promise<string | null>;
  signInPasskey(captchaToken?: string): Promise<string | null>;
  signOut(): Promise<void>;
  refresh(): Promise<void>;
  tick(): void;

  addAccount(a: Partial<Account> & Pick<Account, 'kind' | 'bank'>): Account;
  updateAccount(id: string, patch: Partial<Account>): void;
  /** "My order": gives the listed accounts the positions 0, 1, 2 … in one save. */
  setAccountOrder(ids: string[]): void;
  removeAccount(id: string): void;
  addTxns(rows: Partial<Txn>[]): Txn[];
  updateTxn(id: string, patch: Partial<Txn>): void;
  removeTxn(id: string): void;
  addTag(t: Partial<Tag> & Pick<Tag, 'name'>): Tag;
  updateTag(id: string, patch: Partial<Tag>): void;
  removeTag(id: string): void;
  addSettlement(s: Pick<Settlement, 'tagId' | 'amount'> & Partial<Settlement>): Settlement;
  removeSettlement(id: string): void;
  /** edit one month's statement (dates / bank amount). Pass null to put a field back to automatic. */
  setStatement(accountId: string, cycle: ISO, patch: Partial<Pick<Statement, 'stmtDate' | 'dueDate' | 'billed' | 'note'>>): void;
  /** record a bill payment; if `fromId` is a savings account the matching money-out is created too */
  payBill(p: { accountId: string; amount: number; date: ISO; fromId?: string | null; note?: string }): void;
  /** tag every untagged spend whose description contains a person's name; returns how many changed */
  applyNames(tagIds?: string[]): number;
  /** tag exactly these spends (a preview the person confirmed); returns the spends as they were, so it can be undone */
  retag(changes: { id: string; tagId: string }[]): Txn[];
  /** put spends back exactly as they were (Undo) */
  restoreTxns(list: Txn[]): void;
  updateSettings(patch: Partial<Settings>): void;
  /** replace=true clears everything first */
  importSnapshot(s: Partial<Snapshot>, replace?: boolean, opts?: { settings?: boolean }): Promise<number>;
  wipeAll(): Promise<void>;

  setSelected(id: string | null): void;
  setLocked(v: boolean): void;
  toast(msg: string, kind?: Toast['kind'], action?: Toast['action']): void;
  dismissToast(id: number): void;
}
import { OFFLINE } from '../lib/edition';

const SETTINGS_KEY = 'neocard.settings';
/** Only the offline edition and test builds run without a Supabase login, on this device alone. The hosted app never does. */
const LOCAL_TEST = import.meta.env.VITE_LOCAL_TEST === '1';
const cacheKey = (uidv: string) => `neocard.cache.${uidv}`;

/** Turns the browser's / Supabase's passkey errors into something a person can act on. */
export function passkeyMessage(raw?: string | null): string {
  const m = raw ?? '';
  if (/not\s*allowed|cancel|abort|timed?\s*out/i.test(m)) return 'Passkey sign-in was cancelled or timed out. Tap the button to try again.';
  if (/no\s*(credentials|passkey)|not\s*found|unknown\s*credential|invalid\s*credential/i.test(m)) return 'No matching passkey on this device. Sign in with your password once, then add one in Settings → Passkeys.';
  if (/disabled|not\s*enabled|404/i.test(m)) return 'Passkeys are not switched on in Supabase yet (Authentication → Passkeys).';
  if (/relying|rp\s*id|origin|securityerror/i.test(m)) return 'This passkey belongs to a different web address. Open Fynero from the same address you added it on.';
  return m || 'Could not sign in with a passkey';
}

/** The user id of the last signed-in session, read from Supabase's own saved login (no network). */
function peekCachedUser(): { id: string; email: string } | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !/^sb-.+-auth-token$/.test(k)) continue;
      const u = JSON.parse(localStorage.getItem(k) || 'null')?.user;
      if (u?.id) return { id: String(u.id), email: String(u.email ?? '') };
    }
  } catch { /* ignore */ }
  return null;
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return mergeSettings(JSON.parse(raw));
  } catch { /* ignore */ }
  return { ...DEFAULT_SETTINGS };
}
export function mergeSettings(s: Partial<Settings> | null | undefined): Settings {
  const d = DEFAULT_SETTINGS;
  return {
    ...d, ...s,
    theme: s?.themeSet ? (s.theme ?? 'auto') : 'auto',
    features: { ...d.features, ...(s?.features ?? {}) },
    notify: { ...d.notify, ...(s?.notify ?? {}) },
    lock: { ...d.lock, ...(s?.lock ?? {}) }
  };
}

let repo: Repo = localRepo;
let settingsTimer: ReturnType<typeof setTimeout> | undefined;
/** cloud only: true once this device has the server's copy of the profile. Until then nothing is sent, so a fresh install
 *  (which only holds the built-in defaults) can never write them over the saved profile. */
let settingsReady = false;
/** settings keys changed on this device that the server has not received yet */
const pendingKeys = new Set<keyof Settings>();
let cacheTimer: ReturnType<typeof setTimeout> | undefined;

export const useStore = create<State>((set, get) => {
  const writeCache = () => {
    const { mode, user, accounts, tags, txns, settlements, statements } = get();
    if (mode !== 'cloud' || !user) return;
    clearTimeout(cacheTimer);
    cacheTimer = setTimeout(() => {
      try { localStorage.setItem(cacheKey(user.id), JSON.stringify({ accounts, tags, txns, settlements, statements })); } catch { /* quota */ }
    }, 400);
  };

  /** run a persistence call; on failure tell the user and re-sync from the server. */
  const persist = (p: Promise<unknown>, what: string) => {
    writeCache();
    p.catch((e) => {
      console.error(what, e);
      get().toast(`Couldn't save ${what}. ${navigator.onLine ? (e?.message ?? '') : 'You are offline.'}`, 'err');
      void get().refresh();
    });
  };

  /** send only the keys that changed, and only once the server's copy has been loaded */
  const flushSettings = async () => {
    clearTimeout(settingsTimer);
    if ((repo.mode === 'cloud' && !settingsReady) || !pendingKeys.size) return;
    const keys = [...pendingKeys];
    pendingKeys.clear();
    const full = get().settings;
    try {
      await repo.patchSettings(pickKeys(full, keys), full);
    } catch (e) {
      console.warn('settings not synced', e);
      keys.forEach((k) => pendingKeys.add(k));
    }
  };

  const apply = (snap: Snapshot) => {
    const local = get().settings;
    const settings = mergeSettings(snap.settings ? layerPending(snap.settings, local, pendingKeys) : local);
    if (snap.settings) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ } }
    setDefaultCurrency(settings.currency);
    set({ accounts: snap.accounts, tags: snap.tags, txns: snap.txns, settlements: snap.settlements, statements: snap.statements ?? [], settings });
  };

  const finishSignIn = async (user: { id: string; email?: string | null }) => {
    repo = cloudRepo;
    settingsReady = false;
    set({ mode: 'cloud', user: { id: user.id, email: user.email ?? '' }, phase: 'ready', accounts: [], tags: [], txns: [], settlements: [], statements: [] });
    await get().refresh();
  };

  return {
    phase: 'boot', mode: 'cloud', user: null, accounts: [], tags: [], txns: [], settlements: [], statements: [],
    settings: loadSettings(), today: todayISO(), syncing: false, online: navigator.onLine, locked: false,
    selectedId: null, toasts: [],

    async boot() {
      setDefaultCurrency(get().settings.currency);
      if (cloudConfigured && sb) {
        // show the saved copy straight away (no wait for the network token check), then confirm the session in the background
        let early = false;
        const peek = peekCachedUser();
        if (peek) {
          try {
            const c = localStorage.getItem(cacheKey(peek.id));
            if (c) {
              repo = cloudRepo;
              set({ mode: 'cloud', user: peek });
              apply({ ...JSON.parse(c), settings: null });
              set({ phase: 'ready', locked: get().settings.lock.enabled && !!localStorage.getItem('neocard.pin') });
              early = true;
            }
          } catch { /* ignore */ }
        }
        sb.auth.onAuthStateChange((ev) => {
          if (ev === 'SIGNED_OUT') set({ phase: 'login', user: null });
        });
        const { data } = await sb.auth.getSession();
        if (data.session) {
          const user = { id: data.session.user.id, email: data.session.user.email ?? '' };
          if (early && peek?.id === user.id) {
            void get().refresh();
            return;
          }
          if (early) set({ accounts: [], tags: [], txns: [], settlements: [], statements: [] }); // a different person signed in: drop the shown copy
          repo = cloudRepo;
          set({ mode: 'cloud', user });
          try {
            const c = localStorage.getItem(cacheKey(user.id));
            if (c) apply({ ...JSON.parse(c), settings: null });
          } catch { /* ignore */ }
          set({ phase: 'ready', locked: get().settings.lock.enabled && !!localStorage.getItem('neocard.pin') });
          void get().refresh();
        } else set({ phase: 'login', user: null, locked: false, ...(early ? { accounts: [], tags: [], txns: [], settlements: [], statements: [] } : {}) });
      } else if (LOCAL_TEST || OFFLINE) {
        repo = localRepo;
        const snap = await localRepo.load();
        set({ mode: 'local', user: null });
        apply(snap);
        set({ phase: 'ready', locked: get().settings.lock.enabled && !!localStorage.getItem('neocard.pin') });
      } else {
        set({ phase: 'login' });
      }
    },

    async signIn(email, password, captchaToken) {
      if (!sb) return 'Cloud is not configured yet.';
      const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password, options: captchaToken ? { captchaToken } : undefined });
      if (error || !data.user) return error?.message ?? 'Could not sign in';
      await finishSignIn(data.user);
      return null;
    },

    async signInPasskey(captchaToken) {
      if (!sb) return 'Cloud is not configured yet.';
      try {
        const { data, error } = await sb.auth.signInWithPasskey(captchaToken ? { options: { captchaToken } } : undefined);
        if (error || !data?.user) return passkeyMessage(error?.message);
        try { localStorage.setItem('neocard.passkey', '1'); } catch { /* ignore */ }
        await finishSignIn(data.user);
        return null;
      } catch (e) {
        return passkeyMessage((e as Error)?.message);
      }
    },

    async signOut() {
      await flushSettings(); // e.g. "lock off" from Forgot PIN must reach the server before the session ends
      pendingKeys.clear();
      settingsReady = false;
      if (get().mode === 'cloud' && sb) await sb.auth.signOut();
      set({ user: null, phase: 'login', locked: false, accounts: [], tags: [], txns: [], settlements: [], statements: [] });
    },

    async refresh() {
      set({ syncing: true, today: todayISO() });
      try {
        const snap = await repo.load();
        apply(snap);
        writeCache();
        if (repo.mode === 'cloud') {
          settingsReady = true;
          // a brand-new account has no profile row yet: create it (never replacing one) and then send anything changed meanwhile
          if (!snap.settings) void repo.patchSettings({}, get().settings).catch(() => {});
          void flushSettings();
        }
      } catch (e) {
        console.error(e);
        if (get().accounts.length === 0 || navigator.onLine) get().toast('Could not load your data. Pull to retry.', 'err');
      } finally {
        set({ syncing: false });
      }
    },

    tick() {
      const t = todayISO();
      if (t !== get().today) set({ today: t });
    },

    // ---- accounts ----
    addAccount(a) {
      const acc: Account = {
        id: uid(), name: '', last4: '0000', network: 'visa', holder: '', limit: 0, billingDay: 1, dueDays: 20,
        openingBalance: 0, theme: '#7c5cff', pattern: 'normal', helpline: '', archived: false,
        sortOrder: get().accounts.length, createdAt: new Date().toISOString(), ...a
      };
      set({ accounts: [...get().accounts, acc] });
      persist(repo.save('accounts', [acc]), 'the card');
      return acc;
    },
    updateAccount(id, patch) {
      const accounts = get().accounts.map((a) => (a.id === id ? { ...a, ...patch } : a));
      set({ accounts });
      const row = accounts.find((a) => a.id === id);
      if (row) persist(repo.save('accounts', [row]), 'the card');
    },
    setAccountOrder(ids) {
      const pos = new Map(ids.map((id, i) => [id, i]));
      const changed: Account[] = [];
      const accounts = get().accounts.map((a) => {
        const p = pos.get(a.id);
        if (p == null || a.sortOrder === p) return a;
        const next = { ...a, sortOrder: p };
        changed.push(next);
        return next;
      });
      if (!changed.length) return;
      set({ accounts });
      persist(repo.save('accounts', changed), 'the card order');
    },
    removeAccount(id) {
      const ids = get().txns.filter((t) => t.accountId === id).map((t) => t.id);
      const stIds = get().statements.filter((x) => x.accountId === id).map((x) => x.id);
      set({
        accounts: get().accounts.filter((a) => a.id !== id),
        txns: get().txns.filter((t) => t.accountId !== id),
        statements: get().statements.filter((x) => x.accountId !== id),
        selectedId: get().selectedId === id ? null : get().selectedId
      });
      persist(repo.remove('statements', stIds).then(() => repo.remove('txns', ids)).then(() => repo.remove('accounts', [id])), 'the deletion');
    },

    // ---- transactions ----
    addTxns(rows) {
      const now = Date.now();
      const full: Txn[] = rows.map((r, i) => ({
        id: uid(), accountId: '', date: get().today, amount: 0, type: 'expense', category: 'General', description: '',
        tagId: null, tagAmount: null, groupId: null, note: '', createdAt: new Date(now + i).toISOString(), ...r
      }));
      set({ txns: [...get().txns, ...full] });
      persist(repo.save('txns', full), 'the transaction');
      return full;
    },
    updateTxn(id, patch) {
      const cur = get().txns.find((t) => t.id === id);
      if (!cur) return;
      // linked halves of a transfer / bill payment keep amount + date in sync
      const sync: Partial<Txn> = {};
      if (patch.amount !== undefined) sync.amount = patch.amount;
      if (patch.date !== undefined) sync.date = patch.date;
      const changed: Txn[] = [];
      const txns = get().txns.map((t) => {
        if (t.id === id) { const n = { ...t, ...patch }; changed.push(n); return n; }
        if (cur.groupId && t.groupId === cur.groupId && Object.keys(sync).length) { const n = { ...t, ...sync }; changed.push(n); return n; }
        return t;
      });
      set({ txns });
      persist(repo.save('txns', changed), 'the transaction');
    },
    removeTxn(id) {
      const cur = get().txns.find((t) => t.id === id);
      if (!cur) return;
      const ids = get().txns.filter((t) => t.id === id || (cur.groupId && t.groupId === cur.groupId)).map((t) => t.id);
      set({ txns: get().txns.filter((t) => !ids.includes(t.id)) });
      persist(repo.remove('txns', ids), 'the deletion');
    },

    // ---- people ----
    addTag(t) {
      const tag: Tag = { id: uid(), emoji: '🙂', color: '#ff5c8a', phone: '', note: '', archived: false, createdAt: new Date().toISOString(), ...t };
      set({ tags: [...get().tags, tag] });
      persist(repo.save('tags', [tag]), 'the person');
      return tag;
    },
    updateTag(id, patch) {
      const tags = get().tags.map((t) => (t.id === id ? { ...t, ...patch } : t));
      set({ tags });
      const row = tags.find((t) => t.id === id);
      if (row) persist(repo.save('tags', [row]), 'the person');
    },
    removeTag(id) {
      // un-tag their transactions instead of deleting them
      const touched = get().txns.filter((t) => isTaggedTo(t, id)).map((t) => withoutPerson(t, id));
      const sIds = get().settlements.filter((s) => s.tagId === id).map((s) => s.id);
      set({
        tags: get().tags.filter((t) => t.id !== id),
        txns: get().txns.map((t) => (isTaggedTo(t, id) ? withoutPerson(t, id) : t)),
        settlements: get().settlements.filter((s) => s.tagId !== id)
      });
      persist(repo.save('txns', touched).then(() => repo.remove('settlements', sIds)).then(() => repo.remove('tags', [id])), 'the deletion');
    },
    addSettlement(s) {
      const row: Settlement = { id: uid(), date: get().today, note: '', createdAt: new Date().toISOString(), ...s };
      set({ settlements: [...get().settlements, row] });
      persist(repo.save('settlements', [row]), 'the payment');
      return row;
    },
    removeSettlement(id) {
      set({ settlements: get().settlements.filter((s) => s.id !== id) });
      persist(repo.remove('settlements', [id]), 'the deletion');
    },

    setStatement(accountId, cycle, patch) {
      const cur = get().statements.find((x) => x.accountId === accountId && x.cycle === cycle);
      const next: Statement = {
        id: cur?.id ?? uid(), accountId, cycle, stmtDate: null, dueDate: null, billed: null, note: '',
        createdAt: cur?.createdAt ?? new Date().toISOString(), ...cur, ...patch
      };
      const empty = !next.stmtDate && !next.dueDate && next.billed == null && !next.note;
      if (empty) {
        if (!cur) return;
        set({ statements: get().statements.filter((x) => x.id !== cur.id) });
        persist(repo.remove('statements', [cur.id]), 'the statement');
        return;
      }
      set({ statements: cur ? get().statements.map((x) => (x.id === cur.id ? next : x)) : [...get().statements, next] });
      persist(repo.save('statements', [next]), 'the statement');
    },

    payBill({ accountId, amount, date, fromId, note }) {
      const acc = get().accounts.find((a) => a.id === accountId);
      if (!acc) return;
      const from = fromId ? get().accounts.find((a) => a.id === fromId) : undefined;
      const gid = from ? uid() : null;
      const rows: Partial<Txn>[] = [{
        accountId, amount, date, type: 'payment', category: 'Bill Payment', groupId: gid,
        description: note || (from ? `Paid from ${from.bank} ${from.last4}` : 'Bill payment')
      }];
      if (from && gid) rows.push({ accountId: from.id, amount, date, type: 'expense', category: 'Bill Payment', groupId: gid, description: `Paid ${acc.bank} ${acc.name} bill`.trim() });
      get().addTxns(rows);
    },

    applyNames(tagIds) {
      const tags = get().tags.filter((t) => !t.archived && (!tagIds || tagIds.includes(t.id)));
      const changed: Txn[] = [];
      const txns = get().txns.map((t) => {
        if (t.tagId || t.type !== 'expense' || !t.description) return t;
        const hit = matchPerson(t.description, tags);
        if (!hit) return t;
        const n = { ...t, tagId: hit.id, tagAmount: null };
        changed.push(n);
        return n;
      });
      if (changed.length) { set({ txns }); persist(repo.save('txns', changed), 'the names'); }
      return changed.length;
    },

    retag(changes) {
      const to = new Map(changes.map((c) => [c.id, c.tagId]));
      const before: Txn[] = [], after: Txn[] = [];
      const txns = get().txns.map((t) => {
        const id = to.get(t.id);
        if (!id || t.tagId) return t;
        before.push(t);
        const n = { ...t, tagId: id, tagAmount: null };
        after.push(n);
        return n;
      });
      if (after.length) { set({ txns }); persist(repo.save('txns', after), 'the names'); }
      return before;
    },
    restoreTxns(list) {
      if (!list.length) return;
      const by = new Map(list.map((t) => [t.id, t]));
      set({ txns: get().txns.map((t) => by.get(t.id) ?? t) });
      persist(repo.save('txns', list), 'the undo');
    },

    // ---- settings ----
    updateSettings(patch) {
      const settings = mergeSettings({ ...get().settings, ...patch, ...(patch.theme ? { themeSet: true } : {}) });
      set({ settings });
      setDefaultCurrency(settings.currency);
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
      for (const k of Object.keys(patch) as (keyof Settings)[]) pendingKeys.add(k);
      if (patch.theme) pendingKeys.add('themeSet');
      clearTimeout(settingsTimer);
      settingsTimer = setTimeout(() => { void flushSettings(); }, 700);
    },

    async importSnapshot(s, replace = false, opts = {}) {
      const a = s.accounts ?? [], t = s.tags ?? [], x = s.txns ?? [], st = s.settlements ?? [], sm = s.statements ?? [];
      if (replace) {
        await repo.wipe();
        set({ selectedId: null });
      }
      // parents before children
      await repo.save('accounts', a);
      await repo.save('tags', t);
      await repo.save('txns', x);
      await repo.save('settlements', st);
      await repo.save('statements', sm);
      await get().refresh();
      if (opts.settings && s.settings) get().updateSettings(s.settings);
      return a.length + t.length + x.length + st.length + sm.length + (opts.settings && s.settings ? 1 : 0);
    },

    async wipeAll() {
      await repo.wipe();
      set({ accounts: [], tags: [], txns: [], settlements: [], statements: [], selectedId: null });
      writeCache();
    },

    setSelected: (id) => set({ selectedId: id }),
    setLocked: (v) => set({ locked: v }),
    toast(msg, kind = 'ok', action) {
      const id = Date.now() + Math.random();
      set({ toasts: [...get().toasts, { id, msg, kind, action }] });
      setTimeout(() => get().dismissToast(id), kind === 'err' ? 6000 : action ? 6500 : 3200);
    },
    dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) })
  };
});

// custom categories are looked up by name from anywhere (rows, statements, PDFs), so keep that list in step with the settings
import { setCustomCategories } from '../lib/categories';
setCustomCategories(useStore.getState().settings.customCategories);
useStore.subscribe((s, prev) => { if (s.settings.customCategories !== prev.settings.customCategories) setCustomCategories(s.settings.customCategories); });

/** Convenience selectors */
export const useActiveAccounts = () => useStore((s) => s.accounts.filter((a) => !a.archived));

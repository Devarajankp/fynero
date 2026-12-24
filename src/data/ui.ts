import { create } from 'zustand';

export type Tab = 'home' | 'cards' | 'bills' | 'credits' | 'analytics' | 'settings';

export type Sheet =
  | { type: 'add'; accountId?: string; kind?: 'expense' | 'income' | 'payment' | 'refund' | 'transfer'; tagId?: string }
  | { type: 'txn'; id: string }
  | { type: 'txnEdit'; id: string }
  | { type: 'card'; id?: string; kind?: 'credit' | 'savings' }
  | { type: 'person'; id: string }
  | { type: 'whatsapp'; tagId: string; view?: import('../lib/personView').PersonView }
  | { type: 'personForm'; id?: string }
  | { type: 'pay'; accountId: string }
  | { type: 'payBill'; accountId: string; cycle?: string }
  | { type: 'stmtEdit'; accountId: string; cycle: string }
  | { type: 'statements'; accountId: string }
  | { type: 'import'; text?: string }
  | { type: 'backup'; forWipe?: boolean }
  | { type: 'tagNames' }
  | { type: 'statement'; accountId: string; stmtDate: string; cycle?: string }
  | { type: 'savStatement'; accountId: string }
  | { type: 'settle'; tagId: string; accountId?: string; txnIds?: string[] }
  | { type: 'pin' }
  | { type: 'alerts' }
  | { type: 'calendar' }
  | null;

export type HomeKind = 'credit' | 'savings';
const KIND_KEY = 'neocard.homeKind';
const readKind = (): HomeKind => { try { return localStorage.getItem(KIND_KEY) === 'savings' ? 'savings' : 'credit'; } catch { return 'credit'; } };

interface UI {
  tab: Tab;
  /** which side of Home you chose: credit cards or savings accounts (also shown in the top bar on a computer) */
  homeKind: HomeKind;
  setHomeKind(k: HomeKind): void;
  /** time (ms) when a backup made for "delete all my data" finished; deleting unlocks for a few minutes after it */
  wipeOkAt: number;
  armWipe(on: boolean): void;
  dir: number; // slide direction for page transitions
  sheet: Sheet;
  go(t: Tab): void;
  open(s: Sheet): void;
  close(): void;
}

const ORDER: Tab[] = ['home', 'cards', 'bills', 'credits', 'analytics', 'settings'];

/** A deep link (#/bills from an app shortcut or a notification) opens that page once. It is removed from the address right away, so a reload always starts on Home. */
function fromHash(): Tab | null {
  const h = location.hash.replace(/^#\/?/, '') as Tab;
  return ORDER.includes(h) ? h : null;
}
function clearHash() {
  try { if (location.hash) history.replaceState(null, '', location.pathname + location.search); } catch { /* ignore */ }
}
function firstTab(): Tab {
  const t = fromHash();
  if (t) clearHash();
  return t ?? 'home';
}

export const useUI = create<UI>((set, get) => ({
  tab: firstTab(),
  homeKind: readKind(),
  wipeOkAt: 0,
  armWipe(on) { set({ wipeOkAt: on ? Date.now() : 0 }); },
  setHomeKind(k) { try { localStorage.setItem(KIND_KEY, k); } catch { /* ignore */ } set({ homeKind: k }); },
  dir: 0,
  sheet: null,
  go(t) {
    const cur = get().tab;
    if (t === cur) return;
    set({ tab: t, dir: ORDER.indexOf(t) > ORDER.indexOf(cur) ? 1 : -1 });
  },
  open: (sheet) => set({ sheet }),
  close: () => set({ sheet: null })
}));

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => { const t = fromHash(); if (t) { useUI.getState().go(t); clearHash(); } });
}

import { namesOf, sharesOf } from './shares';
import type { Account, Settlement, Settings, Snapshot, Statement, Tag, Txn } from '../data/types';
import { isComplete, type BackupParts, type BackupScope } from './backupSelect';
import { decryptText, encryptText, looksEncrypted, type EncryptedEnvelope } from './crypto';
import { NATIVE, nativeSave } from './native';

export const BACKUP_VERSION = 3;

function download(name: string, mime: string, text: string) {
  if (NATIVE) { void nativeSave(name, new Blob([text], { type: mime })); return; }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const saveCalendar = (text: string) => download('fynero-due-dates.ics', 'text/calendar', text);

/** when this device last saved a backup (the offline edition reminds you, since the data lives only here) */
export const BACKUP_AT = 'neocard.lastBackup';

export type BackupData = { accounts: Account[]; tags: Tag[]; txns: Txn[]; settlements: Settlement[]; statements?: Statement[] };

const stamp = () => new Date().toISOString().slice(0, 10);

/**
 * Plain backup, or (with a passphrase) a password-protected one.
 * `scope` says which parts are inside (leave it out for "everything", as older versions did).
 */
export async function exportJSON(s: BackupData | BackupParts, passphrase?: string, scope?: BackupScope) {
  const complete = isComplete(scope);
  const data: Record<string, unknown> = { ...s };
  if (!scope) data.statements = (s as BackupData).statements ?? [];
  const body = JSON.stringify({ app: 'neocard', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), ...(scope ? { scope } : {}), ...data }, null, 2);
  const base = `neocard-backup${complete ? '' : '-partial'}-${stamp()}`;
  if (passphrase) {
    const env = await encryptText(body, passphrase);
    download(`${base}.enc.json`, 'application/json', JSON.stringify(env));
  } else download(`${base}.json`, 'application/json', body);
  if (complete) { try { localStorage.setItem(BACKUP_AT, String(Date.now())); } catch { /* ignore */ } }
}

export { looksEncrypted };

/** Opens a password-protected backup and returns the plain JSON text. */
export async function unlockBackup(text: string, passphrase: string): Promise<string> {
  return decryptText(JSON.parse(text) as EncryptedEnvelope, passphrase);
}

const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
/** One person: their part (empty = all of it). Several: each person's part, in the same order as the names. */
const personShare = (t: Txn) => (t.extraTags?.length ? sharesOf(t).map((x) => x.amount).join('; ') : t.tagAmount ?? '');

export function exportCSV(s: { accounts: Account[]; tags: Tag[]; txns: Txn[] }) {
  const acc = new Map(s.accounts.map((a) => [a.id, a]));
  const tag = new Map(s.tags.map((t) => [t.id, t]));
  const head = 'date,account,last4,type,amount,category,description,for_person,person_share,note';
  const rows = [...s.txns].sort((a, b) => (a.date < b.date ? -1 : 1)).map((t) => {
    const a = acc.get(t.accountId);
    return [t.date, q(`${a?.bank ?? ''} ${a?.name ?? ''}`.trim()), a?.last4 ?? '', t.type, t.amount, q(t.category), q(t.description), q(namesOf(t, tag).join('; ')), personShare(t), q(t.note)].join(',');
  });
  download(`neocard-transactions-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv', [head, ...rows].join('\n'));
}

/** What a backup file holds, besides the data itself. */
export type ParsedBackup = Partial<Snapshot> & { scope?: BackupScope };

/** Validates a backup file and returns a snapshot, or throws a readable error. */
export function parseBackup(text: string): ParsedBackup {
  let j: any;
  try { j = JSON.parse(text); } catch { throw new Error('That file is not valid JSON.'); }
  if (j?.app === 'neocard-enc') throw new Error('This backup is password-protected. Choose it again and type its passphrase when asked.');
  const arr = (k: string) => (Array.isArray(j?.[k]) ? j[k] : undefined);
  const hasScope = j && typeof j.scope === 'object' && j.scope && Array.isArray(j.scope.parts);
  const anyPart = ['accounts', 'txns', 'tags', 'settlements', 'statements'].some((k) => arr(k)) || (j && typeof j.settings === 'object' && j.settings);
  // older files (and the sheet converter) must have cards and transactions; a "chosen parts" backup only needs something inside
  if (!j || (hasScope ? !anyPart : !(arr('accounts') && arr('txns')))) throw new Error('This does not look like a Fynero backup.');
  const bad = ((arr('accounts') ?? []) as any[]).find((a) => typeof a.cardNumber === 'string' || typeof a.cvv !== 'undefined');
  if (bad) throw new Error('This file contains full card numbers or CVVs. Run it through the converter first (it removes them).');
  const settings: Settings | null = j.settings && typeof j.settings === 'object' ? j.settings : null;
  return {
    accounts: arr('accounts') ?? [], tags: arr('tags') ?? [], txns: arr('txns') ?? [], settlements: arr('settlements') ?? [], statements: arr('statements') ?? [],
    ...(settings ? { settings } : {}),
    ...(hasScope ? { scope: j.scope as BackupScope } : {})
  };
}

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronsUpDown, Plus, Search, X } from 'lucide-react';
import type { Account, Tag } from '../data/types';
import { haptic } from '../lib/device';
import { uid } from '../lib/format';
import { MiniCard } from './CreditCard';
import { Avatar, cx } from './ui';
import { PersonAvatar } from './ProfileAvatar';

const accName = (a: Account) => `${a.bank}${a.name ? ' ' + a.name : ''}`.trim();
const accSub = (a: Account) => `${a.kind === 'credit' ? 'Credit card' : 'Savings'} · ••${a.last4}`;

function AccRow({ a, on, onClick, end }: { a: Account; on?: boolean; onClick?: () => void; end?: React.ReactNode }) {
  return (
    <button type="button" role="option" aria-selected={on} className={cx('pick-row', on && 'on')} onClick={onClick}>
      <MiniCard acc={a} />
      <div className="item-main"><div className="item-t ell">{accName(a)}</div><div className="item-s">{accSub(a)}</div></div>
      {end ?? <span className="check"><Check size={13} strokeWidth={3} /></span>}
    </button>
  );
}

/** Pick one account from a tidy vertical list: no sideways sliding. Shows the chosen one; tap it to change. */
export function AccountPicker({ accounts, value, onChange, exclude, label }: {
  accounts: Account[]; value: string; onChange: (id: string) => void; exclude?: string; label?: string;
}) {
  const [openList, setOpenList] = useState(false);
  const [q, setQ] = useState('');
  const sel = accounts.find((a) => a.id === value);
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return accounts
      .filter((a) => a.id !== exclude)
      .filter((a) => !k || `${a.bank} ${a.name} ${a.last4}`.toLowerCase().includes(k))
      .sort((x, y) => (x.kind === y.kind ? x.sortOrder - y.sortOrder : x.kind === 'credit' ? -1 : 1));
  }, [accounts, q, exclude]);
  const many = accounts.length > 6;
  return (
    <div className="field">
      {label && <span className="label">{label}</span>}
      <div className="pick">
        {sel && (
          <button type="button" className="pick-row" style={{ minHeight: 58 }} aria-expanded={openList} aria-haspopup="listbox" onClick={() => { haptic(6); setOpenList(!openList); setQ(''); }}>
            <MiniCard acc={sel} />
            <div className="item-main"><div className="item-t ell">{accName(sel)}</div><div className="item-s">{accSub(sel)}</div></div>
            <span className="muted" style={{ display: 'grid' }}><ChevronsUpDown size={18} /></span>
          </button>
        )}
        <AnimatePresence initial={false}>
          {openList && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }} style={{ overflow: 'hidden' }}>
              {many && (
                <label className="pick-search" style={{ borderTop: '1px solid var(--line)' }}>
                  <Search size={16} className="muted" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by bank or last 4 digits" aria-label="Search accounts" />
                </label>
              )}
              <div className="pick-list" role="listbox">
                {list.map((a) => <AccRow key={a.id} a={a} on={a.id === value} onClick={() => { haptic(8); onChange(a.id); setOpenList(false); }} />)}
                {list.length === 0 && <div className="small muted center" style={{ padding: 14 }}>No match</div>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export interface PersonValue { id: string | null; name: string }

/** Search-or-create person picker. Type a name: a match is selected, a new name is created when you save. */
export function PersonPicker({ tags, value, onChange }: { tags: Tag[]; value: PersonValue; onChange: (v: PersonValue) => void }) {
  const live = tags.filter((t) => !t.archived);
  const q = value.name;
  const k = q.trim().toLowerCase();
  const list = useMemo(() => (k ? live.filter((t) => t.name.toLowerCase().includes(k)) : live), [live, k]);
  const exact = live.find((t) => t.name.toLowerCase() === k);
  const create = !!k && !exact;
  return (
    <div className="pick">
      <label className="pick-search">
        <Search size={16} className="muted" />
        <input value={q} placeholder={live.length ? 'Search or type a new name' : 'Type a name'} maxLength={30} aria-label="Person"
          onChange={(e) => { const v = e.target.value; const m = live.find((t) => t.name.toLowerCase() === v.trim().toLowerCase()); onChange({ id: m?.id ?? null, name: v }); }} />
        {q && <button type="button" className="muted" style={{ display: 'grid' }} aria-label="Clear" onClick={() => onChange({ id: null, name: '' })}><X size={16} /></button>}
      </label>
      {(list.length > 0 || create) && (
        <div className="pick-list" role="listbox">
          {create && (
            <button type="button" role="option" aria-selected className="pick-row on" onClick={() => haptic(6)}>
              <Avatar name={q.trim()} size="sm" />
              <div className="item-main"><div className="item-t ell">{q.trim()}</div><div className="item-s">New person, added when you save</div></div>
              <span className="check"><Plus size={13} strokeWidth={3} /></span>
            </button>
          )}
          {list.map((t) => (
            <button key={t.id} type="button" role="option" aria-selected={value.id === t.id} className={cx('pick-row', value.id === t.id && 'on')} onClick={() => { haptic(8); onChange({ id: t.id, name: t.name }); }}>
              <PersonAvatar tag={t} size="sm" />
              <div className="item-main"><div className="item-t ell">{t.name}</div>{t.note && <div className="item-s ell">{t.note}</div>}</div>
              <span className="check"><Check size={13} strokeWidth={3} /></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}


export interface PickedPerson { key: string; id: string | null; name: string }

/** Pick one or more people: tap to add or remove, or type a new name. The chosen ones show as chips on top. */
export function PeoplePicker({ tags, value, onChange }: { tags: Tag[]; value: PickedPerson[]; onChange: (v: PickedPerson[]) => void }) {
  const [q, setQ] = useState('');
  const live = tags.filter((t) => !t.archived);
  const k = q.trim().toLowerCase();
  const list = useMemo(() => (k ? live.filter((t) => t.name.toLowerCase().includes(k)) : live), [live, k]);
  const taken = (name: string) => live.some((t) => t.name.toLowerCase() === name.toLowerCase()) || value.some((v) => v.name.toLowerCase() === name.toLowerCase());
  const create = !!k && !taken(q.trim());
  const has = (id: string) => value.some((v) => v.id === id);
  const toggle = (t: Tag) => { haptic(8); onChange(has(t.id) ? value.filter((v) => v.id !== t.id) : [...value, { key: uid(), id: t.id, name: t.name }]); };
  const addNew = () => { const n = q.trim(); if (!n) return; haptic(8); onChange([...value, { key: uid(), id: null, name: n }]); setQ(''); };
  const enter = () => {
    if (create) return addNew();
    const exact = live.find((t) => t.name.toLowerCase() === k);
    const one = exact ?? (list.length === 1 ? list[0] : undefined);
    if (one && !has(one.id)) { toggle(one); setQ(''); }
  };
  return (
    <div className="stack" style={{ gap: 8 }}>
      {value.length > 0 && (
        <div className="pp-chips" aria-label="People on this spend">
          {value.map((v) => {
            const t = v.id ? live.find((x) => x.id === v.id) ?? tags.find((x) => x.id === v.id) : undefined;
            return (
              <button key={v.key} type="button" className="chip on pp-chip" aria-label={`Remove ${v.name}`} onClick={() => { haptic(6); onChange(value.filter((x) => x.key !== v.key)); }}>
                <Avatar name={v.name || '?'} size="sm" color={t?.color} />{v.name}<X size={13} />
              </button>
            );
          })}
        </div>
      )}
      <div className="pick">
        <label className="pick-search">
          <Search size={16} className="muted" />
          <input value={q} placeholder={value.length ? 'Add another person' : live.length ? 'Search or type a new name' : 'Type a name'} maxLength={30} aria-label="Add a person"
            onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enter(); } }} />
          {q && <button type="button" className="muted" style={{ display: 'grid' }} aria-label="Clear" onClick={() => setQ('')}><X size={16} /></button>}
        </label>
        {(list.length > 0 || create) && (
          <div className="pick-list" role="listbox" aria-multiselectable="true">
            {create && (
              <button type="button" role="option" aria-selected={false} className="pick-row" onClick={addNew}>
                <Avatar name={q.trim()} size="sm" />
                <div className="item-main"><div className="item-t ell">{q.trim()}</div><div className="item-s">New person, added when you save</div></div>
                <span className="check" style={{ color: 'var(--ink)' }}><Plus size={13} strokeWidth={3} /></span>
              </button>
            )}
            {list.map((t) => (
              <button key={t.id} type="button" role="option" aria-selected={has(t.id)} className={cx('pick-row', has(t.id) && 'on')} onClick={() => toggle(t)}>
                <PersonAvatar tag={t} size="sm" />
                <div className="item-main"><div className="item-t ell">{t.name}</div>{t.note && <div className="item-s ell">{t.note}</div>}</div>
                <span className="check"><Check size={13} strokeWidth={3} /></span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

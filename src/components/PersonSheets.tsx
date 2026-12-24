import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Camera, Check, ChevronDown, FileText, ImageDown, MessageCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { URGENT_DAYS, ledgerGroups, personLedger, round2, type LedgerGroup, type LedgerItem } from '../lib/cycle';
import { ALL_VIEW, OPEN_VIEW, describeView, filterGroups, methodApplies, summarize, type PersonView, type ViewStatus } from '../lib/personView';
import { methodLabel, methodMatches, methodOf } from '../lib/payMethod';
import { daysLabel, diffDays, fmtDate } from '../lib/dates';
import { DateField } from './DatePanel';
import { fmtMoney, groupInput, parseAmount } from '../lib/format';
import { haptic } from '../lib/device';
import { exportPersonPdf } from '../lib/pdf';
import { AVATAR_ICON_IDS, encodePersonPic, isIcon, isPhoto, PERSON_PHOTO_SIZE, personPic, photoToAvatar, waNumber } from '../lib/avatar';
import { renderPersonImage, shareBlob, type PersonShare } from '../lib/share';
import { MiniCard } from './CreditCard';
import { CatIcon, Chip, Field, Money, Pill, Sheet, cx, vars } from './ui';
import { AVATAR_ICONS, PersonAvatar } from './ProfileAvatar';
import { PayOff } from './PayOff';

const COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#6250d6', '#e34948', '#008300'];

export function PersonForm({ id }: { id?: string }) {
  const close = useUI((s) => s.close);
  const { tags, addTag, updateTag, removeTag, toast } = useStore();
  const ex = id ? tags.find((t) => t.id === id) : undefined;
  const [name, setName] = useState(ex?.name ?? '');
  const [color, setColor] = useState(ex?.color ?? COLORS[tags.length % COLORS.length]);
  const [emoji, setEmoji] = useState(ex?.emoji ?? '🙂');
  const [phone, setPhone] = useState(ex?.phone ?? '');
  const [note, setNote] = useState(ex?.note ?? '');
  const [confirm, setConfirm] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const pic = personPic(emoji, color);
  const onPhoto = async (file?: File | null) => {
    if (!file) return;
    try { setEmoji(encodePersonPic({ kind: 'photo', src: await photoToAvatar(file, PERSON_PHOTO_SIZE) })); }
    catch (e) { toast((e as Error).message, 'err'); }
    if (photoRef.current) photoRef.current.value = '';
  };
  const save = () => {
    if (!name.trim()) return;
    const patch = { name: name.trim(), color, emoji, phone: phone.trim(), note: note.trim() };
    if (ex) { updateTag(ex.id, patch); toast('Saved'); } else { addTag(patch); toast(`${patch.name} added`); }
    close();
  };
  return (
    <Sheet title={ex ? 'Edit person' : 'Add person'} onClose={close}>
      <div className="center"><PersonAvatar tag={{ name: name || '?', color, emoji }} size="lg" /></div>
      <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Arun" maxLength={30} autoFocus={!ex} /></Field>
      <div className="pic-set">
        <div className="label">Picture</div>
        <div className="row wrap" style={{ gap: 8 }}>
          <button type="button" className="btn sm primary" onClick={() => photoRef.current?.click()}><Camera size={15} /> {isPhoto(pic) ? 'Change photo' : 'Upload a photo'}</button>
          {pic && <button type="button" className="btn sm" onClick={() => setEmoji('🙂')}>Use initials</button>}
          <input ref={photoRef} type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
        </div>
        <div className="pic-grid" role="group" aria-label="Icon">
          {AVATAR_ICON_IDS.map((iid) => { const { Icon, label } = AVATAR_ICONS[iid]; const on = isIcon(pic) && pic.id === iid; return (
            <button key={iid} type="button" className={cx('pic-btn', on && 'on')} aria-label={label} aria-pressed={on} onClick={() => setEmoji(encodePersonPic({ kind: 'icon', id: iid, color }))}><Icon /></button>
          ); })}
        </div>
      </div>
      <Field label="Colour"><div className="row wrap" style={{ gap: 8 }}>{COLORS.map((c) => <button key={c} type="button" aria-label={c} className={cx('swatch', color === c && 'on')} style={{ background: c }} onClick={() => setColor(c)} />)}</div></Field>
      <Field label="WhatsApp number (optional)" hint="A 10-digit Indian number is fine, we add 91 for you. For other countries type the country code first. Used only to open their chat."><input className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" maxLength={20} /></Field>
      <Field label="Note (optional)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Brother, colleague…" maxLength={60} /></Field>
      <div className="row">
        {ex && <button className={cx('btn', confirm && 'danger')} onClick={() => { if (!confirm) { setConfirm(true); setTimeout(() => setConfirm(false), 3500); return; } removeTag(ex.id); toast('Person removed'); close(); }} aria-label="Delete person"><Trash2 size={18} />{confirm ? 'Their entries stay, tag is removed' : ''}</button>}
        <button className="btn primary grow" disabled={!name.trim()} onClick={save}>{ex ? 'Save' : 'Add person'}</button>
      </div>
    </Sheet>
  );
}

const accTitle = (g: LedgerGroup) => `${g.account.bank}${g.account.name ? ' ' + g.account.name : ''}`.trim();

/** Colour + words for a card's status in this person's ledger. */
function groupStatus(g: LedgerGroup, today: string): { text: string; color: string; tag: string } {
  if (g.state === 'paid') return { text: 'Paid off', color: 'var(--good)', tag: 'Paid off' };
  if (g.account.kind === 'savings') return { text: 'Pending', color: 'var(--info)', tag: 'Pending' };
  if (g.state === 'overdue') return { text: `Overdue since ${fmtDate(g.nextDue ?? today)}`, color: 'var(--bad)', tag: 'Overdue' };
  if (g.state === 'billed') return { text: `Due ${fmtDate(g.nextDue ?? today)} · ${daysLabel(diffDays(g.nextDue ?? today, today))}`, color: 'var(--warn)', tag: 'Billed' };
  return { text: `Not billed yet · bills ${fmtDate(g.nextStmt ?? today)}`, color: 'var(--info)', tag: 'Unbilled' };
}

export function SettleSheet({ tagId, accountId }: { tagId: string; accountId?: string }) {
  const close = useUI((s) => s.close);
  const { tags, txns, settlements, statements, accounts, today, addSettlement, toast } = useStore();
  const tag = tags.find((t) => t.id === tagId)!;
  const accMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const ledger = useMemo(() => personLedger(tag, txns, settlements, accMap, today, statements), [tag, txns, settlements, statements, accMap, today]);
  const groups = useMemo(() => ledgerGroups(ledger, accMap).filter((g) => g.remaining > 0.005), [ledger, accMap]);
  const [towards, setTowards] = useState<string>(accountId ?? 'all');
  const target = towards === 'all' ? ledger.outstanding : groups.find((g) => g.account.id === towards)?.remaining ?? 0;
  const [amount, setAmount] = useState(target > 0 ? groupInput(String(target)) : '');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(today);
  const amt = parseAmount(amount);
  const pickTarget = (id: string) => {
    haptic(8); setTowards(id);
    const v = id === 'all' ? ledger.outstanding : groups.find((g) => g.account.id === id)?.remaining ?? 0;
    setAmount(v > 0 ? groupInput(String(v)) : '');
  };
  return (
    <Sheet title={`${tag.name} paid you`} onClose={close}>
      <div className="center">
        <div className="tiny muted bold">Amount received</div>
        <input className="amount-in" inputMode="decimal" value={amount} onChange={(e) => setAmount(groupInput(e.target.value))} placeholder="0" autoFocus aria-label="Amount received" />
        <div className="row" style={{ justifyContent: 'center' }}>{target > 0 && <Chip onClick={() => setAmount(groupInput(String(target)))}>Everything · {fmtMoney(target)}</Chip>}</div>
      </div>
      {groups.length > 1 && (
        <div className="field">
          <span className="label">Paid towards</span>
          <div className="pick">
            <button type="button" className={cx('pick-row', towards === 'all' && 'on')} onClick={() => pickTarget('all')}>
              <div className="item-main"><div className="item-t">All cards, oldest first</div><div className="item-s">Matched to the oldest spends</div></div>
              <b className="small"><Money v={ledger.outstanding} /></b><span className="check"><Check size={13} strokeWidth={3} /></span>
            </button>
            {groups.map((g) => (
              <button key={g.account.id} type="button" className={cx('pick-row', towards === g.account.id && 'on')} onClick={() => pickTarget(g.account.id)}>
                <MiniCard acc={g.account} />
                <div className="item-main"><div className="item-t ell">{accTitle(g)}</div><div className="item-s">••{g.account.last4}</div></div>
                <b className="small"><Money v={g.remaining} /></b><span className="check"><Check size={13} strokeWidth={3} /></span>
              </button>
            ))}
          </div>
        </div>
      )}
      <Field label="How? Note (optional)"><textarea className="input ta" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="GPay, cash, bank transfer… You can write several lines." maxLength={300} /></Field>
      <DateField label="Date received" value={date} today={today} onChange={setDate} />
      <button className="btn good block" disabled={amt <= 0} onClick={() => {
        addSettlement({ tagId, amount: amt, date, note: note.trim(), accountId: towards === 'all' ? null : towards });
        toast(`${fmtMoney(amt)} received from ${tag.name}`); close();
      }}>Save payment</button>
    </Sheet>
  );
}

type Tone = 'bad' | 'warn' | 'info' | 'good';

/** The status chip on one spend: overdue, due soon, due, not billed yet, or paid (when and how). */
export function itemChip(it: LedgerItem, savings: boolean): { text: string; tone: Tone } {
  if (it.status === 'paid') {
    const ms = [...new Set(it.payments.map((p) => p.method).filter(Boolean))].map((m) => methodLabel(m));
    return { text: `Paid${it.paidOn ? ' ' + fmtDate(it.paidOn) : ''}${ms.length ? ' · ' + ms.join(' + ') : ''}`, tone: 'good' };
  }
  if (savings) return { text: 'Pending', tone: 'info' };
  if (it.status === 'overdue') return { text: `Overdue · due ${fmtDate(it.dueDate ?? '')}`, tone: 'bad' };
  if (it.status === 'billed') {
    const n = it.daysToDue ?? 99;
    return n <= URGENT_DAYS ? { text: `Due ${fmtDate(it.dueDate ?? '')} · ${daysLabel(n)}`, tone: 'bad' } : { text: `Due ${fmtDate(it.dueDate ?? '')}`, tone: 'warn' };
  }
  return { text: `Bills ${fmtDate(it.stmtDate ?? '')}`, tone: 'info' };
}

function Line({ it, savings, selecting, checked, onToggle, onClick }: { it: LedgerItem; savings: boolean; selecting: boolean; checked: boolean; onToggle: () => void; onClick: () => void }) {
  const partial = it.remaining < it.owed - 0.005;
  const done = it.remaining <= 0.005;
  const chip = itemChip(it, savings);
  const pick = selecting && !done;
  return (
    <button className={cx('grp-line sp-line', pick && 'pick', checked && 'on')} style={{ width: '100%', textAlign: 'left' }} onClick={pick ? onToggle : onClick} aria-pressed={pick ? checked : undefined}>
      {pick ? <span className={cx('sp-box', checked && 'on')} aria-hidden="true">{checked && <Check size={14} strokeWidth={3} />}</span> : <CatIcon category={it.txn.category} size={30} />}
      <div className="item-main">
        <div className="item-t ell" style={{ fontSize: 13.5 }}>{it.txn.description || it.txn.category}</div>
        <div className="item-s sp-meta">{fmtDate(it.txn.date)}{partial && !done ? ' · part paid' : ''}<span className={cx('sp-chip', chip.tone)}>{chip.text}</span></div>
        {it.payments.length > 0 && !done && <div className="tiny muted">{it.payments.map((p) => `${fmtMoney(p.amount)}${p.method ? ' ' + methodLabel(p.method).toLowerCase() : ''} on ${fmtDate(p.date)}`).join(' · ')}</div>}
      </div>
      <div className="right" style={{ flex: 'none' }}>
        <div className={cx('bold small', done && 'pos')}>{done ? <Money v={it.owed} /> : <Money v={it.remaining} />}</div>
        {partial && !done && <div className="tiny muted">of <Money v={it.owed} /></div>}
      </div>
    </button>
  );
}

/** One card or account in a person's list: total, status and (expanded) every spend on it, with its own "paid off" button. */
const LIMIT = 5;
function Group({ g, tagId, today, startOpen, selecting, picked, toggle, filtered }: {
  g: LedgerGroup; tagId: string; today: string; startOpen: boolean; selecting: boolean; picked: Set<string>; toggle: (id: string) => void; filtered: boolean;
}) {
  const open = useUI((s) => s.open);
  const [expanded, setExpanded] = useState(startOpen);
  const [all, setAll] = useState(false);
  const st = groupStatus(g, today);
  const isOpen = expanded || selecting || filtered;
  const list = all || selecting || filtered ? g.items : g.items.slice(0, LIMIT);
  const openIds = g.items.filter((i) => i.remaining > 0.005).map((i) => i.txn.id);
  const allPicked = openIds.length > 0 && openIds.every((id) => picked.has(id));
  return (
    <div className="grp" style={vars({ '--c': st.color })}>
      <button className="grp-head" aria-expanded={isOpen} onClick={() => { haptic(6); setExpanded(!expanded); }}>
        <MiniCard acc={g.account} />
        <div className="item-main">
          <div className="item-t ell">{accTitle(g)} <span className="muted" style={{ fontWeight: 500 }}>••{g.account.last4}</span></div>
          <div className="item-s" style={{ color: st.color, fontWeight: 600 }}>{st.text}</div>
          <div className="item-s">{g.count} {g.count === 1 ? 'spend' : 'spends'}{g.paid > 0.005 && g.remaining > 0.005 ? ` · ${fmtMoney(g.paid)} paid back` : ''}</div>
        </div>
        <div className="right" style={{ flex: 'none' }}>
          <div className={cx('num bold', g.state === 'paid' && 'pos')} style={{ fontSize: 18 }}>{g.state === 'paid' ? <Money v={g.owed} /> : <Money v={g.remaining} />}</div>
          {g.state === 'paid' ? <Pill color="var(--good)">Paid off</Pill> : <Pill color={st.color}>{st.tag}</Pill>}
        </div>
        <motion.span animate={{ rotate: isOpen ? 180 : 0 }} className="muted" style={{ display: 'grid', flex: 'none' }}><ChevronDown size={18} /></motion.span>
      </button>
      {isOpen && (
        <>
          {g.remaining > 0.005 && !selecting && (
            <div className="grp-foot top">
              <PayOff tagId={tagId} g={g} label="Mark paid off" className="grow" />
              <button className="btn sm" onClick={() => open({ type: 'settle', tagId, accountId: g.account.id })}>Part payment</button>
            </div>
          )}
          {selecting && openIds.length > 0 && (
            <div className="grp-foot top"><button className="btn sm grow" onClick={() => { for (const id of openIds) if (allPicked === picked.has(id)) toggle(id); }}>{allPicked ? 'Unselect all on this card' : 'Select all on this card'}</button></div>
          )}
          <div className="grp-body">
            {g.billedRemaining > 0.005 && g.unbilledRemaining > 0.005 && (
              <div className="grp-line tiny muted" style={{ justifyContent: 'space-between' }}>
                <span>Billed <b style={{ color: 'var(--ink)' }}><Money v={g.billedRemaining} /></b></span>
                <span>Not billed yet <b style={{ color: 'var(--ink)' }}><Money v={g.unbilledRemaining} /></b></span>
              </div>
            )}
            {list.map((it) => <Line key={it.txn.id} it={it} savings={g.account.kind === 'savings'} selecting={selecting} checked={picked.has(it.txn.id)} onToggle={() => toggle(it.txn.id)} onClick={() => open({ type: 'txn', id: it.txn.id })} />)}
            {!selecting && !filtered && g.items.length > LIMIT && (
              <button className="grp-more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${g.items.length} spends`}</button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const STATUS_CHIPS: { v: ViewStatus; label: string }[] = [
  { v: 'all', label: 'All' }, { v: 'open', label: 'Pending' }, { v: 'billed', label: 'Billed' },
  { v: 'unbilled', label: 'Not billed' }, { v: 'overdue', label: 'Overdue' }, { v: 'paid', label: 'Paid' }
];
type Scope = 'pending' | 'view' | 'all';

/** Everything about one person: what they owe (by card), the spends with their status, payments received, and PDF / picture. */
export function PersonBody({ id, pane = false }: { id: string; pane?: boolean }) {
  const open = useUI((s) => s.open);
  const { tags, txns, settlements, statements, accounts, today, removeSettlement, toast, settings } = useStore();
  const [busy, setBusy] = useState<'img' | 'pdf' | null>(null);
  const [view, setView] = useState<PersonView>(ALL_VIEW);
  const [scope, setScope] = useState<Scope>('pending');
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const tag = tags.find((t) => t.id === id);
  const accMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const ledger = useMemo(() => (tag ? personLedger(tag, txns, settlements, accMap, today, statements) : null), [tag, txns, settlements, statements, accMap, today]);
  const groups = useMemo(() => (ledger ? ledgerGroups(ledger, accMap) : []), [ledger, accMap]);
  // a new person on a computer starts from scratch
  useEffect(() => { setView(ALL_VIEW); setScope('pending'); setSelecting(false); setPicked(new Set()); }, [id]);
  const shown = useMemo(() => filterGroups(groups, view), [groups, view]);
  if (!tag || !ledger) return null;

  const filtered = !(view.status === 'all' && !view.accountId && view.method === 'any');
  const openItems = ledger.items.filter((i) => i.remaining > 0.005);
  const mine = settlements.filter((s) => s.tagId === id).sort((a, b) => (a.date < b.date ? 1 : -1));
  const bDue = openItems.filter((i) => i.billed).map((i) => i.dueDate).filter(Boolean).sort()[0] as string | undefined;
  const firstOpen = shown.findIndex((g) => g.state !== 'paid');
  const pays = mine.filter((s) => (!view.accountId || !s.accountId || s.accountId === view.accountId) && (!methodApplies(view) || view.method === 'any' || methodMatches(methodOf(s), view.method)));

  const sendView: PersonView = scope === 'view' && filtered ? view : scope === 'all' ? ALL_VIEW : OPEN_VIEW;
  const sendGroups = filterGroups(groups, sendView);
  const sum = summarize(sendGroups.flatMap((g) => g.items));
  const share: PersonShare = { tag, ledger, groups, settlements: mine, today, owner: settings.displayName, view: sendView };
  const label = describeView(sendView, accMap) || 'Pending';

  const setV = (patch: Partial<PersonView>) => {
    haptic(6);
    const next = { ...view, ...patch };
    if (!methodApplies(next)) next.method = 'any';
    setView(next);
    setScope('view');
  };
  const toggle = (tid: string) => setPicked((p) => { const n = new Set(p); if (n.has(tid)) n.delete(tid); else n.add(tid); return n; });
  const pickedItems = openItems.filter((i) => picked.has(i.txn.id));
  const pickedSum = round2(pickedItems.reduce((n, i) => n + i.remaining, 0));
  const stopSelect = () => { setSelecting(false); setPicked(new Set()); };

  const image = async () => {
    setBusy('img');
    try {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      const blob = await renderPersonImage(share, dark);
      const r = await shareBlob(blob, `neocard-${tag.name.replace(/\W+/g, '_')}-${today}.png`, `${tag.name}: ${sum.outstanding > 0.005 ? 'pending ' + fmtMoney(sum.outstanding) : 'statement'}`);
      if (r === 'downloaded') toast('Image saved. Send it from your gallery or files.');
    } catch (e) { toast('Could not make the image: ' + (e as Error).message, 'err'); }
    setBusy(null);
  };
  const pdf = async () => {
    setBusy('pdf');
    try { await exportPersonPdf(share); toast('PDF downloaded'); } catch (e) { toast('Could not make the PDF: ' + (e as Error).message, 'err'); }
    setBusy(null);
  };
  const nothing = sendGroups.length === 0;

  return (
    <>
      {pane && (
        <div className="pane-head">
          <PersonAvatar tag={tag} />
          <h2>{tag.name}</h2>
          <button className="btn icon sm" aria-label="Edit person" onClick={() => open({ type: 'personForm', id })}><Pencil size={16} /></button>
        </div>
      )}
      <div className="panel">
        <div className="row" style={{ gap: 14 }}>
          {!pane && <PersonAvatar tag={tag} size="lg" />}
          <div className="grow">
            <div className="kpi-l">{ledger.outstanding > 0 ? 'Owes you' : 'All settled'}</div>
            <div className="num bold" style={{ fontSize: 32, color: ledger.overdue ? 'var(--bad)' : undefined }}><Money v={ledger.outstanding} /></div>
            {ledger.extraPaid > 0 && <div className="tiny" style={{ color: 'var(--good)' }}>Paid <Money v={ledger.extraPaid} /> extra</div>}
          </div>
          {ledger.urgent && <span className="urgent-tag"><AlertTriangle size={14} /> Urgent<small><Money v={ledger.urgentAmount} /></small></span>}
        </div>
        <div className="hero-grid" style={{ marginTop: 12 }}>
          <div><div className="kpi-l">Billed</div><div className="v" style={{ color: ledger.billedOutstanding > 0 ? 'var(--warn)' : undefined }}><Money v={ledger.billedOutstanding} /></div><div className="kpi-s">{bDue ? `pay by ${fmtDate(bDue)}` : 'nothing billed'}</div></div>
          <div><div className="kpi-l">Not billed yet</div><div className="v"><Money v={ledger.unbilledOutstanding} /></div><div className="kpi-s">comes on the next bill</div></div>
        </div>
      </div>

      <div className="actions" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <button className="action primary" disabled={ledger.outstanding <= 0} onClick={() => open({ type: 'settle', tagId: id })}><span className="ic"><Check size={18} /></span>Got paid</button>
        <button className="action" onClick={() => open({ type: 'add', tagId: id })}><span className="ic"><Plus size={18} /></span>Add spend</button>
      </div>

      <div className="panel send-pend">
        <div className="send-t">Send or download <small>{label}{nothing ? ' · nothing to show' : ` · ${sum.count} ${sum.count === 1 ? 'spend' : 'spends'}${sum.outstanding > 0.005 ? ', ' + fmtMoney(sum.outstanding) + ' pending' : ''}`}</small></div>
        <div className="sp-scope" role="group" aria-label="What to include">
          <button className={cx('bf-chip', scope === 'pending' && 'on')} onClick={() => setScope('pending')}>Pending only</button>
          {filtered && <button className={cx('bf-chip', scope === 'view' && 'on')} onClick={() => setScope('view')}>As filtered below</button>}
          <button className={cx('bf-chip', scope === 'all' && 'on')} onClick={() => setScope('all')}>Everything, with paid</button>
        </div>
        <div className="send-b">
          <button className="btn sm" onClick={() => open({ type: 'whatsapp', tagId: id, view: sendView })}><MessageCircle size={16} /> WhatsApp</button>
          <button className="btn sm" disabled={busy !== null || nothing} onClick={image}><ImageDown size={16} /> {busy === 'img' ? 'Making…' : 'Image'}</button>
          <button className="btn sm" disabled={busy !== null || nothing} onClick={pdf}><FileText size={16} /> {busy === 'pdf' ? 'Preparing…' : 'PDF'}</button>
        </div>
      </div>

      {groups.length > 0 && (
        <>
          <div className="sec-title">By card and account {filtered && <small>filtered</small>}
            {openItems.length > 0 && <button className={cx('btn sm', selecting && 'primary')} style={{ marginLeft: 'auto' }} onClick={() => (selecting ? stopSelect() : setSelecting(true))}>{selecting ? 'Cancel' : 'Select spends'}</button>}
          </div>
          <div className="sp-filter" role="group" aria-label="Filter spends">
            <div className="sp-row">{STATUS_CHIPS.map((c) => <button key={c.v} className={cx('bf-chip', view.status === c.v && 'on')} aria-pressed={view.status === c.v} onClick={() => setV({ status: c.v })}>{c.label}</button>)}</div>
            {groups.length > 1 && (
              <div className="sp-row">
                <button className={cx('bf-chip', !view.accountId && 'on')} onClick={() => setV({ accountId: null })}>All cards</button>
                {groups.map((g) => <button key={g.account.id} className={cx('bf-chip', view.accountId === g.account.id && 'on')} onClick={() => setV({ accountId: view.accountId === g.account.id ? null : g.account.id })}>{g.account.name || g.account.bank} ••{g.account.last4}</button>)}
              </div>
            )}
            {view.status === 'paid' && (
              <div className="sp-row">
                {([['any', 'Any way'], ['cash', 'Cash'], ['bank', 'Bank']] as const).map(([m, l]) => <button key={m} className={cx('bf-chip', view.method === m && 'on')} onClick={() => setV({ method: m })}>{l}</button>)}
              </div>
            )}
          </div>
        </>
      )}
      <div className="stack">
        {shown.map((g, i) => <Group key={g.account.id} g={g} tagId={id} today={today} startOpen={i === firstOpen || shown.length === 1} selecting={selecting} picked={picked} toggle={toggle} filtered={filtered} />)}
      </div>
      {groups.length > 0 && shown.length === 0 && <div className="empty"><b>Nothing matches</b><p className="small">Try another filter.</p><button className="btn sm" onClick={() => { setView(ALL_VIEW); setScope('pending'); }}>Show everything</button></div>}
      {groups.length === 0 && <div className="empty"><div className="big"><Check size={22} /></div><b>Nothing here yet</b><p className="small">Tag a spend as “for someone else” and it shows up here, split by card.</p></div>}

      {pays.length > 0 && (
        <>
          <div className="sec-title">Paid back <small>{fmtMoney(round2(pays.reduce((n, s) => n + s.amount, 0)))}{filtered ? ' in this view' : ' total'}</small></div>
          <div className="panel flush list">
            {pays.map((s) => {
              const a = s.accountId ? accMap.get(s.accountId) : undefined;
              const m = methodOf(s);
              const n = s.txnIds?.length ?? 0;
              return (
                <div className="item" key={s.id}>
                  <div className="item-ic" style={vars({ '--c': 'var(--good)' })}><Check /></div>
                  <div className="item-main">
                    <div className="item-t">{fmtDate(s.date, true)}{m && <span className="sp-chip good" style={{ marginLeft: 8 }}>{methodLabel(m)}</span>}</div>
                    <div className="item-s ell">{n ? `${n} chosen ${n === 1 ? 'spend' : 'spends'}` : a ? `${a.bank} ••${a.last4}` : 'Oldest dues first'}{s.part === 'billed' ? ' · billed part' : s.part === 'unbilled' ? ' · not-billed part' : ''}{s.note ? ` · ${s.note}` : ''}</div>
                  </div>
                  <div className="item-end pos bold">+<Money v={s.amount} /></div>
                  <button className="btn icon sm ghost" aria-label="Delete payment" onClick={() => removeSettlement(s.id)}><Trash2 size={15} /></button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {selecting && (
        <div className="sel-bar" role="region" aria-label="Selected spends">
          <div><span><b>{pickedItems.length}</b> selected</span><span className="sel-t"><Money v={pickedSum} /></span></div>
          <button className="btn sm" onClick={stopSelect}>Cancel</button>
          <button className="btn good sm" disabled={pickedItems.length === 0} onClick={() => open({ type: 'settle', tagId: id, txnIds: pickedItems.map((i) => i.txn.id) })}><Check size={16} /> Mark received</button>
        </div>
      )}
    </>
  );
}

export function PersonSheet({ id }: { id: string }) {
  const close = useUI((s) => s.close);
  const open = useUI((s) => s.open);
  const tag = useStore((s) => s.tags.find((t) => t.id === id));
  if (!tag) return null;
  return (
    <Sheet title={tag.name} onClose={close} right={<button className="btn icon sm" aria-label="Edit person" onClick={() => open({ type: 'personForm', id })}><Pencil size={16} /></button>}>
      <PersonBody id={id} />
    </Sheet>
  );
}

/** The reminder text: who owes what on which card, and by when. */
export function reminderText(tag: { name: string }, ledger: { outstanding: number; items: LedgerItem[] }, groups: LedgerGroup[]): string {
  const bDue = ledger.items.filter((i) => i.remaining > 0.005 && i.billed).map((i) => i.dueDate).filter(Boolean).sort()[0] as string | undefined;
  const lines = groups.filter((g) => g.remaining > 0.005).map((g) => `- ${accTitle(g)} ${g.account.last4}: ${fmtMoney(g.remaining)}${g.nextDue ? ` (card due ${fmtDate(g.nextDue)})` : ''}`);
  return `Hi ${tag.name}, a gentle reminder.\nYou owe me ${fmtMoney(ledger.outstanding)} for card spends:\n${lines.join('\n')}${bDue ? `\n\nMy card bill is due on ${fmtDate(bDue, true)}, so please send it before that.` : ''}\nThank you!`;
}

/**
 * Send a person their dues on WhatsApp. A web app cannot attach a file to one particular chat, so:
 * the message opens THEIR chat directly; the image is copied and their chat opens so it can be pasted; the PDF goes through the share sheet.
 */
export function WhatsAppSheet({ tagId, view }: { tagId: string; view?: PersonView }) {
  const close = useUI((s) => s.close);
  const open = useUI((s) => s.open);
  const { tags, txns, settlements, statements, accounts, today, settings, toast } = useStore();
  const tag = tags.find((t) => t.id === tagId);
  const accMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const ledger = useMemo(() => (tag ? personLedger(tag, txns, settlements, accMap, today, statements) : null), [tag, txns, settlements, statements, accMap, today]);
  const groups = useMemo(() => (ledger ? ledgerGroups(ledger, accMap) : []), [ledger, accMap]);
  const mine = useMemo(() => settlements.filter((x) => x.tagId === tagId).sort((a, b) => (a.date < b.date ? 1 : -1)), [settlements, tagId]);
  const [img, setImg] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const number = tag ? waNumber(tag.phone, settings.currency === 'INR' ? '91' : '') : '';
  const share: PersonShare | null = tag && ledger ? { tag, ledger, groups, settlements: mine, today, owner: settings.displayName, view: view ?? OPEN_VIEW } : null;

  // draw the picture in the background so "copy and open the chat" is a single tap
  useEffect(() => {
    if (!share || !number) return;
    let live = true;
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    renderPersonImage(share, dark).then((b) => { if (live) setImg(b); }).catch(() => { /* the button falls back to the share sheet */ });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tagId, ledger?.outstanding, number]);

  if (!tag || !ledger || !share) return null;
  const chat = (text?: string) => window.open(`https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`, '_blank', 'noopener');
  const owes = ledger.outstanding > 0.005;

  const sendMessage = () => { haptic(8); chat(reminderText(tag, ledger, groups)); };
  const sendImage = async () => {
    haptic(8);
    if (img && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ [img.type || 'image/png']: img })]);
        toast('Picture copied. In the chat, tap the message box and choose Paste.');
        chat();
        return;
      } catch { /* fall through to the share sheet */ }
    }
    setBusy(true);
    try {
      const blob = img ?? await renderPersonImage(share, document.documentElement.getAttribute('data-theme') === 'dark');
      const r = await shareBlob(blob, `neocard-${tag.name.replace(/\W+/g, '_')}-${today}.png`, `${tag.name}: pending ${fmtMoney(ledger.outstanding)}`);
      if (r === 'downloaded') toast('Picture saved. Send it from your gallery.');
    } catch (e) { toast('Could not make the picture: ' + (e as Error).message, 'err'); }
    setBusy(false);
  };
  const sendPdf = async () => {
    haptic(8); setBusy(true);
    try {
      const r = await exportPersonPdf(share, 'blob');
      if (r) {
        const res = await shareBlob(r.blob, r.filename, `${tag.name}: statement of dues`);
        if (res === 'downloaded') toast('PDF saved. Send it from your files.');
      }
    } catch (e) { toast('Could not make the PDF: ' + (e as Error).message, 'err'); }
    setBusy(false);
  };

  return (
    <Sheet title={`Send to ${tag.name}`} onClose={close}>
      {!number ? (
        <div className="stack" style={{ gap: 12 }}>
          <div className="hint"><span><MessageCircle size={16} /></span><div>Add {tag.name}’s WhatsApp number once, and this opens their chat directly.</div></div>
          <button className="btn primary block" onClick={() => open({ type: 'personForm', id: tagId })}>Add WhatsApp number</button>
        </div>
      ) : (
        <div className="wa-list">
          <button className="wa-row" disabled={!owes} onClick={sendMessage}>
            <span className="wa-ic"><MessageCircle size={20} /></span>
            <span className="wa-t"><b>Message with the amounts</b><span>Opens {tag.name}’s chat with the card-wise dues typed in</span></span>
          </button>
          <button className="wa-row" disabled={busy} onClick={sendImage}>
            <span className="wa-ic"><ImageDown size={20} /></span>
            <span className="wa-t"><b>Picture of the dues</b><span>{img ? 'Copies the picture and opens their chat. Tap the message box, then Paste.' : 'Getting the picture ready…'}</span></span>
          </button>
          <button className="wa-row" disabled={busy || groups.length === 0} onClick={sendPdf}>
            <span className="wa-ic"><FileText size={20} /></span>
            <span className="wa-t"><b>Statement of dues (PDF)</b><span>Opens the share sheet. Pick WhatsApp, then {tag.name}</span></span>
          </button>
          <div className="tiny muted" style={{ textAlign: 'center', paddingTop: 4 }}>Chat number: +{number}</div>
        </div>
      )}
    </Sheet>
  );
}

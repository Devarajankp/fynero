import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Check, ChevronDown, CreditCard as CardIcon, FileText, Landmark, Link2, Plus, Smartphone, Trash2, UserRound, Info } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import type { Account, TxType } from '../data/types';
import { CATEGORIES, CREDIT_CATEGORIES, SPEND_CATEGORIES, catOf, customCategories, guessCategory, guessCreditCategory } from '../lib/categories';
import { NewCategory } from './NewCategory';
import { addDays, fmtDate } from '../lib/dates';
import { buildCycles, cardState, cycleIndexOf, round2, savingsState, statementChoices, statementDaySplit } from '../lib/cycle';
import { equalSplit, joinNames, sharesOf, tagFieldsFor } from '../lib/shares';
import { matchPerson } from '../lib/names';
import { currencySymbol, fmtMoney, groupInput, parseAmount, uid } from '../lib/format';
import { haptic } from '../lib/device';
import { AccountPicker, PeoplePicker, type PickedPerson } from './Pickers';
import { CatIcon, Chip, Field, Money, Seg, Sheet, Switch, cx, vars } from './ui';
import { MiniCard } from './CreditCard';
import { accentOf } from '../lib/cardLooks';
import { DatePanel } from './DatePanel';
import { AccountSelect } from './AccountSelect';
import { appVersion } from '../lib/update';

interface Pe { key: string; id: string | null; name: string; share: string }

type Mode = 'expense' | 'refund' | 'income' | 'payment' | 'transfer';

export function AddSheet({ accountId, kind, tagId, editId }: { accountId?: string; kind?: Mode; tagId?: string; editId?: string }) {
  const close = useUI((s) => s.close);
  const { accounts, tags, txns, statements, today, selectedId, settings, addTxns, updateTxn, removeTxn, addTag, payBill, toast, updateSettings } = useStore();
  const active = accounts.filter((a) => !a.archived);
  const editing = editId ? txns.find((t) => t.id === editId) : undefined;
  const group = editing?.groupId ? txns.filter((t) => t.groupId === editing.groupId) : [];
  const isLinked = group.length > 1;

  const firstId = editing?.accountId ?? accountId ?? selectedId ?? active[0]?.id ?? '';
  const [accId, setAccId] = useState(firstId);
  // a savings sheet lists only savings accounts and a card sheet only cards; from a person's page you can switch
  const [listKind, setListKind] = useState<'credit' | 'savings'>(() => accounts.find((a) => a.id === firstId)?.kind ?? 'credit');
  const acc = accounts.find((a) => a.id === accId);
  const isCredit = acc?.kind === 'credit';

  const initialMode: Mode = editing ? (editing.type as Mode) : kind ?? 'expense';
  const [mode, setMode] = useState<Mode>(initialMode);

  const state = useMemo(() => (acc && acc.kind === 'credit' ? cardState(acc, txns, today, statements) : null), [acc, txns, today, statements]);
  const [amount, setAmount] = useState(() => {
    if (editing) return groupInput(String(editing.amount));
    if (initialMode === 'payment' && accountId) {
      const a = accounts.find((x) => x.id === accountId);
      const st = a?.kind === 'credit' ? cardState(a, txns, today, statements) : null;
      if (st && st.billedDue > 0) return groupInput(String(st.billedDue));
    }
    return '';
  });
  const [desc, setDesc] = useState(editing?.description ?? '');
  const [cat, setCat] = useState(editing?.category ?? 'General');
  const [catTouched, setCatTouched] = useState(!!editing);
  const [date, setDate] = useState(editing?.date ?? today);
  const [note, setNote] = useState(editing?.note ?? '');
  const [dateOpen, setDateOpen] = useState(false);
  const descRef = useRef<HTMLTextAreaElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const amtRef = useRef<HTMLInputElement>(null);
  const focusAmount = () => amtRef.current?.focus({ preventScroll: true });
  // a new entry starts with the cursor in the amount box, so the number pad is ready (editing does not)
  useLayoutEffect(() => { if (!editing) focusAmount(); }, []); // eslint-disable-line
  // everyone this spend was for. One person keeps the old behaviour (no amount = they owe all of it); two or more split the amount.
  const [people, setPeople] = useState<Pe[]>(() => {
    if (editing) {
      const sh = sharesOf(editing);
      const keep = sh.length > 1 || editing.tagAmount != null;
      return sh.map((x) => ({ key: uid(), id: x.tagId, name: tags.find((t) => t.id === x.tagId)?.name ?? '', share: keep ? groupInput(String(x.amount)) : '' }));
    }
    const t0 = tags.find((t) => t.id === tagId);
    return t0 ? [{ key: uid(), id: t0.id, name: t0.name, share: '' }] : [];
  });
  const [splitMode, setSplitMode] = useState<'equal' | 'custom'>(() => {
    const sh = editing ? sharesOf(editing) : [];
    if (sh.length < 2 || !editing) return 'equal';
    const same = (a: number[]) => a.every((v, i) => Math.abs(v - sh[i].amount) < 0.005);
    return same(equalSplit(editing.amount, sh.length, false)) || same(equalSplit(editing.amount, sh.length, true)) ? 'equal' : 'custom';
  });
  const [includeMe, setIncludeMe] = useState(() => {
    const sh = editing ? sharesOf(editing) : [];
    return !!editing && sh.length > 1 && !equalSplit(editing.amount, sh.length, false).every((v, i) => Math.abs(v - sh[i].amount) < 0.005);
  });
  const setPersonList = (list: PickedPerson[]) => setPeople(list.map((v) => people.find((p) => p.key === v.key) ?? { ...v, share: '' }));
  const [catOpen, setCatOpen] = useState(false);
  const [newCat, setNewCat] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [payFrom, setPayFrom] = useState<string>('other');
  const [to, setTo] = useState<string>('');
  const [confirmDel, setConfirmDel] = useState(false);
  const [pin, setPin] = useState<string | null>(editing?.billedOn ?? null); // put this spend on a specific statement
  const [showPin, setShowPin] = useState(!!editing?.billedOn);
  const [personTouched, setPersonTouched] = useState(!!(editing?.tagId ?? tagId));
  const [autoWho, setAutoWho] = useState<string | null>(null);

  // keep the mode valid for the account type
  const modes: { v: Mode; label: string }[] = isCredit
    ? [{ v: 'expense', label: 'Spend' }, { v: 'payment', label: 'Payment' }, { v: 'refund', label: 'Refund' }]
    : [{ v: 'expense', label: 'Debit' }, { v: 'income', label: 'Credit' }, { v: 'transfer', label: 'Transfer' }];
  useEffect(() => {
    if (editing) return;
    if (!modes.some((m) => m.v === mode)) setMode('expense');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accId]);

  // auto-suggest category while typing a description
  useEffect(() => {
    if (catTouched || mode === 'payment' || mode === 'transfer') return;
    if (mode === 'income') { setCat(guessCreditCategory(desc)); return; }
    setCat(guessCategory(desc));
  }, [desc, catTouched, mode]);

  // a person's name in the description means "spent for that person" (turn off in Settings → Features)
  useEffect(() => {
    if (editing || personTouched || !settings.autoTag || mode !== 'expense') { if (autoWho) setAutoWho(null); return; }
    const hit = matchPerson(desc, tags.filter((t) => !t.archived));
    if (hit) { setPeople([{ key: uid(), id: hit.id, name: hit.name, share: '' }]); setAutoWho(hit.name); }
    else if (autoWho) { setPeople([]); setAutoWho(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desc, mode, tags.length]);

  // when switching to "pay bill", suggest the amount due
  useEffect(() => {
    if (editing || mode !== 'payment' || !state || amount) return;
    if (state.billedDue > 0) setAmount(groupInput(String(state.billedDue)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, accId]);

  const recent = useMemo(() => {
    const seen = new Set<string>();
    const out: { d: string; c: string; who: string[] }[] = [];
    for (const t of [...txns].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))) {
      if (t.type !== 'expense' || !t.description || t.category === 'Bill Payment' || t.category === 'Transfer') continue;
      const k = t.description.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ d: t.description, c: t.category, who: sharesOf(t).map((x) => x.tagId) });
      if (out.length >= 7) break;
    }
    return out;
  }, [txns]);

  // the two text boxes grow with what is typed, so long text is easy to read and edit
  useLayoutEffect(() => {
    for (const [el, max] of [[descRef.current, 96], [noteRef.current, 200]] as const) {
      if (!el) continue;
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, max) + 'px';
    }
  }, [desc, note, mode]);
  const savings = active.filter((a) => a.kind === 'savings' && a.id !== accId);
  useEffect(() => { if (!to && savings[0]) setTo(savings[0].id); }, [savings.length]); // eslint-disable-line

  const amt = parseAmount(amount);
  const canTag = mode === 'expense' && !isLinked;
  // a person you just typed (not created yet) counts too: this was the "can't add a tag" bug
  const tagged = canTag && people.length > 0;
  const n = people.length;
  const equal = equalSplit(amt, n, includeMe);
  // what each person owes: one person with no amount owes all of it; several people split equally or by the amounts typed
  const shares = n === 1 ? [parseAmount(people[0].share) > 0 ? parseAmount(people[0].share) : amt] : splitMode === 'equal' ? equal : people.map((p) => parseAmount(p.share));
  const owedSum = round2(shares.reduce((a, b) => a + b, 0));
  const overBy = tagged && amt > 0 ? round2(owedSum - amt) : 0;
  const peopleNames = people.map((p) => p.name.trim()).filter(Boolean);

  // on the day a statement is generated the date cannot decide: ask, and remember the answer for this card
  const spending = !!acc && isCredit && (mode === 'expense' || mode === 'refund') && !isLinked;
  const onDay = spending && date ? statementDaySplit(acc, statements, date) : null;
  const dayKey = `${accId}|${date}`;
  const [dayPick, setDayPick] = useState<{ key: string; next: boolean } | null>(null);
  const picked = dayPick?.key === dayKey ? dayPick.next : null;
  const asSaved = !!editing && editing.date === date && editing.accountId === accId;
  let billedOn = pin;
  if (onDay && picked != null) billedOn = picked ? onDay.nextKey : null;
  else if (onDay && !pin && !asSaved && settings.stmtDayNext?.[accId]) billedOn = onDay.nextKey;
  // pinned somewhere else entirely (bank posted it very late): keep the ordinary picker
  const askDay = !!onDay && (billedOn == null || billedOn === onDay.nextKey);
  const pickDay = (next: boolean) => { haptic(8); setDayPick({ key: dayKey, next }); setPin(null); };

  // where will this spend land? (used for a friendly hint)
  let landing = '';
  let landCycle: ReturnType<typeof buildCycles>[number] | undefined;
  if (acc && isCredit && (mode === 'expense' || mode === 'refund') && date) {
    const cycles = buildCycles(acc, statements, billedOn && billedOn < date ? billedOn : date, addDays(today, 62));
    landCycle = cycles[cycleIndexOf({ date, type: mode as TxType, billedOn }, cycles)];
    if (landCycle) landing = landCycle.stmt <= today
      ? `${billedOn ? 'Goes on' : 'Already billed on'} statement ${fmtDate(landCycle.stmt)} · due ${fmtDate(landCycle.due)}`
      : `${billedOn ? 'Goes on' : 'Will be billed on'} statement ${fmtDate(landCycle.stmt)} · due ${fmtDate(landCycle.due)}`;
  }
  const choices = acc && isCredit && showPin ? statementChoices(acc, statements, txns, today, date, 7) : [];

  const valid = !!acc && amt > 0 && (!tagged || (overBy <= 0.004 && (n < 2 || shares.every((x) => x > 0)))) && (mode !== 'transfer' || !!to);

  const save = () => {
    if (!acc || !valid) return;
    const resolved = tagged ? people.map((p, i) => ({ id: p.id ?? addTag({ name: p.name.trim() }).id, share: shares[i] })) : [];
    const base = { date, note: note.trim() };
    const tagFields = tagFieldsFor(resolved, amt);
    if (onDay && picked != null) updateSettings({ stmtDayNext: { ...settings.stmtDayNext, [acc.id]: picked } });

    if (editing) {
      updateTxn(editing.id, {
        accountId: isLinked ? editing.accountId : accId, amount: amt, description: desc.trim(), category: cat, ...base,
        ...(isLinked ? {} : tagFields), ...(isLinked ? {} : { type: mode as TxType }), billedOn: isCredit && mode !== 'payment' && !isLinked ? billedOn : null
      });
      toast('Changes saved');
    } else if (mode === 'payment' && isCredit) {
      payBill({ accountId: acc.id, amount: amt, date, fromId: payFrom !== 'other' ? payFrom : null, note: desc.trim() });
      toast(`Bill payment of ${fmtMoney(amt)} saved`);
    } else if (mode === 'transfer') {
      const dest = accounts.find((a) => a.id === to);
      const gid = uid();
      addTxns([
        { accountId: acc.id, amount: amt, type: 'expense', category: 'Transfer', description: `Transfer to ${dest?.bank ?? ''} ${dest?.last4 ?? ''}`.trim(), groupId: gid, ...base },
        { accountId: to, amount: amt, type: 'income', category: 'Transfer', description: `Transfer from ${acc.bank} ${acc.last4}`, groupId: gid, ...base }
      ]);
      toast('Transfer saved');
    } else {
      addTxns([{ accountId: acc.id, amount: amt, type: mode as TxType, category: mode === 'income' && cat === 'General' ? 'General' : cat, description: desc.trim(), ...base, ...tagFields, billedOn: spending ? billedOn : null }]);
      const who = tagged ? joinNames(peopleNames) : '';
      toast(who ? `Saved · ${who} ${n > 1 ? 'owe' : 'owes'} ${fmtMoney(owedSum)}` : `${mode === 'income' ? 'Credit' : mode === 'refund' ? 'Refund' : isCredit ? 'Spend' : 'Debit'} saved · ${fmtMoney(amt)}`);
    }
    haptic([12, 40, 18]);
    close();
  };

  const del = () => {
    if (!editing) return;
    if (!confirmDel) { setConfirmDel(true); setTimeout(() => setConfirmDel(false), 3500); return; }
    removeTxn(editing.id);
    toast('Deleted');
    close();
  };

  if (!active.length) {
    return (
      <Sheet title="Add transaction" onClose={close}>
        <div className="empty"><div className="big"><CardIcon size={22} /></div><b>Add a card first</b><p className="small">You need at least one credit card or savings account before you can add transactions.</p>
          <button className="btn primary" onClick={() => useUI.getState().open({ type: 'card' })}>Add a card</button></div>
      </Sheet>
    );
  }

  const catKind = mode === 'income' ? 'credit' : 'spend';
  void settings.customCategories; // re-draw when you add or remove one
  const cats = [...(mode === 'income' ? CREDIT_CATEGORIES : SPEND_CATEGORIES), ...customCategories(catKind)];
  const saveCat = (name: string, icon: string) => {
    useStore.getState().updateSettings({ customCategories: [...(settings.customCategories ?? []), { name, icon, kind: catKind }] });
    setCat(name); setCatTouched(true); setNewCat(false); setCatOpen(false); haptic(8);
  };
  const dropCat = (name: string) => {
    useStore.getState().updateSettings({ customCategories: (settings.customCategories ?? []).filter((c) => c.name !== name) });
    if (cat === name) setCat('General');
  };
  const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const inflow = mode === 'refund' || mode === 'income' || mode === 'payment';
  const amountColor = inflow ? 'var(--good)' : 'var(--bad)';
  const sav = acc && !isCredit ? savingsState(acc, txns, today) : null;
  // what is left after this entry: free limit on a card, balance on a savings account
  const left = acc && state && isCredit && acc.limit > 0 ? round2(state.available + (inflow ? amt : -amt)) : sav ? round2(sav.balance + (inflow ? amt : -amt)) : null;
  const dateText = date === today ? 'Today' : date === addDays(today, -1) ? 'Yesterday' : fmtDate(date, true);
  const title = editing ? 'Edit transaction' : `Add ${mode === 'payment' ? 'payment' : mode === 'refund' ? 'refund' : mode === 'transfer' ? 'transfer' : mode === 'income' ? 'credit' : isCredit ? 'spend' : 'debit'}`;
  const saveLabel = editing ? 'Save changes' : mode === 'payment' ? 'Save payment' : mode === 'transfer' ? 'Move money' : mode === 'refund' ? 'Save refund' : mode === 'income' ? 'Save credit' : isCredit ? 'Save spend' : 'Save debit';
  const colorOf = (id: string | null) => (id ? tags.find((t) => t.id === id)?.color : undefined) ?? 'var(--a)';
  const [ip, dp] = amount.split('.');
  const note2 = (() => {
    if (!acc || !isCredit || mode !== 'expense') return '';
    const where = `Saved in ${acc.name || acc.bank}’s ${landCycle && landCycle.stmt <= today ? 'billed' : 'unbilled'} spends.`;
    if (!tagged || amt <= 0) return where;
    return `${where} ${joinNames(peopleNames)} ${n > 1 && splitMode === 'equal' ? 'each get' : n > 1 ? 'owe' : 'owes'} ${n > 1 && splitMode === 'equal' ? fmtMoney(shares[0] ?? 0, { decimals: 2 }) : fmtMoney(owedSum, { decimals: 2 })} on People.`;
  })();

  return (
    <Sheet arc accent={acc ? accentOf(acc, settings) : undefined} title={title} sub={`Fynero ${appVersion().v}${appVersion().sha ? ' · ' + appVersion().sha.slice(0, 7) : ''}`} onClose={close}>
      {!isLinked && <Seg className="qa-seg" value={mode} onChange={(v) => { setMode(v); if (!editing) focusAmount(); if (!editing) setAmount(v === 'payment' && state && state.billedDue > 0 ? groupInput(String(state.billedDue)) : amount); }} options={modes.map((m) => ({ v: m.v, label: m.label }))} />}
      {isLinked && <div className="hint"><span><Link2 size={16} /></span><div>This entry is linked to another one (a bill payment or transfer). Changing the amount or date updates both.</div></div>}

      {/* amount: big, red for money going out */}
      <div className="qa-amount">
        <span className="qa-l">{mode === 'payment' ? 'Amount paid' : mode === 'income' ? 'Amount credited' : mode === 'refund' ? 'Refund amount' : 'Amount'}</span>
        <label className={cx('qa-amt', !amount && 'is-empty')} style={{ color: amountColor }}>
          <span className="qa-amt-show num" aria-hidden>
            <em>{inflow ? '+' : '−'}</em><i>{currencySymbol()}</i>{ip || '0'}<small>.{(dp ?? '').padEnd(2, '0')}</small><u />
          </span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(groupInput(e.target.value))} aria-label="Amount" ref={amtRef} />
        </label>
        {left != null && <span className="qa-left">{isCredit ? 'Available after this' : 'Balance after this'}: <b className="num"><Money v={left} decimals={2} /></b></span>}
        {mode === 'payment' && state && state.billedDue > 0 && (
          <div className="row" style={{ marginTop: 6 }}><Chip onClick={() => setAmount(groupInput(String(state.billedDue)))}>Full bill {fmtMoney(state.billedDue)}</Chip></div>
        )}
      </div>

      {/* which card or account: a select-style list */}
      {!isLinked && (
        <div className="qa-sec">
          <span className="qa-l">{mode === 'transfer' ? 'Move money from' : isCredit ? 'Card' : 'Account'}</span>
          {tagId && !editing && accounts.some((a) => !a.archived && a.kind === 'credit') && accounts.some((a) => !a.archived && a.kind === 'savings') && (
            <Seg className="qa-seg" value={listKind} onChange={(k) => { setListKind(k); const first = active.find((a) => a.kind === k); if (first) { setAccId(first.id); setMode('expense'); } }} options={[{ v: 'credit', label: 'Credit card' }, { v: 'savings', label: 'Savings account' }]} />
          )}
          <AccountSelect accounts={active.filter((a) => a.kind === listKind)} value={accId} onChange={setAccId} />
        </div>
      )}

      {mode === 'payment' && isCredit && (
        <Field label="Paid from">
          <div className="chips-wrap">
            <Chip on={payFrom === 'other'} onClick={() => setPayFrom('other')}><Smartphone size={14} /> UPI / other app</Chip>
            {active.filter((a) => a.kind === 'savings').map((a) => <Chip key={a.id} on={payFrom === a.id} onClick={() => setPayFrom(a.id)}><Landmark size={14} /> {a.bank} {a.last4}</Chip>)}
          </div>
        </Field>
      )}
      {mode === 'transfer' && (
        savings.length ? (
          <AccountPicker label="Move money to" accounts={savings} value={to} onChange={setTo} />
        ) : <div className="hint"><span><Info size={16} /></span><div>Add a second savings account to transfer between them.</div></div>
      )}

      {mode !== 'transfer' && (
        <div className="qa-sec">
          <label className="qa-desc">
            <span className="qa-ic"><CatIcon category={mode === 'payment' ? 'Bill Payment' : cat} size={38} /></span>
            <textarea ref={descRef} rows={1} value={desc} onChange={(e) => setDesc(e.target.value.replace(/\n/g, ' '))} aria-label={mode === 'payment' ? 'Note' : 'Description'}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }} enterKeyHint="done"
              placeholder={mode === 'income' ? 'Received from, e.g. Salary' : mode === 'payment' ? 'Note, e.g. Paid via Mobikwik' : isCredit ? 'Where did you spend?' : 'Paid to, e.g. UPI, rent'} maxLength={120} />
          </label>
          {mode === 'expense' && !editing && recent.length > 0 && !desc && (
            <div className="qa-sugg">
              {recent.slice(0, 4).map((r) => (
                <button key={r.d} type="button" onClick={() => { setDesc(r.d); setCat(r.c); setCatTouched(true); const who = r.who.filter((id) => tags.some((x) => x.id === id)); if (who.length) { setSplitMode('equal'); setPeople(who.map((id) => ({ key: uid(), id, name: tags.find((x) => x.id === id)!.name, share: '' }))); } }}><span className="ell">{r.d}</span></button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className={cx('qa-tiles', !(mode === 'expense' || mode === 'refund' || mode === 'income') && 'one')}>
        <button type="button" className={cx('qa-tile', dateOpen && 'open')} aria-expanded={dateOpen} onClick={() => { haptic(6); setDateOpen(!dateOpen); setCatOpen(false); }}>
          <span className="qa-ic soft"><Calendar size={19} /></span>
          <span className="qa-tile-t"><em>Date</em><b>{dateText}</b></span>
          <ChevronDown size={18} className={cx('qa-chev', dateOpen && 'up')} />
        </button>
        {(mode === 'expense' || mode === 'refund' || mode === 'income') && (
          <button type="button" className="qa-tile" aria-expanded={catOpen} onClick={() => { haptic(6); setCatOpen(!catOpen); setDateOpen(false); }}>
            <span className="qa-ic soft"><CatIcon category={cat} size={38} /></span>
            <span className="qa-tile-t"><em>Category</em><b className="ell">{cat}</b></span>
            <ChevronDown size={18} className={cx('qa-chev', catOpen && 'up')} />
          </button>
        )}
      </div>
      {dateOpen && <DatePanel value={date} today={today} onPick={(v) => { setDate(v); setDateOpen(false); }} />}
      {catOpen && (
        <div className="qa-cats">
          {newCat ? (
            <NewCategory taken={[...CATEGORIES.map((c) => c.name), ...(settings.customCategories ?? []).map((c) => c.name)]} onSave={saveCat} onCancel={() => setNewCat(false)} />
          ) : (
            <div className="grid-cats">
              {cats.map((c) => {
                const Icon = c.icon;
                return (
                  <div key={c.name} className="qa-cat-w">
                    <button type="button" className={cx('cat-tile', cat === c.name && 'on')} style={vars({ '--c': c.color })} onClick={() => { setCat(c.name); setCatTouched(true); setCatOpen(false); haptic(8); }}>
                      <span className="ic"><Icon /></span>{c.name}
                    </button>
                    {c.custom && <button type="button" className="qa-cat-x" aria-label={`Remove ${c.name}`} onClick={() => dropCat(c.name)}>×</button>}
                  </div>
                );
              })}
              <button type="button" className="cat-tile qa-cat-new" onClick={() => setNewCat(true)}>
                <span className="ic">+</span>New category
              </button>
            </div>
          )}
        </div>
      )}
      {askDay && onDay && (
        <div className="qa-day" role="group" aria-label="Which bill is this spend on">
          <b>{date === today ? 'The statement is generated today' : `Statement day, ${fmtDate(onDay.thisStmt, true)}`}. Which bill is it on?</b>
          <div className="qa-day-b">
            <button type="button" aria-pressed={billedOn == null} className={cx(billedOn == null && 'on')} onClick={() => pickDay(false)}><em>This bill</em><span>Billed, {fmtDate(onDay.thisStmt, true)}</span></button>
            <button type="button" aria-pressed={billedOn != null} className={cx(billedOn != null && 'on')} onClick={() => pickDay(true)}><em>Next bill</em><span>Unbilled, {fmtDate(onDay.nextStmt, true)}</span></button>
          </div>
        </div>
      )}
      {landing && !askDay && (
        <span className="tiny row qa-land">
          <span className="row" style={{ gap: 5 }}><Calendar size={13} /> {landing}</span>
          {!showPin && !editing?.groupId && <button type="button" className="tiny bold" style={{ color: 'var(--ink)', textDecoration: 'underline' }} onClick={() => setShowPin(true)}>Change</button>}
        </span>
      )}
      {showPin && !askDay && isCredit && (mode === 'expense' || mode === 'refund') && (
        <Field label="Put it on this statement" hint="Normally the date decides. Pick a statement only if the bank billed it on a different one.">
          <div className="chips-wrap">
            <Chip on={billedOn == null} onClick={() => { setPin(null); setDayPick(null); }}>Automatic</Chip>
            {choices.map((c) => <Chip key={c.key} on={billedOn === c.key} onClick={() => { setPin(c.key); setDayPick(null); }}>{fmtDate(c.stmt, true)}</Chip>)}
          </div>
        </Field>
      )}

      {/* split with people: one or several */}
      {canTag && (
        <div className="qa-split">
          <div className="qa-split-h">
            <b>Split with people</b>
            {n > 1 && <button type="button" className="qa-eq" onClick={() => { const v = splitMode === 'equal' ? 'custom' : 'equal'; if (v === 'custom') setPeople(people.map((p, i) => ({ ...p, share: equal[i] ? groupInput(String(equal[i])) : p.share }))); setSplitMode(v); }}><Check size={14} strokeWidth={3} /> {splitMode === 'equal' ? 'Equal' : 'Custom'}</button>}
          </div>
          {autoWho && n > 0 && <div className="tiny row" style={{ color: 'var(--info)', gap: 6, marginTop: 4 }}><UserRound size={13} /> Tagged to {autoWho} because the description has their name.</div>}
          <div className="qa-people">
            {people.map((p, i) => (
              <span key={p.key} className="qa-pchip" style={vars({ '--pc': colorOf(p.id) })}>
                <button type="button" className="qa-pchip-x" aria-label={`Remove ${p.name}`} onClick={() => { haptic(6); setPeople(people.filter((x) => x.key !== p.key)); setPersonTouched(true); setAutoWho(null); }}><Check size={14} strokeWidth={3} /></button>
                <span className="ell">{p.name || 'New person'}</span>
                {n > 1 && splitMode === 'custom'
                  ? <input className="qa-pin" inputMode="decimal" aria-label={`${p.name} owes`} placeholder={equal[i] ? groupInput(String(equal[i])) : '0'} value={p.share} onChange={(e) => setPeople(people.map((x) => (x.key === p.key ? { ...x, share: groupInput(e.target.value) } : x)))} />
                  : <b className="num">{currencySymbol()}{money(shares[i] ?? 0)}</b>}
              </span>
            ))}
            <button type="button" className="qa-padd" aria-expanded={pickOpen} onClick={() => { haptic(6); setPickOpen(!pickOpen); }}><Plus size={16} /> Add</button>
          </div>
          {pickOpen && <div className="qa-pick"><PeoplePicker tags={tags} value={people.map(({ key, id, name }) => ({ key, id, name }))} onChange={(v) => { setPersonList(v); setPersonTouched(true); setAutoWho(null); }} /></div>}
          {n === 1 && (
            <label className="qa-share"><span>{people[0].name.trim() || 'Their'} owes</span>
              <input inputMode="decimal" placeholder={amt ? groupInput(String(amt)) : 'Full amount'} value={people[0].share} onChange={(e) => setPeople([{ ...people[0], share: groupInput(e.target.value) }])} aria-label="Their share" />
            </label>
          )}
          {n > 1 && splitMode === 'equal' && (
            <label className="split-me row" style={{ gap: 10, marginTop: 8 }}>
              <Switch on={includeMe} onChange={setIncludeMe} label="Include me in the split" />
              <span className="small">Include me in the split <span className="muted">({n + 1} equal parts)</span></span>
            </label>
          )}
          {n > 0 && amt > 0 && (overBy > 0.004
            ? <div className="qa-sum bad">That is {fmtMoney(overBy)} more than the amount. Lower someone’s share.</div>
            : <div className="qa-sum"><Check size={14} strokeWidth={3} /> {shares.map((x) => money(x)).join(' + ')}{amt - owedSum > 0.004 ? ` + you ${money(round2(amt - owedSum))}` : ''} = {money(amt)}</div>)}
        </div>
      )}

      <label className="qa-note"><FileText size={18} /><textarea ref={noteRef} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Add details, optional. You can write several lines." aria-label="Details" /></label>

      <div className="row" style={{ gap: 10 }}>
        {editing && <button className={cx('btn', confirmDel && 'danger')} style={{ height: 56, borderRadius: 999 }} onClick={del} aria-label="Delete"><Trash2 size={18} />{confirmDel ? (isLinked ? 'Delete both?' : 'Tap to confirm') : ''}</button>}
        <button className="qa-save" disabled={!valid} onClick={save}><Check size={20} /> {saveLabel}</button>
      </div>
      {(note2 || (editing && tagged)) && <p className="qa-foot">{note2 || `${joinNames(peopleNames)} ${n > 1 ? 'owe' : 'owes'} ${fmtMoney(owedSum)} for this.`}</p>}
    </Sheet>
  );
}

export type { Account };

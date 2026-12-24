import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Archive, CalendarClock, Link2, Palette, RotateCw, Trash2 } from 'lucide-react';
import { useStore } from '../data/store';
import { CardArt } from './CardArt';
import { PatternLayer, PATTERN_LABEL } from './PatternArt';
import { LOOKS } from '../lib/cardLooks';
import { useUI } from '../data/ui';
import type { Account, AccountKind, Network, Pattern } from '../data/types';
import { suggestTheme } from '../lib/bankThemes';
import { CARD_COLORS, NETWORKS, PATTERNS, cardGradient, isValidHex, normHex } from '../lib/themes';
import { addDays, fmtDate, todayISO } from '../lib/dates';
import { lastStatementDate, nextStatementAfter } from '../lib/cycle';
import { fmtMoney, groupInput, parseAmount, uid } from '../lib/format';
import { openingPatch, parseOpening } from '../lib/openingBalance';
import { relink } from '../lib/limits';
import { CreditCardFace } from './CreditCard';
import { Chip, Field, Seg, Sheet, Switch, cx, vars } from './ui';

const NET_LABEL: Record<Network, string> = { visa: 'Visa', mastercard: 'Mastercard', rupay: 'RuPay', amex: 'Amex', diners: 'Diners', other: 'Other' };

export function CardForm({ id, kind: kindIn }: { id?: string; kind?: AccountKind }) {
  const close = useUI((s) => s.close);
  const { accounts, addAccount, updateAccount, removeAccount, toast, settings, updateSettings, txns } = useStore();
  const ex = id ? accounts.find((a) => a.id === id) : undefined;

  const [kind, setKind] = useState<AccountKind>(ex?.kind ?? kindIn ?? 'credit');
  const [bank, setBank] = useState(ex?.bank ?? '');
  const [name, setName] = useState(ex?.name ?? '');
  const [last4, setLast4] = useState(ex?.last4 ?? '');
  const [network, setNetwork] = useState<Network>(ex?.network ?? 'visa');
  const [holder, setHolder] = useState(ex?.holder ?? settings.displayName.toUpperCase());
  const [limit, setLimit] = useState(ex ? groupInput(String(ex.limit)) : '');
  const [billingDay, setBillingDay] = useState(String(ex?.billingDay ?? 1));
  const [dueDays, setDueDays] = useState(String(ex?.dueDays ?? 20));
  const [opening, setOpening] = useState(ex && ex.openingBalance ? groupInput(String(ex.openingBalance)) : '');
  const [openingTouched, setOpeningTouched] = useState(false);
  const [okOpening, setOkOpening] = useState(false); // second tap needed when the earlier balance really changes
  const [helpline, setHelpline] = useState(ex?.helpline ?? '');
  const [theme, setTheme] = useState(ex?.theme ?? CARD_COLORS[(accounts.length * 3) % CARD_COLORS.length].hex);
  const [hex, setHex] = useState(ex?.theme ?? '');
  const [lookId, setLookId] = useState<string | null>(ex ? settings.cardLooks?.[ex.id] ?? null : null);
  const [lookTouched, setLookTouched] = useState(false);
  const [pattern, setPattern] = useState<Pattern>(ex?.pattern ?? 'diamond');
  const [flip, setFlip] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [styled, setStyled] = useState(!!ex); // true once you pick a colour / pattern / network yourself

  // shared limit: other cards that use the same limit as this one
  const myGroup = ex ? (settings.limitGroups ?? []).find((g) => g.cardIds.includes(ex.id)) : undefined;
  const others = useMemo(() => accounts.filter((a) => a.kind === 'credit' && !a.archived && a.id !== id)
    .sort((a, b) => Number(b.bank.trim().toLowerCase() === bank.trim().toLowerCase()) - Number(a.bank.trim().toLowerCase() === bank.trim().toLowerCase())), [accounts, id, bank]);
  const [linkOn, setLinkOn] = useState(!!myGroup);
  const [linked, setLinked] = useState<string[]>(() => (myGroup ? myGroup.cardIds.filter((x) => x !== ex?.id) : []));
  const [gLimit, setGLimit] = useState(myGroup ? groupInput(String(myGroup.limit)) : '');
  const [gName, setGName] = useState(myGroup?.name ?? '');
  const sameBank = others.filter((a) => a.bank.trim().toLowerCase() === bank.trim().toLowerCase() && bank.trim() !== '');
  const turnLink = (on: boolean) => {
    setLinkOn(on);
    if (on && !linked.length) {
      const pick = sameBank.map((a) => a.id);
      setLinked(pick);
      if (!gLimit) setGLimit(groupInput(String(Math.max(parseAmount(limit), ...others.filter((a) => pick.includes(a.id)).map((a) => a.limit)) || '')));
      if (!gName) setGName(bank.trim());
    }
  };

  // known bank → its brand colours (real card art can't be downloaded, so these are close lookalikes)
  const sug = useMemo(() => suggestTheme(bank, name), [bank, name]);
  useEffect(() => {
    if (ex || styled || !sug) return;
    setTheme(sug.hex); setHex(''); setPattern(sug.pattern);
    if (sug.network) setNetwork(sug.network);
  }, [sug, styled, ex]);

  const bd = Math.max(1, Math.min(31, parseInt(billingDay) || 1));
  const dd = Math.max(0, Math.min(60, parseInt(dueDays) || 0));
  const today = todayISO();
  const nextStmt = nextStatementAfter(bd, today);
  const lastStmt = lastStatementDate(bd, today);
  const isCredit = kind === 'credit';
  const txnCount = useMemo(() => (id ? txns.filter((t) => t.accountId === id).length : 0), [id, txns]);

  const draft: Account = {
    id: id ?? 'draft', kind, bank: bank || (isCredit ? 'Your Bank' : 'Your Bank'), name, last4: last4.padEnd(4, '0').slice(0, 4), network,
    holder: holder || 'YOUR NAME', limit: parseAmount(limit), billingDay: bd, dueDays: dd, openingBalance: 0, theme, pattern,
    helpline, archived: false, sortOrder: 0, createdAt: ''
  };

  const valid = bank.trim().length > 0 && /^\d{4}$/.test(last4) && (!isCredit || parseAmount(limit) >= 0);

  const storedOpening = ex ? ex.openingBalance : null;
  const opChange = openingPatch(storedOpening, opening, openingTouched);
  const opChanged = ex != null && opChange.openingBalance !== undefined;
  const opDelta = opChanged ? (opChange.openingBalance as number) - (ex?.openingBalance ?? 0) : 0;

  const save = () => {
    if (!valid) return;
    if (opChanged && !okOpening) { setOkOpening(true); return; }
    const patch = {
      kind, bank: bank.trim(), name: name.trim(), last4, network, holder: holder.trim().toUpperCase(),
      limit: isCredit ? parseAmount(limit) : 0, billingDay: isCredit ? bd : 1, dueDays: isCredit ? dd : 0,
      ...opChange, // only when the earlier balance was really changed on purpose; a new limit or look never touches it
      theme, pattern, helpline: helpline.trim()
    };
    let cardId: string;
    if (ex) { updateAccount(ex.id, patch); cardId = ex.id; toast('Card updated'); }
    else { const a = addAccount(patch); useStore.getState().setSelected(a.id); cardId = a.id; toast(`${a.bank} added`); }
    if (lookTouched) {
      const next = { ...(settings.cardLooks ?? {}) };
      if (lookId) next[cardId] = lookId; else delete next[cardId];
      updateSettings({ cardLooks: next });
    }
    if (isCredit && (linkOn || myGroup)) {
      const sharedLimit = parseAmount(gLimit) || parseAmount(limit);
      updateSettings({ limitGroups: relink(settings.limitGroups, cardId, { with: linkOn ? linked : null, limit: sharedLimit, name: gName || bank, newId: uid() }) });
    }
    close();
  };

  const del = () => {
    if (!ex) return;
    if (!confirmDel) { setConfirmDel(true); setTimeout(() => setConfirmDel(false), 4000); return; }
    removeAccount(ex.id); toast('Card deleted'); close();
  };

  const openingField = (
    <>
      <Field label={isCredit ? 'Earlier balance (optional)' : 'Current balance'}
        hint={isCredit ? 'What you already owed this card before you started adding its spends here. It is counted in the bills, so change it only if it was typed wrong. A new limit does not need this.' : 'Your balance today. We keep it up to date from your entries.'}>
        <input className="input" inputMode="decimal" value={opening} placeholder="0"
          onChange={(e) => { setOpeningTouched(true); setOkOpening(false); setOpening(e.target.value.startsWith('-') ? '-' + groupInput(e.target.value) : groupInput(e.target.value)); }} />
      </Field>
      {opChanged && (
        <div className="hint" style={{ borderColor: 'var(--bad)' }}><span><AlertTriangle size={16} /></span><div>
          This {opDelta > 0 ? 'adds' : 'removes'} <b>{fmtMoney(Math.abs(opDelta))}</b> {opDelta > 0 ? 'to' : 'from'} what you owe on this card, so its bills will change.{' '}
          <button type="button" className="bold" style={{ color: 'var(--accent)', textDecoration: 'underline' }} onClick={() => { setOpening(ex && ex.openingBalance ? groupInput(String(ex.openingBalance)) : ''); setOpeningTouched(false); setOkOpening(false); }}>Put back {fmtMoney(ex?.openingBalance ?? 0)}</button>
        </div></div>
      )}
    </>
  );

  return (
    <Sheet title={ex ? 'Edit card' : isCredit ? 'Add credit card' : 'Add savings account'} onClose={close}>
      <div style={{ maxWidth: 360, width: '100%', margin: '0 auto' }} className="stack">
        <CreditCardFace acc={draft} lookOverride={lookTouched ? lookId : undefined} flipped={flip} onFlip={() => setFlip(!flip)}
          back={{ rows: isCredit ? [{ label: 'Limit', value: fmtMoney(draft.limit) }, { label: 'Statement', value: fmtDate(lastStmt) }, { label: 'Next bill', value: fmtDate(nextStmt) }, { label: 'Due', value: fmtDate(addDays(nextStmt, dd)) }] : [{ label: 'Opening', value: fmtMoney(parseOpening(opening)) }, { label: 'Type', value: 'Savings' }] }} />
        <p className="tiny muted center">Tap the card to flip it · only the last 4 digits are ever stored</p>
      </div>

      {!ex && <Seg value={kind} onChange={setKind} options={[{ v: 'credit', label: 'Credit card' }, { v: 'savings', label: 'Savings account' }]} />}

      <div className="row wrap" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 150px' }}><Field label="Bank"><input className="input" value={bank} onChange={(e) => setBank(e.target.value)} placeholder="e.g. SBI" maxLength={30} /></Field></div>
        <div style={{ flex: '1 1 150px' }}><Field label={isCredit ? 'Card name' : 'Account name'}><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={isCredit ? 'e.g. Cashback' : 'e.g. Salary account'} maxLength={30} /></Field></div>
      </div>
      <div className="row wrap" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 130px' }}><Field label="Last 4 digits"><input className="input" inputMode="numeric" value={last4} onChange={(e) => { const d = e.target.value.replace(/\D/g, ''); setLast4(d.length > 5 ? d.slice(-4) : d.slice(0, 4)); }} placeholder="1234" autoComplete="off" /></Field></div>
        <div style={{ flex: '2 1 190px' }}><Field label="Name on card"><input className="input" value={holder} onChange={(e) => setHolder(e.target.value)} placeholder="YOUR NAME" maxLength={30} /></Field></div>
      </div>

      <Field label="Network">
        <div className="chips-wrap">{NETWORKS.map((n) => <Chip key={n} on={network === n} onClick={() => { setNetwork(n); setStyled(true); }}>{NET_LABEL[n]}</Chip>)}</div>
      </Field>

      {isCredit && (
        <>
          <Field label="Credit limit"><input className="input" inputMode="decimal" value={limit} onChange={(e) => setLimit(groupInput(e.target.value))} placeholder="e.g. 1,00,000" /></Field>
          <div className="row wrap" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: '1 1 150px' }}><Field label="Bill generation day" hint="Day of the month your statement is made">
              <input className="input" inputMode="numeric" value={billingDay} onChange={(e) => setBillingDay(e.target.value.replace(/\D/g, '').slice(0, 2))} /></Field></div>
            <div style={{ flex: '1 1 150px' }}><Field label="Days to pay after that" hint="Usually 18–20 days">
              <input className="input" inputMode="numeric" value={dueDays} onChange={(e) => setDueDays(e.target.value.replace(/\D/g, '').slice(0, 2))} /></Field></div>
          </div>
          <div className="hint"><span><CalendarClock size={16} /></span><div>Example: your next statement is on <b>{fmtDate(nextStmt)}</b> and the due date will be <b>{fmtDate(addDays(nextStmt, dd))}</b>. Check your bank's statement if unsure.</div></div>

          {others.length > 0 && (
            <div className="panel flat stack" style={{ gap: 10 }}>
              <div className="row between" style={{ gap: 10 }}>
                <div className="grow">
                  <div className="bold small row" style={{ gap: 6 }}><Link2 size={15} /> Shares its limit with other cards</div>
                  <div className="tiny muted">Some cards from one bank use a single common limit. Turn this on and Fynero counts their usage together.</div>
                </div>
                <Switch on={linkOn} onChange={turnLink} label="Shared limit" />
              </div>
              {!linkOn && sameBank.length > 0 && <div className="tiny" style={{ color: 'var(--info)' }}>You have {sameBank.length} other {bank.trim()} card{sameBank.length > 1 ? 's' : ''}. Do they share one limit?</div>}
              {linkOn && (
                <>
                  <div className="label">Cards on the same shared limit</div>
                  <div className="chips-wrap">
                    {others.map((c) => <Chip key={c.id} on={linked.includes(c.id)} onClick={() => setLinked(linked.includes(c.id) ? linked.filter((x) => x !== c.id) : [...linked, c.id])}>{c.bank} {c.name} ••{c.last4}</Chip>)}
                  </div>
                  <div className="row wrap" style={{ alignItems: 'flex-start' }}>
                    <div style={{ flex: '2 1 160px' }}><Field label="Shared limit (total)" hint="The one limit all these cards use"><input className="input" inputMode="decimal" value={gLimit} onChange={(e) => setGLimit(groupInput(e.target.value))} placeholder="e.g. 1,50,000" /></Field></div>
                    <div style={{ flex: '1 1 120px' }}><Field label="Name"><input className="input" value={gName} onChange={(e) => setGName(e.target.value)} placeholder="e.g. Axis Bank" maxLength={24} /></Field></div>
                  </div>
                  {linked.length === 0 && <div className="tiny" style={{ color: 'var(--warn)' }}>Pick at least one more card to share the limit with.</div>}
                  <div className="tiny muted">Home, Cards and reminders then show one usage bar for all of them. A card keeps its own bills and due dates.</div>
                </>
              )}
            </div>
          )}
        </>
      )}

      {ex && isCredit && ex.openingBalance !== 0 ? (
        <details className="lk-classic" open={openingTouched}>
          <summary>Earlier balance on this card: {fmtMoney(ex.openingBalance)} <span className="tiny muted">(tap to see, leave it alone to keep it)</span></summary>
          {openingField}
        </details>
      ) : openingField}
      <Field label="Bank helpline (optional)"><input className="input" inputMode="tel" value={helpline} onChange={(e) => setHelpline(e.target.value)} placeholder="1800-…" maxLength={24} /></Field>

      <Field label="Card look" hint="This look is for this card only. Cards without one use the default look from Settings.">
        <div className="lk-strip" role="listbox" aria-label="Card look">
          <button type="button" role="option" aria-selected={lookTouched ? lookId === null : !lookId} className={cx('lk-tile', (lookTouched ? lookId === null : !lookId) && 'on')} onClick={() => { setLookId(null); setLookTouched(true); }}>
            <span className="lk-art" style={{ background: draft.theme }}><i className="lk-none">Classic</i></span><b>Classic colour</b>
          </button>
          {LOOKS.map((l) => (
            <button key={l.id} type="button" role="option" aria-selected={lookId === l.id} className={cx('lk-tile', lookId === l.id && 'on')} onClick={() => { setLookId(l.id); setLookTouched(true); setStyled(true); }}>
              <span className="lk-art"><CardArt look={l.id} /></span><b>{l.name}</b>
            </button>
          ))}
        </div>
      </Field>

      {sug && (
        <div className="hint"><span><Palette size={16} /></span><div>
          Looks like <b>{sug.label}</b> — {styled && !ex ? 'you chose your own look.' : ex ? 'its usual colours:' : 'we matched its colours.'}{' '}
          {(styled || ex) && <button type="button" className="bold" style={{ color: 'var(--accent)', textDecoration: 'underline' }} onClick={() => { setTheme(sug.hex); setHex(''); setPattern(sug.pattern); if (sug.network) setNetwork(sug.network); }}>Use them</button>}
          <div className="tiny muted" style={{ marginTop: 4 }}>The bank's real card picture isn't available to download, so Fynero draws a look-alike from the brand colours.</div>
        </div></div>
      )}
      <details className="lk-classic" open><summary>Classic colour and pattern</summary>
      <Field label="Card colour">
        <div className="row wrap" style={{ gap: 8 }}>
          {CARD_COLORS.map((c) => <button key={c.hex} type="button" aria-label={c.name} title={c.name} className={cx('swatch', theme === c.hex && 'on')} style={{ background: c.hex }} onClick={() => { setTheme(c.hex); setHex(''); setStyled(true); }} />)}
        </div>
        <input className="input" style={{ marginTop: 6 }} placeholder="Or type your own, e.g. #ff600a" value={hex} maxLength={7}
          onChange={(e) => { setStyled(true); setHex(e.target.value); if (isValidHex(e.target.value) && e.target.value.replace('#', '').length >= 6) setTheme(normHex(e.target.value)); }} />
      </Field>
      <Field label="Pattern">
        <div className="pat-grid" role="group" aria-label="Pattern">
          {PATTERNS.map((p) => (
            <button key={p} type="button" className={cx('pat-sw', pattern === p && 'on')} aria-pressed={pattern === p} onClick={() => { setPattern(p); setStyled(true); }}>
              <span className="pat-pv" style={{ background: cardGradient(theme) }}><PatternLayer pattern={p} /></span>
              <em>{PATTERN_LABEL[p]}</em>
            </button>
          ))}
        </div>
      </Field>
      </details>

      <div className="row">
        {ex && <button className={cx('btn', confirmDel && 'danger')} onClick={del} aria-label="Delete card"><Trash2 size={18} />{confirmDel ? `Delete + ${txnCount} entries?` : ''}</button>}
        {ex && <button className="btn" onClick={() => { updateAccount(ex.id, { archived: !ex.archived }); toast(ex.archived ? 'Card restored' : 'Card archived'); close(); }} aria-label={ex.archived ? 'Restore' : 'Archive'}>{ex.archived ? <RotateCw size={18} /> : <Archive size={18} />}</button>}
        <button className="btn primary grow" disabled={!valid} onClick={save}>{ex ? (okOpening ? 'Yes, change it' : 'Save changes') : 'Add to Fynero'}</button>
      </div>
      {!valid && <p className="tiny muted center">Needs a bank name and exactly 4 digits.</p>}
      {void vars}
    </Sheet>
  );
}

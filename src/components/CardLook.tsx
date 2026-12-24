/**
 * Full-screen "Card look" picker (Arc 2): pick one of the 24 looks for a card, or for the default look of cards that have none.
 * The header and buttons take the colour of the look you are trying, so you see how the app will feel before you save.
 */
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, Palette } from 'lucide-react';
import { useStore } from '../data/store';
import { arcVars } from '../lib/arcTheme';
import { FAMILIES, FAMILY_LABEL, LOOKS, LOOK_BY_ID, lookOf, type LookFamily } from '../lib/cardLooks';
import { haptic } from '../lib/device';
import { CardArt } from './CardArt';
import { CreditCardFace } from './CreditCard';
import { Switch, cx, vars } from './ui';

export type LookTarget = { kind: 'account'; id: string } | { kind: 'default' };

export function CardLookScreen({ target, onClose }: { target: LookTarget; onClose: () => void }) {
  const accounts = useStore((s) => s.accounts);
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const acc = useMemo(
    () => (target.kind === 'account' ? accounts.find((a) => a.id === target.id) : accounts.find((a) => a.kind === 'credit' && !a.archived)) ?? accounts[0],
    [accounts, target]
  );
  const own = target.kind === 'account' ? settings.cardLooks[target.id] ?? null : settings.defaultLook;
  const [sel, setSel] = useState<string | null>(own ?? (acc ? lookOf(acc, settings)?.id ?? null : null));
  const [fam, setFam] = useState<LookFamily>(() => (sel ? LOOK_BY_ID[sel]?.family : null) ?? 'abstract');
  if (!acc) return null;

  const look = sel ? LOOK_BY_ID[sel] : null;
  const hex = look?.hex ?? acc.theme;
  const title = target.kind === 'default' ? 'Default card look' : acc.name;
  const noOwn = accounts.filter((a) => a.kind === 'credit' && !a.archived && !settings.cardLooks?.[a.id]).length;
  const sub = target.kind === 'default' ? `Used by ${noOwn} card${noOwn === 1 ? '' : 's'} with no look of their own` : `${acc.bank}, ${acc.last4}. Only this card changes`;

  const save = (id: string | null) => {
    haptic(12);
    if (target.kind === 'default') update({ defaultLook: id });
    else {
      const next = { ...settings.cardLooks };
      if (id) next[target.id] = id; else delete next[target.id];
      update({ cardLooks: next });
    }
    onClose();
  };

  return createPortal(
    <div className="look-screen" style={vars({ ...arcVars(hex) })} role="dialog" aria-modal="true" aria-label="Card look">
      <div className="look-in">
        <div className="band look-band">
          <div className="band-top">
            <button className="band-back" aria-label="Back" onClick={onClose}><ChevronLeft size={20} /></button>
            <div className="band-title"><h1>Card look</h1></div>
            <div className="band-right"><button className="band-pill" onClick={() => { haptic(6); setSel(null); }}>Reset</button></div>
          </div>
          <div className="look-who"><b>{title}</b><span>{sub}</span></div>
        </div>

        <div className="look-preview">
          <div className="look-card"><CreditCardFace acc={acc} interactive={false} lookOverride={sel} /></div>
          <div className="look-name">
            <b>{look ? look.name : 'Classic colour'}</b>
            {look && <span className="look-fam">{FAMILY_LABEL[look.family].name}</span>}
          </div>
        </div>

        <div className="look-fams" role="tablist">
          {FAMILIES.map((f) => <button key={f} role="tab" aria-selected={fam === f} className={cx('look-fam-tab', fam === f && 'on')} onClick={() => { haptic(6); setFam(f); }}>{FAMILY_LABEL[f].name}</button>)}
        </div>

        <div className="look-grid">
          {LOOKS.filter((l) => l.family === fam).map((l) => (
            <button key={l.id} className={cx('look-tile', sel === l.id && 'on')} aria-pressed={sel === l.id} onClick={() => { haptic(8); setSel(l.id); }}>
              <span className={cx('look-thumb', l.ink === 'dark' && 'ink-dark')}>
                <CardArt look={l.id} />
                <i className="look-chip" />
                {sel === l.id && <span className="look-check"><Check size={13} strokeWidth={3} /></span>}
              </span>
              <span className="look-t">{l.name}</span>
            </button>
          ))}
        </div>

        <div className="look-follow">
          <span className="look-follow-i"><Palette size={19} /></span>
          <div className="look-follow-t"><b>Colour follows card look</b><span>{settings.arcColor ? 'The app takes the colour of this card while it is open' : 'The app keeps its own colour'}</span></div>
          <Switch on={settings.arcColor} onChange={(v) => update({ arcColor: v })} label="Colour follows card look" />
        </div>

        <button className="look-save" onClick={() => save(sel)}><Check size={18} strokeWidth={2.6} /> Use this look</button>
        <p className="look-note">{LOOKS.length} looks in {FAMILIES.length} families. You can change it any time.</p>
      </div>
    </div>,
    document.body
  );
}

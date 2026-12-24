/**
 * Phone header of the Home page (Arc 2): Credit | Savings switch, eye, bell and your picture on one row; below it the name of
 * the open card with a pager ("05/06"; tap the number to pick any card). The card slides up over the lower edge of this band.
 * When you scroll past the card a slim strip with the card name and what is available takes its place at the top.
 */
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { ArrowUp, Bell, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { useHomeKind } from '../data/homeKind';
import { buildAlerts } from '../lib/alerts';
import { haptic } from '../lib/device';
import { CardPickerSheet, type Props as PickerProps } from './CardSwitch';
import { MiniCard } from './CreditCard';
import { ProfileAvatar } from './ProfileAvatar';
import { Money, Seg, cx } from './ui';

export function HomeBand({ picker, available }: { picker: PickerProps | null; available?: number }) {
  const { accounts, txns, tags, settlements, statements, today } = useStore();
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const go = useUI((s) => s.go);
  const open = useUI((s) => s.open);
  const hk = useHomeKind();
  const [pick, setPick] = useState(false);
  const [mini, setMini] = useState(false);
  const alerts = useMemo(() => buildAlerts(accounts, txns, tags, settlements, settings, today, statements), [accounts, txns, tags, settlements, settings, today, statements]);
  const urgent = alerts.filter((a) => a.level === 'bad' || a.level === 'serious').length;

  useEffect(() => {
    const on = () => setMini(window.scrollY > 130);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  const acc = picker?.list[picker.index];
  const n = picker?.list.length ?? 0;
  const pos = picker ? `${String(picker.index + 1).padStart(2, '0')}/${String(n).padStart(2, '0')}` : '';
  const step = (d: number) => { if (picker) { haptic(8); picker.onPick(Math.max(0, Math.min(n - 1, picker.index + d))); } };

  return (
    <>
      <div className="hband only-m">
        <div className="hb-row">
          {hk.enabled && (hk.credit > 0 || hk.savings > 0) && (
            <Seg className="hb-seg" value={hk.kind} onChange={hk.set} options={[{ v: 'credit', label: 'Credit' }, { v: 'savings', label: 'Savings' }]} />
          )}
          <div className="hb-icons">
            <button className="hb-ic" aria-label="Open calendar" onClick={() => open({ type: 'calendar' })}>
              <CalendarDays size={18} />
            </button>
            <button className="hb-ic bell" aria-label={`Alerts (${alerts.length})`} onClick={() => open({ type: 'alerts' })}>
              <Bell size={18} />{alerts.length > 0 && <i className={cx(urgent > 0 && 'hot')} />}
            </button>
            <button className="hb-me" aria-label="Open settings" onClick={() => go('settings')}><ProfileAvatar size="sm" /></button>
          </div>
        </div>
        {acc && (
          <div className="hb-card">
            <div className="hb-name"><b className="ell">{acc.name}</b><span className="ell">{acc.bank}{acc.kind === 'savings' ? ', ' : ', '}{acc.last4}</span></div>
            {n > 1 && (
              <div className="hb-pager">
                <button aria-label="Previous card" disabled={picker!.index === 0} onClick={() => step(-1)}><ChevronLeft size={16} /></button>
                <button className="hb-pos" aria-label="Choose card" onClick={() => setPick(true)}>{pos}</button>
                <button aria-label="Next card" disabled={picker!.index === n - 1} onClick={() => step(1)}><ChevronRight size={16} /></button>
              </div>
            )}
          </div>
        )}
      </div>

      {acc && (
        <div className={cx('hmini only-m', mini && 'on')} aria-hidden={!mini}>
          <MiniCard acc={acc} />
          <div className="hm-t"><b className="ell">{acc.name}, {acc.last4}</b><span>{acc.kind === 'savings' ? 'Balance' : 'Available'} {available != null && <Money v={available} />}</span></div>
          <button className="hb-ic" aria-label="Back to top" tabIndex={mini ? 0 : -1} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><ArrowUp size={18} /></button>
        </div>
      )}

      <AnimatePresence>
        {pick && picker && <CardPickerSheet key="picker" {...picker} onPick={(i) => { setPick(false); picker.onPick(i); }} onClose={() => setPick(false)} />}
      </AnimatePresence>
    </>
  );
}

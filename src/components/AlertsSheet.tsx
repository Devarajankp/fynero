import { useMemo } from 'react';
import { BellOff } from 'lucide-react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { buildAlerts } from '../lib/alerts';
import { Sheet, vars } from './ui';

const COLOR = { bad: 'var(--bad)', serious: 'var(--serious)', warn: 'var(--warn)', info: 'var(--info)', good: 'var(--good)' };

export function AlertsSheet() {
  const close = useUI((s) => s.close);
  const go = useUI((s) => s.go);
  const { accounts, txns, tags, settlements, statements, settings, today, setSelected } = useStore();
  const alerts = useMemo(() => buildAlerts(accounts, txns, tags, settlements, settings, today, statements), [accounts, txns, tags, settlements, settings, today, statements]);
  return (
    <Sheet title="Alerts" onClose={close}>
      {alerts.length === 0 ? (
        <div className="empty"><div className="big"><BellOff size={20} /></div><b>All clear</b><p className="small">No bills due soon, nothing overdue, usage is healthy.</p></div>
      ) : (
        <div className="panel flush list">
          {alerts.map((a) => (
            <button key={a.id} className="item" onClick={() => { if (a.accountId) setSelected(a.accountId); go(a.tab ?? 'home'); close(); }}>
              <span className="dot" style={vars({ '--c': COLOR[a.level] })} />
              <div className="item-main"><div className="item-t">{a.title}</div><div className="item-s">{a.body}</div></div>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

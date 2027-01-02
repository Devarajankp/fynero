import { useUI } from '../data/ui';
import { Sheet } from './ui';

const GROUPS: { title: string; keys: [string[], string][] }[] = [
  { title: 'Add money', keys: [[['N'], 'Add transaction'], [['−'], 'Spend (card) or debit (savings)'], [['+'], 'Payment (card) or credit (savings)']] },
  { title: 'Move around', keys: [[['1', '…', '6'], 'Home, Cards, Bills, People, Analytics, Settings'], [['↑', '↓'], 'Previous or next page'], [['←', '→'], 'Previous or next card on Home'], [['S'], 'Switch cards and savings'], [['Ctrl', 'Tab'], 'Same, in the installed app only']] },
  { title: 'Other', keys: [[['B'], 'Backup'], [['?'], 'This list'], [['Esc'], 'Close or go back']] }
];

export function ShortcutsSheet() {
  const close = useUI((s) => s.close);
  return (
    <Sheet title="Keyboard shortcuts" onClose={close}>
      {GROUPS.map((g) => (
        <section key={g.title} className="keys-group">
          <h3>{g.title}</h3>
          {g.keys.map(([k, what]) => (
            <div key={what} className="keys-row"><span>{what}</span><span className="keys-k">{k.map((x) => <kbd key={x}>{x}</kbd>)}</span></div>
          ))}
        </section>
      ))}
    </Sheet>
  );
}

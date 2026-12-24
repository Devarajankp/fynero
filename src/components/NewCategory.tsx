import { useState } from 'react';
import { ICON_CHOICES, guessIconKey } from '../lib/categories';
import { cx } from './ui';

/**
 * "New category" mini form: type a name and the icon is matched for you (coffee → cup, gym → dumbbell...).
 * Tap any icon to use a different one; after that the icon stays put while you keep typing.
 */
export function NewCategory({ taken, onSave, onCancel }: { taken: string[]; onSave: (name: string, icon: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('tag');
  const [mine, setMine] = useState(false); // true once the icon was picked by hand
  const clean = name.trim().replace(/\s+/g, ' ');
  const dup = taken.some((t) => t.toLowerCase() === clean.toLowerCase());
  const Cur = (ICON_CHOICES.find((i) => i.key === icon) ?? ICON_CHOICES[ICON_CHOICES.length - 1]).icon;
  return (
    <div className="qa-newcat">
      <div className="qa-nc-top">
        <span className="qa-nc-prev"><Cur /></span>
        <input className="input" autoFocus value={name} maxLength={24} placeholder="Category name, e.g. Gym"
          onChange={(e) => { setName(e.target.value); if (!mine) setIcon(guessIconKey(e.target.value)); }} />
      </div>
      <div className="qa-nc-hint">{mine ? 'Using the icon you picked.' : clean ? 'Icon matched from the name. Tap another to change it.' : 'Type a name and the icon is picked for you.'}</div>
      <div className="qa-nc-icons">
        {ICON_CHOICES.map((i) => {
          const I = i.icon;
          return <button key={i.key} type="button" aria-label={i.key} className={cx('qa-nc-i', icon === i.key && 'on')} onClick={() => { setIcon(i.key); setMine(true); }}><I /></button>;
        })}
      </div>
      {dup && <div className="qa-nc-hint" style={{ color: 'var(--bad)' }}>You already have a category with this name.</div>}
      <div className="qa-nc-act">
        <button type="button" className="btn sm" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn primary sm" disabled={!clean || dup} onClick={() => onSave(clean, icon)}>Add category</button>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { useStore } from '../data/store';
import { useUI } from '../data/ui';
import { AnalyticsCalendar } from './AnalyticsCalendar';
import { Sheet } from './ui';

/** The bills calendar as a pop-up over whatever page you are on (Home top bar), so you never have to leave for Analytics. Esc, the X or a tap outside closes it. */
export function CalendarSheet() {
  const close = useUI((s) => s.close);
  const today = useStore((s) => s.today);
  const [month, setMonth] = useState(today.slice(0, 7));
  return (
    <Sheet title="Calendar" onClose={close}>
      <AnalyticsCalendar month={month} setMonth={setMonth} onPicked={close} />
    </Sheet>
  );
}

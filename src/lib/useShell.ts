import { useSyncExternalStore } from 'react';

/** Same test the stylesheet uses for the desktop "app" layout: a roomy window, not a phone. */
export const SHELL_QUERY = '(min-width: 980px) and (min-height: 600px)';

const subscribe = (cb: () => void) => {
  if (typeof matchMedia === 'undefined') return () => {};
  const mq = matchMedia(SHELL_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const snapshot = () => (typeof matchMedia === 'undefined' ? false : matchMedia(SHELL_QUERY).matches);

export function useDesktopShell(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

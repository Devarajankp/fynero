/** The offline edition (built with VITE_OFFLINE=1) needs no account or server: everything stays on this device. */
export const OFFLINE = import.meta.env.VITE_OFFLINE === '1';

/** A file shipped with the app. Works at the root of a site and in a sub-folder (GitHub Pages). */
export const asset = (path: string) => import.meta.env.BASE_URL + path.replace(/^\//, '');

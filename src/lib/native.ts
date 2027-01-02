/** The Android app (built with VITE_NATIVE=1 and wrapped with Capacitor). Inside it, browser downloads do not work. */
export const NATIVE = import.meta.env.VITE_NATIVE === '1';

const toBase64 = (b: Blob) => new Promise<string>((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] ?? '');
  r.onerror = () => fail(r.error);
  r.readAsDataURL(b);
});

/** Keeps a copy in Documents/Fynero (where the phone allows it) and opens Android's share sheet for the file. */
export async function nativeSave(filename: string, blob: Blob, title = filename): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const data = await toBase64(blob);
  let kept = false;
  try { await Filesystem.writeFile({ path: `Fynero/${filename}`, data, directory: Directory.Documents, recursive: true }); kept = true; } catch { /* not allowed on older phones */ }
  const { uri } = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
  try {
    await Share.share({ title, files: [uri] });
    return 'shared';
  } catch {
    return kept ? 'downloaded' : 'cancelled';
  }
}

/** Android's back button goes back inside the app first. */
export async function wireBackButton() {
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', ({ canGoBack }) => { if (canGoBack) history.back(); else void App.exitApp(); });
}

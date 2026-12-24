import { useEffect, useRef } from 'react';
import { CONFIG } from '../lib/supabase';

type Api = { render(el: HTMLElement, o: Record<string, unknown>): string | number; reset(id?: string | number): void; remove?(id?: string | number): void };
declare global { interface Window { turnstile?: Api; hcaptcha?: Api } }

const SRC = {
  turnstile: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
  hcaptcha: 'https://js.hcaptcha.com/1/api.js?render=explicit'
} as const;

const loading: Partial<Record<string, Promise<void>>> = {};
function load(provider: 'turnstile' | 'hcaptcha'): Promise<void> {
  const ready = () => !!(provider === 'turnstile' ? window.turnstile : window.hcaptcha);
  if (ready()) return Promise.resolve();
  return (loading[provider] ??= new Promise<void>((res, rej) => {
    const s = document.createElement('script');
    s.src = SRC[provider]; s.async = true; s.defer = true;
    s.onload = () => { const t = setInterval(() => { if (ready()) { clearInterval(t); res(); } }, 40); setTimeout(() => clearInterval(t), 8000); };
    s.onerror = () => { delete loading[provider]; rej(new Error('captcha script blocked')); };
    document.head.appendChild(s);
  }));
}

/** The "I'm not a robot" box. Shows only when you set captchaSiteKey in config.js (and turned captcha on in Supabase). */
export function Captcha({ onToken, resetKey }: { onToken: (t: string | null) => void; resetKey: number }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useRef<string | number | null>(null);
  const cb = useRef(onToken);
  cb.current = onToken;
  const { captchaSiteKey: sitekey, captchaProvider: provider } = CONFIG;

  useEffect(() => {
    if (!sitekey) return;
    let dead = false;
    load(provider).then(() => {
      const api = provider === 'turnstile' ? window.turnstile : window.hcaptcha;
      if (dead || !api || !box.current || id.current != null) return;
      id.current = api.render(box.current, {
        sitekey, theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
        callback: (t: string) => cb.current(t),
        'expired-callback': () => cb.current(null), 'error-callback': () => cb.current(null)
      });
    }).catch(() => cb.current(null));
    return () => { dead = true; };
  }, [sitekey, provider]);

  useEffect(() => {
    if (!sitekey || id.current == null) return;
    const api = provider === 'turnstile' ? window.turnstile : window.hcaptcha;
    try { api?.reset(id.current); } catch { /* ignore */ }
    cb.current(null);
  }, [resetKey, sitekey, provider]);

  if (!sitekey) return null;
  return <div ref={box} style={{ display: 'flex', justifyContent: 'center', minHeight: 66 }} aria-label="Security check" />;
}

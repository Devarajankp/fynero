import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { OFFLINE } from './edition';

declare global {
  interface Window {
    NEOCARD_CONFIG?: { supabaseUrl?: string; supabaseAnonKey?: string; vapidPublicKey?: string; captchaSiteKey?: string; captchaProvider?: string; passkeys?: boolean };
  }
}

// the offline edition never talks to a server, whatever config.js or the build environment says
const rt = (!OFFLINE && typeof window !== 'undefined' && window.NEOCARD_CONFIG) || {};
export const CONFIG = {
  url: OFFLINE ? '' : (import.meta.env.VITE_SUPABASE_URL as string | undefined) || rt.supabaseUrl || '',
  key: OFFLINE ? '' : (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || rt.supabaseAnonKey || '',
  vapid: OFFLINE ? '' : (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) || rt.vapidPublicKey || '',
  /** public "site key" of the captcha you switched on in Supabase (empty = no captcha) */
  captchaSiteKey: (import.meta.env.VITE_CAPTCHA_SITE_KEY as string | undefined) || rt.captchaSiteKey || '',
  captchaProvider: (((import.meta.env.VITE_CAPTCHA_PROVIDER as string | undefined) || rt.captchaProvider || 'turnstile').toLowerCase() === 'hcaptcha' ? 'hcaptcha' : 'turnstile') as 'turnstile' | 'hcaptcha',
  /** no longer needed: the "Sign in with passkey" button now always shows when the browser supports passkeys (kept so an old config.js still loads) */
  passkeys: rt.passkeys === true
};

export const cloudConfigured = /^https?:\/\//.test(CONFIG.url) && CONFIG.key.length > 20;

export const sb: SupabaseClient | null = cloudConfigured
  ? createClient(CONFIG.url, CONFIG.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, experimental: { passkey: true } } })
  : null;

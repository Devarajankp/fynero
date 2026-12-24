/**
 * Password-protected backups.
 *
 * AES-256-GCM with a key made from your passphrase using PBKDF2-SHA-256 (600,000 rounds, random salt).
 * Everything happens in your browser (Web Crypto). The passphrase is never stored or sent anywhere,
 * so if you forget it the backup cannot be opened by anyone, including us. Write it down somewhere safe.
 */
export interface EncryptedEnvelope {
  app: 'neocard-enc';
  v: 1;
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string; // base64
  iv: string; // base64
  data: string; // base64 (cipher text + auth tag)
}

const ITER = 600_000;
const AAD = new TextEncoder().encode('neocard-enc-v1');

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function keyFrom(pass: string, salt: Uint8Array, iter: number) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptText(plain: string, pass: string, iter = ITER): Promise<EncryptedEnvelope> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(pass, salt, iter);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: AAD as BufferSource }, key, new TextEncoder().encode(plain));
  return { app: 'neocard-enc', v: 1, kdf: 'PBKDF2-SHA256', iter, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(ct)) };
}

export class WrongPassphrase extends Error {
  constructor() { super('Wrong passphrase, or the file was changed.'); }
}

export async function decryptText(env: EncryptedEnvelope, pass: string): Promise<string> {
  if (env.app !== 'neocard-enc' || env.v !== 1) throw new Error('This is not a Fynero encrypted backup.');
  if (!Number.isInteger(env.iter) || env.iter < 100_000 || env.iter > 5_000_000) throw new Error('This backup uses unsupported settings.');
  try {
    const key = await keyFrom(pass, unb64(env.salt), env.iter);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) as BufferSource, additionalData: AAD as BufferSource }, key, unb64(env.data) as BufferSource);
    return new TextDecoder().decode(pt);
  } catch { throw new WrongPassphrase(); }
}

export function looksEncrypted(text: string): boolean {
  try { const j = JSON.parse(text); return j?.app === 'neocard-enc'; } catch { return false; }
}

/** 0 (weak) .. 4 (strong): length, mix of characters and a few easy-guess patterns */
export function passphraseStrength(p: string): number {
  if (p.length < 8) return 0;
  let score = 0;
  if (p.length >= 12) score++;
  if (p.length >= 16) score++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) score++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) score++;
  if (/^(password|12345678|qwerty|neocard)/i.test(p) || /^(.)\1+$/.test(p)) return 0;
  return Math.min(4, Math.max(1, score));
}

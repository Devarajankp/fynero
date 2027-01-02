// Optional fingerprint / face unlock for the app lock. It uses the phone's own "platform authenticator" (WebAuthn)
// purely as a local check: if the phone confirms it is you, the lock opens. The PIN always keeps working.
import { NATIVE } from './native';

const KEY = 'neocard.bio';

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export async function biometricSupported(): Promise<boolean> {
  if (NATIVE) return false; // Android's app view has no passkey prompt
  try { return typeof PublicKeyCredential !== 'undefined' && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; }
}
export const hasBiometric = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } };
export const clearBiometric = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };

export async function enrollBiometric(name: string): Promise<boolean> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: rand(32), rp: { name: 'Fynero' },
        user: { id: rand(16), name: name || 'neocard', displayName: name || 'Fynero' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60_000, attestation: 'none'
      }
    })) as PublicKeyCredential | null;
    if (!cred) return false;
    localStorage.setItem(KEY, b64(new Uint8Array(cred.rawId)));
    return true;
  } catch { return false; }
}

export async function verifyBiometric(): Promise<boolean> {
  try {
    const id = localStorage.getItem(KEY);
    if (!id) return false;
    const r = await navigator.credentials.get({
      publicKey: { challenge: rand(32), allowCredentials: [{ type: 'public-key', id: unb64(id), transports: ['internal'] }], userVerification: 'required', timeout: 60_000 }
    });
    return !!r;
  } catch { return false; }
}

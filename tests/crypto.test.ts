import { describe, expect, it } from 'vitest';
import { decryptText, encryptText, looksEncrypted, passphraseStrength, WrongPassphrase } from '../src/lib/crypto';
import { parseBackup } from '../src/lib/io';

describe('encrypted backup', () => {
  const plain = JSON.stringify({ app: 'neocard', accounts: [{ last4: '1234' }], txns: [] });
  it('round-trips with the right passphrase', async () => {
    const env = await encryptText(plain, 'correct horse battery', 120_000);
    expect(env.data).not.toContain('1234');
    expect(looksEncrypted(JSON.stringify(env))).toBe(true);
    expect(await decryptText(env, 'correct horse battery')).toBe(plain);
  });
  it('rejects a wrong passphrase and tampered data', async () => {
    const env = await encryptText(plain, 'right-pass-123', 120_000);
    await expect(decryptText(env, 'wrong-pass-123')).rejects.toBeInstanceOf(WrongPassphrase);
    const bad = { ...env, data: env.data.slice(0, -4) + 'AAAA' };
    await expect(decryptText(bad, 'right-pass-123')).rejects.toBeInstanceOf(WrongPassphrase);
  });
  it('uses a fresh salt and iv each time', async () => {
    const a = await encryptText(plain, 'same-pass-12345', 120_000), b = await encryptText(plain, 'same-pass-12345', 120_000);
    expect(a.salt).not.toBe(b.salt); expect(a.iv).not.toBe(b.iv); expect(a.data).not.toBe(b.data);
  });
  it('plain import refuses an encrypted file with a helpful message', () => {
    expect(() => parseBackup(JSON.stringify({ app: 'neocard-enc' }))).toThrow(/password-protected/);
  });
  it('rates passphrases', () => {
    expect(passphraseStrength('short')).toBe(0);
    expect(passphraseStrength('password123456')).toBe(0);
    expect(passphraseStrength('Blue-River-Lamp-2026!')).toBeGreaterThanOrEqual(3);
  });
});

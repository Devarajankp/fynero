import { describe, expect, it } from 'vitest';
import { describeDevice, staleDevices, type PushDevice } from '../src/lib/devices';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
const dev = (id: string, ua: string, endpoint: string, createdAt: string): PushDevice => ({ id, ua, endpoint, createdAt });

describe('describeDevice', () => {
  it('names an iPhone home-screen app', () => {
    expect(describeDevice(IPHONE, 'https://web.push.apple.com/abc')).toEqual({ name: 'iPhone · Home Screen app', kind: 'phone', detail: 'iOS 18.7 · via Apple' });
  });
  it('names a Windows Chrome', () => {
    expect(describeDevice(WIN, 'https://fcm.googleapis.com/fcm/send/x')).toEqual({ name: 'Windows PC · Chrome', kind: 'computer', detail: 'via Google' });
  });
  it('Edge, Android, Mac', () => {
    expect(describeDevice(WIN + ' Edg/158.0.0.0', 'https://wns2.notify.windows.com/x').name).toBe('Windows PC · Edge');
    expect(describeDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36', '').name).toBe('Pixel 8 · Chrome');
    expect(describeDevice('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/150.0.0.0 Mobile Safari/537.36', '').name).toBe('Android phone · Chrome');
    expect(describeDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', '').name).toBe('Mac · Safari');
  });
  it('unknown text does not crash', () => {
    expect(describeDevice('', '').name).toBe('Computer · Browser');
  });
});

describe('staleDevices (six saved devices)', () => {
  const all = [
    dev('i1', IPHONE, 'https://web.push.apple.com/1', '2026-11-26T05:37:41Z'),
    dev('i2', IPHONE, 'https://web.push.apple.com/2', '2026-11-27T05:45:40Z'),
    dev('i3', IPHONE, 'https://web.push.apple.com/3', '2026-11-29T08:40:39Z'),
    dev('i4', IPHONE, 'https://web.push.apple.com/4', '2026-11-29T19:30:59Z'),
    dev('w1', WIN, 'https://fcm.googleapis.com/w1', '2026-11-30T10:37:16Z'),
    dev('w2', WIN, 'https://fcm.googleapis.com/w2', '2026-11-30T10:46:36Z')
  ];
  it('keeps the newest of each kind when this device is unknown', () => {
    expect(staleDevices(all, null).map((d) => d.id).sort()).toEqual(['i1', 'i2', 'i3', 'w1']);
  });
  it('the device you are on is never stale, and wins over a newer copy', () => {
    const s = staleDevices(all, 'https://fcm.googleapis.com/w1').map((d) => d.id).sort();
    expect(s).toEqual(['i1', 'i2', 'i3', 'w2']);
  });
  it('different kinds of device are not duplicates', () => {
    expect(staleDevices([all[3], all[5]], null)).toEqual([]);
  });
});

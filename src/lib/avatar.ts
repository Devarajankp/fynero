// Profile picture: a photo from the phone or computer, or one of a few icons on a colour.
import type { ProfilePic } from '../data/types';

export const AVATAR_COLORS = ['#c2461b', '#b7791f', '#2f8f5b', '#1b8a9c', '#3b5bdb', '#7048e8', '#c2255c', '#3d4450'];
export const AVATAR_ICON_IDS = ['wallet', 'card', 'bank', 'sparkles', 'rocket', 'crown', 'leaf', 'flame', 'moon', 'sun', 'heart', 'star'] as const;

export const isPhoto = (a: ProfilePic | null | undefined): a is Extract<ProfilePic, { kind: 'photo' }> => !!a && a.kind === 'photo' && typeof a.src === 'string' && a.src.startsWith('data:image/');
export const isIcon = (a: ProfilePic | null | undefined): a is Extract<ProfilePic, { kind: 'icon' }> => !!a && a.kind === 'icon' && AVATAR_ICON_IDS.includes(a.id as never);

/** Any picture file → a small square JPEG (about 8–15 KB) as a data URL. Works the same on iPhone, Android and desktop. */
export async function photoToAvatar(file: File, size = 192): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Please pick a picture file.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('This picture could not be opened. Try a JPG or PNG.'));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) throw new Error('This picture is empty.');
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    if (!g) throw new Error('This browser cannot resize pictures.');
    g.imageSmoothingQuality = 'high';
    // centre square crop
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.84);
  } finally { URL.revokeObjectURL(url); }
}

// ---------- people ----------
// A person's picture rides in the existing `emoji` column of the tag, so the database needs no change:
//   "img:data:image/jpeg;base64,…" = a small photo, "ico:<id>" = an icon on their colour, anything else = their initials.
export const PERSON_PHOTO_SIZE = 112;

export function personPic(emoji: string | undefined, color: string): ProfilePic | null {
  if (!emoji) return null;
  if (emoji.startsWith('img:data:image/')) return { kind: 'photo', src: emoji.slice(4) };
  if (emoji.startsWith('ico:')) {
    const id = emoji.slice(4);
    if ((AVATAR_ICON_IDS as readonly string[]).includes(id)) return { kind: 'icon', id, color };
  }
  return null;
}
export function encodePersonPic(pic: ProfilePic | null): string {
  if (isPhoto(pic)) return `img:${pic.src}`;
  if (isIcon(pic)) return `ico:${pic.id}`;
  return '🙂';
}

/** A phone number the way wa.me wants it: digits only, with the country code. A bare 10-digit number gets 91 (India). */
export function waNumber(phone: string, defaultCode = '91'): string {
  let n = (phone || '').replace(/\D/g, '').replace(/^00/, '');
  if (n.length === 11 && n.startsWith('0')) n = n.slice(1);
  if (n.length === 10) n = defaultCode + n;
  return n;
}

import type { Tag } from '../data/types';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * If a description mentions a known person ("Zomato - Priya", "SAM iPhone"), return that person.
 * Whole words only, case-insensitive, and the earliest mention wins when there are several.
 * Names shorter than 3 letters are ignored so "Al" or "Jo" don't match half the alphabet.
 */
export function matchPerson(description: string, people: Tag[]): Tag | undefined {
  const text = description.toLowerCase();
  let best: { tag: Tag; at: number } | undefined;
  for (const p of people) {
    const name = p.name.trim();
    if (name.length < 3) continue;
    // "Alex Morgan" also matches "ALEX  MORGAN"; spaces are flexible
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${esc(name.toLowerCase()).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'u');
    const m = re.exec(text);
    if (m && (!best || m.index < best.at)) best = { tag: p, at: m.index };
  }
  return best?.tag;
}

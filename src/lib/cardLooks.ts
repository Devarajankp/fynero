/**
 * The 24 card looks (Arc 2). The artwork is drawn in src/components/CardArt.tsx; this file only holds the facts about each look,
 * so PDFs, share images and the colour theme can use them without loading any React code.
 *
 * A card's look is stored in settings.cardLooks (account id → look id), so no database change is needed.
 * A card without a look uses the classic colour + pattern it was created with.
 */
import type { Account, Settings } from '../data/types';

export type LookFamily = 'abstract' | 'nature' | 'pattern' | 'futuristic';

export interface Look {
  id: string;
  name: string;
  family: LookFamily;
  /** the colour the app takes on when "Colour follows the card" is on (header band, buttons, highlights) */
  hex: string;
  /** light cards need dark writing */
  ink: 'light' | 'dark';
}

export const FAMILY_LABEL: Record<LookFamily, { name: string; sub: string }> = {
  abstract: { name: 'Abstract', sub: 'Soft gradients, marble and glass' },
  nature: { name: 'Nature', sub: 'Hills, leaves, dunes, night forest and waves' },
  pattern: { name: 'Pattern', sub: 'Fine line work and repeating shapes' },
  futuristic: { name: 'Futuristic', sub: 'Neon horizon, light and signal lines' }
};
export const FAMILIES: LookFamily[] = ['abstract', 'nature', 'pattern', 'futuristic'];

export const LOOKS: Look[] = [
  { id: 'aurora', name: 'Aurora flow', family: 'abstract', hex: '#5A3BD8', ink: 'light' },
  { id: 'marble', name: 'Liquid marble', family: 'abstract', hex: '#0E7490', ink: 'light' },
  { id: 'orbs', name: 'Glass orbs', family: 'abstract', hex: '#D62E6B', ink: 'light' },
  { id: 'bloom', name: 'Neon bloom', family: 'abstract', hex: '#7B2CE0', ink: 'light' },
  { id: 'silk', name: 'Cobalt silk', family: 'abstract', hex: '#2F4BF2', ink: 'light' },
  { id: 'peach', name: 'Peach blend', family: 'abstract', hex: '#E5793A', ink: 'dark' },

  { id: 'hills', name: 'Misty hills', family: 'nature', hex: '#7A58B0', ink: 'light' },
  { id: 'leaf', name: 'Leaf shadows', family: 'nature', hex: '#15803D', ink: 'light' },
  { id: 'dunes', name: 'Copper dunes', family: 'nature', hex: '#B4531A', ink: 'light' },
  { id: 'forest', name: 'Night forest', family: 'nature', hex: '#0F766E', ink: 'light' },
  { id: 'ocean', name: 'Ocean lines', family: 'nature', hex: '#1E6F9F', ink: 'light' },
  { id: 'petals', name: 'Petals', family: 'nature', hex: '#B8325F', ink: 'light' },

  { id: 'contour', name: 'Contour lines', family: 'pattern', hex: '#0F766E', ink: 'dark' },
  { id: 'mandala', name: 'Mandala', family: 'pattern', hex: '#6D4AD9', ink: 'dark' },
  { id: 'facets', name: 'Facets', family: 'pattern', hex: '#2F4BF2', ink: 'light' },
  { id: 'hexgrid', name: 'Hex grid', family: 'pattern', hex: '#475569', ink: 'light' },
  { id: 'guilloche', name: 'Guilloche', family: 'pattern', hex: '#1E3A8A', ink: 'light' },
  { id: 'halftone', name: 'Halftone', family: 'pattern', hex: '#2F4BF2', ink: 'dark' },

  { id: 'horizon', name: 'Neon horizon', family: 'futuristic', hex: '#8B2FC9', ink: 'light' },
  { id: 'tunnel', name: 'Light tunnel', family: 'futuristic', hex: '#3B4FE0', ink: 'light' },
  { id: 'signal', name: 'Signal waves', family: 'futuristic', hex: '#0E7490', ink: 'light' },
  { id: 'circuit', name: 'Circuit', family: 'futuristic', hex: '#15803D', ink: 'light' },
  { id: 'radar', name: 'Radar', family: 'futuristic', hex: '#0E7490', ink: 'light' },
  { id: 'constellation', name: 'Constellation', family: 'futuristic', hex: '#6D28D9', ink: 'light' }
];

export const LOOK_BY_ID: Record<string, Look> = Object.fromEntries(LOOKS.map((l) => [l.id, l]));

type LookSettings = Pick<Settings, 'cardLooks' | 'defaultLook'>;

/** The look a card wears: its own choice, else the default look, else null (classic colour + pattern). */
export function lookOf(acc: Pick<Account, 'id'>, st: Partial<LookSettings>): Look | null {
  const id = st.cardLooks?.[acc.id] ?? st.defaultLook ?? null;
  return (id && LOOK_BY_ID[id]) || null;
}

/** The colour the app (header band, PDFs, shared images) uses for this card. */
export function accentOf(acc: Pick<Account, 'id' | 'theme'>, st: Partial<LookSettings>): string {
  return lookOf(acc, st)?.hex ?? acc.theme;
}

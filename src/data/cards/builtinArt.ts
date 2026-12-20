export interface BuiltinArtEntry {
  /** ImageRef.imageId value (`builtin:images/...`). */
  imageId: string;
  label: string;
  /** Relative path under public/ for assetUrl(). */
  path: string;
}

export type BuiltinArtCategory = 'survivors' | 'items' | 'zombies';

/**
 * Default custom sample placeholders bundled for Card Studio art pickers.
 * Board tiles and game tokens are intentionally excluded.
 */
export const BUILTIN_SURVIVOR_ART: BuiltinArtEntry[] = [
  {
    imageId: 'builtin:images/cards/placeholders/survivor-placeholder.png',
    path: 'images/cards/placeholders/survivor-placeholder.png',
    label: 'Custom Survivor',
  },
];

export const BUILTIN_ZOMBIE_ART: BuiltinArtEntry[] = [
  {
    imageId: 'builtin:images/cards/placeholders/zombie-placeholder.png',
    path: 'images/cards/placeholders/zombie-placeholder.png',
    label: 'Custom Zombie',
  },
];

export const BUILTIN_ITEM_ART: BuiltinArtEntry[] = [
  {
    imageId: 'builtin:images/items/pistol.png',
    path: 'images/items/pistol.png',
    label: 'Pistol (Sample)',
  },
];

export const DEFAULT_SAMPLE_ART: BuiltinArtEntry[] = [
  ...BUILTIN_SURVIVOR_ART,
  ...BUILTIN_ZOMBIE_ART,
  ...BUILTIN_ITEM_ART,
];

export function getBuiltinArtList(category: BuiltinArtCategory): BuiltinArtEntry[] {
  if (category === 'survivors') return BUILTIN_SURVIVOR_ART;
  if (category === 'zombies') return BUILTIN_ZOMBIE_ART;
  return BUILTIN_ITEM_ART;
}

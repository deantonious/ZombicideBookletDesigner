export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;
}

export const TILE_NAMES: string[] = (() => {
  const names: string[] = [];
  for (let i = 1; i <= 21; i++) {
    names.push(`${i}R`);
    names.push(`${i}V`);
  }
  return names;
})();

export function tileImageUrl(tileName: string): string {
  return assetUrl(`images/tiles/${tileName}.png`);
}

// Mirrors the category folders in the original G-Zombicide-* asset packs
// (each pack's own `cfg` file names them "Tiles"/"Doors"/"Other
// Tokens"/"Objectives"/"Survivors"/"Zombies") - this is also the grouping
// the map editor's tabs use, so a token's category and its image folder
// are always the same lookup. `id` doubles as the i18n key suffix for the
// tab label (`tokens.category<Id>`, capitalized - see TilePicker) so
// adding a category means adding both here and to every locale file.
export interface TokenCategory {
  id: string;
  folder: string;
  names: string[];
}

export const TOKEN_CATEGORIES: TokenCategory[] = [
  {
    id: 'doors',
    folder: 'tokens',
    names: [
      'Door-Closed-Blue',
      'Door-Closed-Green',
      'Door-Closed-Red',
      'Door-Open-Blue',
      'Door-Open-Red',
      'Door-Open_Green',
    ],
  },
  {
    id: 'other',
    folder: 'tokens',
    names: [
      'Car-Humvee',
      'Car-PimpMobile',
      'Car-PoliceCar',
      'Exit',
      'Noise Token',
      'Objective-Blue',
      'Objective-Green',
      'Objective-Red',
      'Pimweapon Crate',
      'Spawn-Blue',
      'Spawn-Green',
      'Spawn-Red',
      'Spawn-StartingSpawn',
      'Survivor Starting Zone',
      'Token-LightBeam',
    ],
  },
  {
    id: 'objectives',
    folder: 'objectives',
    names: Array.from({ length: 21 }, (_, i) => `ObjectiveCard${i + 1}`),
  },
  {
    id: 'survivors',
    folder: 'survivors',
    names: ['Survivor-Penny', 'Survivor-Taylor', 'Survivor-TheSuit'],
  },
  {
    id: 'zombies',
    folder: 'zombies',
    names: ['Zombie-Abomination', 'Zombie-Fatty', 'Zombie-Runner', 'Zombie-Shooter', 'Zombie-Walker'],
  },
];

export const TOKEN_NAMES: string[] = TOKEN_CATEGORIES.flatMap((c) => c.names);

const TOKEN_FOLDER: Record<string, string> = Object.fromEntries(
  TOKEN_CATEGORIES.flatMap((c) => c.names.map((name) => [name, c.folder])),
);

export function tokenImageUrl(tokenName: string): string {
  const folder = TOKEN_FOLDER[tokenName] ?? 'tokens';
  return assetUrl(`images/${folder}/${encodeURIComponent(tokenName)}.png`);
}

// Objective cards are numbered 1-21 (see the 'objectives' category above) -
// rather than 21 near-identical locale keys, callers displaying a token's
// name interpolate this number into a single `tokens.objectiveCard` string.
// Returns null for every other token, which has its own `tokens.names.*` key.
export function objectiveCardIndex(tokenName: string): number | null {
  const match = /^ObjectiveCard(\d+)$/.exec(tokenName);
  return match ? Number(match[1]) : null;
}

// Every category's art is natively a different size class (tall car
// cards, playing-card-sized objective cards, standee-shaped survivors and
// zombies, small square chits for everything else) - the scale below
// brings each category's largest member in line with a normal chit's
// rendered size at the default 0.7 scale, without touching the source
// art. See useFabricCanvas's car-token comment for the same reasoning
// applied first.
export function defaultTokenScale(tokenName: string): number {
  if (tokenName.startsWith('Car-')) return 0.35;
  if (tokenName.startsWith('ObjectiveCard')) return 0.4;
  if (tokenName.startsWith('Zombie-')) return 0.55;
  return 0.7;
}

// Glyphs available in the WC_Rhesus_B_Bta blood-stain font, ported from the
// original <select id="stain-type"> options.
export const BLOOD_STAIN_GLYPHS: string[] = [
  'X', 'D', 'F', 'J', 'L', 'R',
  'd', 'g', 'h', 'i', 'l', 't', 'w', 'y',
  '3', '9', '-', '*', '=', '<', 'ì', 'ò',
];

// Illustrations in public/images/items, offered as placeable page artwork
// (see ArtworkPicker / ArtworkOverlay) alongside user-uploaded custom images.
export const ITEM_NAMES: string[] = [
  'axe', 'chainsaw', 'crowbar', 'food', 'knife', 'pistol', 'rifle', 'shotgun', 'toolkit',
];

export function itemImageUrl(itemName: string): string {
  return assetUrl(`images/items/${itemName}.png`);
}

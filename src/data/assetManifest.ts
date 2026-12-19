import { useAppSettingsStore, type TileColourMode } from '../store/appSettingsStore';
import { VIVID_ORIGINAL_TILES } from './tileVariants.generated';
import { GENERATED_TOKENS, type TokenCategoryId } from './gameManifest.generated';

export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;
}

export const TILE_NAMES: string[] = (() => {
  const names: string[] = [];
  for (let i = 1; i <= 35; i++) {
    names.push(`${i}R`);
    names.push(`${i}V`);
  }
  // The Comic Book Extras Vol.2 promo pack's 4 tiles are numbered 1S-4S
  // (its own short sequence, not a continuation of the main 1-35 run) -
  // see tileExpansion below.
  for (let i = 1; i <= 4; i++) {
    names.push(`${i}SR`);
    names.push(`${i}SV`);
  }
  // Squid Game expansion (tiles 36-39, id 'sg'). Only the faces we have
  // usable art for are listed - 36R, 38R and 39V exist physically but only as
  // token-covered ~160px pictures in the rulebook, so they are not shipped
  // (see docs/architecture/multi-game-tile-catalog.md, "Squid Game").
  names.push('36V', '37R', '37V', '38V', '39R');
  return names;
})();

// Tile art comes in two looks (app setting "Tile colours"). Most originals in
// images/tiles are FADED; the VIVID_ORIGINAL_TILES set is full colour. The
// other look of every tile is a generated variant (tiles-vivid/ for faded
// originals, tiles-faded/ for full-colour ones) - see
// scripts/tiles/make-tile-variants.py. `mode` defaults to the current setting;
// React consumers must also subscribe to it (useTileColourMode) to re-render.
export function tileImageUrl(
  tileName: string,
  mode: TileColourMode = useAppSettingsStore.getState().tileColourMode,
): string {
  const vividOriginal = VIVID_ORIGINAL_TILES.has(tileName);
  if (mode === 'faded') {
    return assetUrl(vividOriginal ? `images/tiles-faded/${tileName}.webp` : `images/tiles/${tileName}.png`);
  }
  return assetUrl(vividOriginal ? `images/tiles/${tileName}.png` : `images/tiles-vivid/${tileName}.webp`);
}

/** Subscribe a component to the tile colour setting (so its tileImageUrl() calls re-evaluate). */
export function useTileColourMode(): TileColourMode {
  return useAppSettingsStore((s) => s.tileColourMode);
}

// Which source box a tile came from, derived from its name. Numbered tiles
// 1-9 are the base 2nd-edition game (G-Zombicide-A5-2E), 10-15 are
// Washington Z.C. (G-Zombicide-A6-ZC, the "Rue Morgue" tiles - see
// tileMetadata.ts), 16-21 are Fort Hendrix (G-Zombicide-A7-FH) - all three
// verified against the original zips' own `01.tiles/` folder contents.
// 22-28 and 29-35 continue the numbering for two later city expansions,
// Rio Z Janeiro and Pariz; the `S`-suffixed tiles (1S-4S) are the separate
// Comic Book Extras Vol.2 promo pack. These later three weren't shipped as
// zips - the user extracted and organized them directly into per-expansion
// folders (`Rio Z Janeiro/`, `Pariz/`, `Comic Book Extras Vol.2/`), which
// is the source of truth for what belongs to which here.
export type Expansion = 'base' | 'zc' | 'fh' | 'rio' | 'pariz' | 'cbe2' | 'sg';

export function tileExpansion(tileName: string): Expansion {
  const match = /^(\d+)(S?)[RV]$/.exec(tileName);
  if (!match) return 'base';
  if (match[2] === 'S') return 'cbe2';
  const n = Number(match[1]);
  if (n <= 9) return 'base';
  if (n <= 15) return 'zc';
  if (n <= 21) return 'fh';
  if (n <= 28) return 'rio';
  if (n <= 35) return 'pariz';
  return 'sg';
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
      // Comic Book Extras Vol.2 structural tokens (from the Rio Z Janeiro
      // folder - see TOKEN_EXPANSIONS) - grouped with doors since they're
      // the same "blockable passage" role, just not Door-prefixed.
      'ImprovisedGate-Front',
      'ImprovisedGate-Back',
      'WallBroken-Front',
      'WallBroken-Back',
      // Squid Game expansion: the white door (closed side only; the box
      // ships Door White x3 / Red x3 - the red one is the base Door-Closed-Red).
      'Door-Closed-White',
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
      'Exploration',
      'Guillotine',
      'Trapdoor',
      'Tree',
      'Surprise Spawns',
      // Squid Game expansion tokens.
      'Spawn-White',
      'Objective-White',
      'SquidGame-SpecialZone',
      'SquidGame-YoungHee',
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
    names: ['Survivor-Penny', 'Survivor-Taylor', 'Survivor-TheSuit', 'Survivor-LorantBearn'],
  },
  {
    id: 'zombies',
    folder: 'zombies',
    names: ['Zombie-Abomination', 'Zombie-Fatty', 'Zombie-Runner', 'Zombie-Shooter', 'Zombie-Walker'],
  },
];

export const TOKEN_NAMES: string[] = TOKEN_CATEGORIES.flatMap((c) => c.names);

// Which of the three source boxes each token came from, verified by
// listing the original zips' own category folders (`02.doors/`,
// `04.other tokens/`, `04.1.objectives/`, `05.1.survivors/`,
// `05.zombies/`) and, for two ambiguous cases, MD5-hashing the zip entry
// against the file actually in public/images/ to confirm which pack's
// copy is in use:
// - Door-Closed-Red/Door-Open-Red hash-match the base game's (A5-2E)
//   copies, not Fort Hendrix's own differing variant, even though Fort
//   Hendrix also ships files with those names - so all doors are 'base'.
// - Token-LightBeam and every ObjectiveCard<N> are byte-identical between
//   the Washington Z.C. and Fort Hendrix zips - genuinely shared content,
//   so those map to both 'zc' and 'fh' rather than being arbitrarily
//   assigned to one.
//
// The 'rio'/'pariz'/'cbe2' entries below follow the same per-folder
// provenance as tileExpansion (see its comment) - each token maps to
// whichever of the Rio Z Janeiro/Pariz/Comic Book Extras Vol.2 folders the
// user placed it in. Token-LightBeam's Pariz copy hash-matched the
// existing zc/fh file (MD5-verified), so it's a third tag on the same
// shared entry rather than a separate file.
export const TOKEN_EXPANSIONS: Record<string, Expansion[]> = {
  'Door-Closed-Blue': ['base'],
  'Door-Closed-Green': ['base'],
  'Door-Closed-Red': ['base'],
  'Door-Open-Blue': ['base'],
  'Door-Open-Red': ['base'],
  'Door-Open_Green': ['base'],
  'Car-Humvee': ['zc'],
  'Car-PimpMobile': ['base'],
  'Car-PoliceCar': ['base'],
  'Exit': ['base'],
  'Noise Token': ['base'],
  'Objective-Blue': ['base'],
  'Objective-Green': ['base'],
  'Objective-Red': ['base'],
  'Pimweapon Crate': ['base'],
  'Spawn-Blue': ['base'],
  'Spawn-Green': ['base'],
  'Spawn-Red': ['base'],
  'Spawn-StartingSpawn': ['base'],
  'Survivor Starting Zone': ['base'],
  'Token-LightBeam': ['zc', 'fh', 'pariz'],
  ...Object.fromEntries(
    Array.from({ length: 21 }, (_, i) => [`ObjectiveCard${i + 1}`, ['zc', 'fh'] as Expansion[]]),
  ),
  'Survivor-Penny': ['fh'],
  'Survivor-Taylor': ['zc'],
  'Survivor-TheSuit': ['zc'],
  'Survivor-LorantBearn': ['pariz'],
  'Zombie-Abomination': ['base'],
  'Zombie-Fatty': ['base'],
  'Zombie-Runner': ['base'],
  'Zombie-Shooter': ['fh'],
  'Zombie-Walker': ['base'],
  'Exploration': ['pariz'],
  'Guillotine': ['pariz'],
  'Trapdoor': ['pariz'],
  'Tree': ['pariz'],
  'ImprovisedGate-Front': ['rio'],
  'ImprovisedGate-Back': ['rio'],
  'WallBroken-Front': ['rio'],
  'WallBroken-Back': ['rio'],
  'Surprise Spawns': ['rio'],
  'Door-Closed-White': ['sg'],
  'Spawn-White': ['sg'],
  'Objective-White': ['sg'],
  'SquidGame-SpecialZone': ['sg'],
  'SquidGame-YoungHee': ['sg'],
};

const TOKEN_FOLDER: Record<string, string> = Object.fromEntries(
  TOKEN_CATEGORIES.flatMap((c) => c.names.map((name) => [name, c.folder])),
);

// Same category->folder mapping the hand-typed TOKEN_CATEGORIES above use,
// applied to the generated (non-2nd-edition) games' tokens - see
// scripts/import-tiles.mjs's CATEGORY_FOLDER, which this mirrors.
const GENERATED_CATEGORY_FOLDER: Record<TokenCategoryId, string> = {
  doors: 'tokens',
  other: 'tokens',
  objectives: 'objectives',
  survivors: 'survivors',
  zombies: 'zombies',
};
const GENERATED_TOKEN_FOLDER: Record<string, string> = Object.fromEntries(
  GENERATED_TOKENS.map((t) => [t.id, GENERATED_CATEGORY_FOLDER[t.category]]),
);

export function tokenImageUrl(tokenName: string): string {
  const folder = TOKEN_FOLDER[tokenName] ?? GENERATED_TOKEN_FOLDER[tokenName] ?? 'tokens';
  return assetUrl(`images/${folder}/${encodeURIComponent(tokenName)}.png`);
}

// Objective cards are numbered 1-21 (see the 'objectives' category above) -
// rather than 21 near-identical locale keys, callers displaying a token's
// name interpolate this number into a single `tokens.objectiveCard` string.
// Returns null for every other token, which has its own `tokens.names.*` key.
// Image URL of the numbered Objective Card token (portrait yellow card with the
// number printed on it), or null past the shipped range (1-21) - callers then
// fall back to a CSS badge.
export const OBJECTIVE_CARD_TOKEN_MAX = 21;
export function objectiveCardTokenUrl(n: number): string | null {
  if (!Number.isInteger(n) || n < 1 || n > OBJECTIVE_CARD_TOKEN_MAX) return null;
  return tokenImageUrl(`ObjectiveCard${n}`);
}

export function objectiveCardIndex(tokenName: string): number | null {
  const match = /^ObjectiveCard(\d+)$/.exec(tokenName);
  return match ? Number(match[1]) : null;
}

// A few individual tokens from the Rio Z Janeiro/Pariz folders were
// scanned/exported at a much higher native resolution than every sibling
// in their default-scale bucket (e.g. Survivor-LorantBearn is ~3x the
// pixel size of the other Survivor-* art despite depicting the same
// physical standee size) - rather than downscale the source art, each
// gets its own scale here so its *rendered* size still lands in the same
// ~35px-longest-edge range the 0.7 default targets for everything else.
const TOKEN_SCALE_OVERRIDES: Record<string, number> = {
  'Survivor-LorantBearn': 0.25,
  Guillotine: 0.24,
  Tree: 0.18,
  Exploration: 0.45,
  Trapdoor: 0.47,
  'Surprise Spawns': 0.45,
  'ImprovisedGate-Front': 0.22,
  'ImprovisedGate-Back': 0.22,
  'WallBroken-Front': 0.43,
  'WallBroken-Back': 0.43,
  // Squid Game tokens are stored at 2x the size of the base-game chit they
  // pair with (Spawn-Red 50x27, Door-Closed-Red 31x34, Objective-Red 50x36).
  'Spawn-White': 0.35,
  'Objective-White': 0.35,
  'Door-Closed-White': 0.35,
  // 144px round chits (pink target / Young-hee doll): ~29px on the map.
  'SquidGame-SpecialZone': 0.2,
  'SquidGame-YoungHee': 0.2,
};

// Every category's art is natively a different size class (tall car
// cards, playing-card-sized objective cards, standee-shaped survivors and
// zombies, small square chits for everything else) - the scale below
// brings each category's largest member in line with a normal chit's
// rendered size at the default 0.7 scale, without touching the source
// art. See useFabricCanvas's car-token comment for the same reasoning
// applied first.
// Auto-computed per generated token by the import script (normalizing each
// token's longest edge to a fixed per-category target size) rather than
// hand-tuned like TOKEN_SCALE_OVERRIDES above - good enough for a first
// pass at this scale (hundreds of tokens), correctable the same way if a
// specific one looks wrong once eyeballed in the picker.
const GENERATED_TOKEN_SCALE: Record<string, number> = Object.fromEntries(GENERATED_TOKENS.map((t) => [t.id, t.scale]));

export function defaultTokenScale(tokenName: string): number {
  if (tokenName in TOKEN_SCALE_OVERRIDES) return TOKEN_SCALE_OVERRIDES[tokenName];
  if (tokenName in GENERATED_TOKEN_SCALE) return GENERATED_TOKEN_SCALE[tokenName];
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
  // Armory pack - see docs/architecture/artwork-items.md. 'chainsaw'/'crowbar'
  // already existed above with different art, so this pack's own versions of
  // those two are suffixed '_2' to avoid overwriting the originals.
  'advanced_night_vision_goggles', 'ak_47', 'ak_47_2', 'assault_rifle',
  'assault_rifle_with_scope', 'automatic_shotgun', 'bag_of_rice', 'bloody_clothes',
  'breaching_shotgun', 'bread_rations', 'c4_explosive', 'canned_food', 'chainsaw_2',
  'claw_hammer', 'combat_knife', 'compact_pistol', 'concrete_saw', 'crossbow', 'crowbar_2',
  'cutlass', 'desert_eagle', 'energy_drink', 'engraved_revolver', 'evil_twins', 'fire_axe',
  'flashbang', 'flashlight', 'folding_shovel', 'gas_can', 'glock_pistol', 'gold_ak_47',
  'heavy_machete', 'hk416_assault_rifle', 'katana', 'katana_2', 'king_nail_bat', 'kukri',
  'lead_pipe', 'm1911_pistol', 'm4_assault_rifle_2', 'machete', 'molotov',
  'mp5k_submachine_gun', 'mre', 'nail_bat', 'nail_bat_2', 'nail_board',
  'night_vision_goggles', 'p90_submachine_gun', 'painkillers', 'pickaxe',
  'pink_m4_assault_rifle', 'pistol_ammo', 'pump_shotgun', 'pump_shotgun_2', 'revolver',
  'revolver_gunblade', 'rifle_ammo', 'riot_shield', 'rope', 'sawed_off_with_machete',
  'sawed_off_with_machete_3', 'scar_assault_rifle', 'shotgun_shells', 'smoke_grenade',
  'sniper_rifle', 'sniper_rifle_2', 'tactical_axe', 'tire', 'toolbox',
  'ump_submachine_gun', 'uzi_submachine_gun', 'wakizashi', 'water', 'zombie_brass_knuckles',
];

export function itemImageUrl(itemName: string): string {
  return assetUrl(`images/items/${itemName}.png`);
}

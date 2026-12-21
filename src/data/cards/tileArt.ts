import { TILE_NAMES } from '../assetManifest';
import { GENERATED_TILES } from '../gameManifest.generated';
import { tileDisplayCode } from '../tileDisplay';

export type TileColour = 'vivid' | 'faded';

const TILE_PREFIX = 'tile:';

const GENERATED_TILE_ID_SET = new Set(GENERATED_TILES.map((t) => t.id));
const KNOWN_TILE_NAME_SET = new Set<string>([...TILE_NAMES, ...GENERATED_TILE_ID_SET]);

export function tileImageId(colour: TileColour, name: string): string {
  return `${TILE_PREFIX}${colour}/${name}`;
}

export function isTileImageId(imageId: string): boolean {
  return imageId.startsWith(TILE_PREFIX);
}

export function parseTileImageId(imageId: string): { colour: TileColour; name: string } | null {
  if (!imageId.startsWith(TILE_PREFIX)) return null;
  const rest = imageId.slice(TILE_PREFIX.length);
  const slashIdx = rest.indexOf('/');
  if (slashIdx === -1) return null;
  const colour = rest.slice(0, slashIdx);
  const name = rest.slice(slashIdx + 1);
  if ((colour !== 'vivid' && colour !== 'faded') || !name) return null;
  return { colour, name };
}

export function isKnownTileName(name: string): boolean {
  return KNOWN_TILE_NAME_SET.has(name);
}

/**
 * Display code for the Objective card's bottom-left badge.
 * Plain classic tile numbers are zero-padded to two digits (`9R` → `09R`, `1SR` → `01SR`).
 * Generated multi-game tile ids use their `tileDisplayCode` unchanged.
 */
export function tileBadgeText(tileName: string): string {
  const code = tileDisplayCode(tileName);
  if (GENERATED_TILE_ID_SET.has(tileName)) return code;
  const m = /^(\d)(?!\d)(.*)$/.exec(code);
  return m ? `0${m[1]}${m[2]}` : code;
}

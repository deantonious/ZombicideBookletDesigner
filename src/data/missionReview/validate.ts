import type { MissionAnnotation } from './types.ts';

export interface Issue {
  severity: 'error' | 'warning';
  item?: string;
  message: string;
}

export interface ValidateOptions {
  /** Known tile names (TILE_NAMES). Omit to skip the catalog check. */
  tileNames?: ReadonlySet<string>;
  /** Known token names (TOKEN_NAMES). Omit to skip the catalog check. */
  tokenNames?: ReadonlySet<string>;
}

const ROTS = [0, 90, 180, 270];
const onHalf = (n: number) => Number.isFinite(n) && Math.abs(n * 2 - Math.round(n * 2)) < 1e-6;
export const GRID = 128;

/** Point lies inside one of the tile squares. */
export function insideTiles(a: Pick<MissionAnnotation, 'tiles'>, x: number, y: number): boolean {
  return a.tiles.some((t) => x >= t.gridX * GRID && x < (t.gridX + 1) * GRID && y >= t.gridY * GRID && y < (t.gridY + 1) * GRID);
}

export function validateMission(a: MissionAnnotation, opt: ValidateOptions = {}): Issue[] {
  const out: Issue[] = [];
  const err = (message: string, item?: string) => out.push({ severity: 'error', item, message });
  const warn = (message: string, item?: string) => out.push({ severity: 'warning', item, message });
  const ids = new Set<string>();
  for (const it of [...a.tiles, ...a.tokens]) {
    if (!it.id) err('item without an id');
    else if (ids.has(it.id)) err(`duplicate id ${it.id}`, it.id);
    ids.add(it.id);
  }
  for (const t of a.tiles) {
    if (opt.tileNames && !opt.tileNames.has(t.tileName)) err(`unknown tile ${t.tileName}`, t.id);
    if (!ROTS.includes(t.rotation)) err(`rotation ${t.rotation} is not 0/90/180/270`, t.id);
    if (!onHalf(t.gridX) || !onHalf(t.gridY)) err(`position (${t.gridX}, ${t.gridY}) is not a multiple of 0.5`, t.id);
  }
  for (let i = 0; i < a.tiles.length; i++) {
    for (let j = i + 1; j < a.tiles.length; j++) {
      const p = a.tiles[i];
      const q = a.tiles[j];
      if (Math.abs(p.gridX - q.gridX) < 1 - 1e-6 && Math.abs(p.gridY - q.gridY) < 1 - 1e-6) err(`tiles ${p.id} (${p.tileName}) and ${q.id} (${q.tileName}) overlap`, q.id);
    }
  }
  const phys = new Map<string, string>();
  for (const t of a.tiles) {
    const n = t.tileName.replace(/[RV]$/, '');
    if (phys.has(n)) warn(`physical tile ${n} is used twice (${phys.get(n)} and ${t.tileName})`, t.id);
    else phys.set(n, t.tileName);
  }
  for (const k of a.tokens) {
    if (!k.tokenName) err('token without a name', k.id);
    else if (opt.tokenNames && !opt.tokenNames.has(k.tokenName)) err(`unknown token ${k.tokenName}`, k.id);
    if (!Number.isFinite(k.x) || !Number.isFinite(k.y) || !Number.isFinite(k.rotation)) err('token has a non-finite coordinate', k.id);
    else if (!insideTiles(a, k.x, k.y)) warn(`token ${k.tokenName} lies outside every tile (it is dropped on merge)`, k.id);
  }
  if (a.tiles.length === 0) warn('no tiles');
  return out;
}

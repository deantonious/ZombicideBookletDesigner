/**
 * Zone-level metadata for every Zombicide 2nd Edition tile face (1R/1V ...
 * 35R/35V), hand-curated from the tile art in `public/images/tiles`, for the
 * procedural mission generator: (1) connect tiles properly and (2) put
 * tokens in the right zones. The 1S-4S promo faces and the other-game tile
 * sets are not covered.
 *
 * Each tile is approximated as a 3x3 grid of zones, row-major at rotation 0,
 * row 0 = top (the artwork's own orientation). Cell kinds:
 * - `street`  - outdoor ground. `open[r][c]` tells asphalt (false) from open
 *               ground that is not a road (true: lawn, beach, park, plaza,
 *               rubble lot). Roads/crosswalks are the `open === false` cells.
 * - `room`    - building interior. `rooms` groups cells into one zone (a big
 *               open room spanning two cells shares a roomId); cells divided
 *               by an interior wall get different roomIds. `buildings` groups
 *               rooms of the same building (separated from others by street
 *               or an exterior wall).
 * - `blocked` - impassable/unusable (open water, the Eiffel tower arch).
 *
 * Many tiles (Fort Hendrix 16-21, the Rio and PariZ photo tiles) do not
 * align to thirds - their buildings are inset from the tile edge by ~0.2 or
 * so. The rule used: a cell's kind is whatever covers most of it; a room's
 * cell is the one holding its centre of mass; two rooms whose centres fall
 * in the same cell are merged (flagged in `notes`).
 *
 * `edgeStreets` is the connectivity-relevant answer and is *separate* from
 * the cell grid, because a street strip may be thinner than a cell: the
 * edges (artwork orientation) with a road strip running along the inside of
 * them, using the same semantic as `TILE_METADATA.roadEdges` (see
 * `tile-road-connectivity.md`) - two placed tiles pair up correctly when the
 * facing edges both carry a strip or both do not. It is derived from the
 * grid (all three edge cells asphalt) unless overridden for thin strips.
 * Where it disagrees with the older `roadEdges` the art was re-inspected;
 * the known disagreements are pinned in `tileZones.test.ts`.
 *
 * Rotation is clockwise, same as `rotatedRoadEdges` / the Fabric angle: a
 * 90-degree rotation moves the artwork's top edge to the right edge.
 */
import type { TileRotation } from './types';
import type { TileEdge } from './tileMetadata';

export type CellKind = 'street' | 'room' | 'blocked';
export type Arc = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface TileZones {
  /** Row-major 3x3 at rotation 0, row 0 = top. */
  cells: CellKind[][];
  /** Building id per room cell (same id = same building), null otherwise. */
  buildings: (string | null)[][];
  /** Room id per room cell (cells sharing an id are one zone), null otherwise. */
  rooms: (string | null)[][];
  /** `street` cells that are open ground (lawn, beach, plaza...) rather than asphalt. */
  open: boolean[][];
  /** Edges (artwork orientation) with a street strip along the inside; see above. */
  edgeStreets: TileEdge[];
  /** Quarter-turn street arcs painted in a corner cell (see mapPlacement.ts). */
  arcs?: Arc[];
  notes?: string;
}

/**
 * Compact authoring form. `g` is 3 strings of 3 chars: `.` asphalt street,
 * `o` open outdoor ground, `#` blocked, a letter = a room (same letter =
 * same room). `b` lists buildings as strings of room letters (default: all
 * rooms form one building). `e` overrides the derived `edgeStreets`.
 * Keep each entry on ONE line and notes free of colons/apostrophes - the
 * preview script parses this block with a regex.
 */
interface Raw {
  g: [string, string, string];
  b?: string[];
  e?: TileEdge[];
  arcs?: Arc[];
  notes?: string;
}

// RAW-BEGIN
const RAW: Record<string, Raw> = {
  '1R': { g: ['...', 'AB.', '.C.'], arcs: ['bottom-left'] },
  '1V': { g: ['...', 'AA.', 'BC.'] },
  '2R': { g: ['...', 'AB.', '.C.'], arcs: ['bottom-left'] },
  '2V': { g: ['...', 'AA.', 'BC.'] },
  '3R': { g: ['...', 'ABB', '...'] },
  '3V': { g: ['AB.', 'CD.', '...'], notes: 'Rubble in the bottom street row.' },
  '4R': { g: ['...', 'ABB', '...'] },
  '4V': { g: ['.AB', '.CD', '...'] },
  '5R': { g: ['...', '.A.', '.B.'], arcs: ['top-right'] },
  '5V': { g: ['.AB', '.AB', '.AC'], notes: 'Rooms do not align to thirds - narrow hall A about 0.23 wide, dark rooms B (top) and C (bottom) about 0.45 wide; the B/C wall sits at 0.7 of the height.' },
  '6R': { g: ['.A.', '.B.', '...'] },
  '6V': { g: ['.AC', '.BC', '.BD'], notes: 'Rooms do not align to thirds - A/B are a narrow left column, C/D a wider right one; the A/B wall sits at 0.4 of the height.' },
  '7R': { g: ['...', '.A.', '.B.'] },
  '7V': { g: ['...', 'ABE', 'CD.'], arcs: ['bottom-right'] },
  '8R': { g: ['...', '.A.', '.B.'] },
  '8V': { g: ['AC.', 'AD.', 'BD.'], notes: 'Bathroom C and stair hall D are a narrow strip about 0.23 wide (cell col 1); A/B are slightly wider than a cell.' },
  '9R': { g: ['...', '.A.', '...'] },
  '9V': { g: ['...', 'ABC', '.DD'], arcs: ['bottom-left'] },
  '10R': { g: ['BCD', 'ECF', 'AAA'], notes: 'Rue Morgue mansion interior - no streets. Red carpet hall A runs the whole bottom row.' },
  '10V': { g: ['ooo', 'ooo', 'ooo'], notes: 'Open field with a tank and sandbags in the middle - no street.' },
  '11R': { g: ['BCF', 'DCF', 'AAA'], notes: 'Mansion interior - no streets. Tan hall C is L-shaped and also runs along the top right; F is only about 0.8 of a cell tall.' },
  '11V': { g: ['ooo', 'ooo', 'ooo'], notes: 'Open field with armoured vehicles - no street.' },
  '12R': { g: ['BDE', 'CDF', 'AAA'], notes: 'Mansion interior - no streets. Big carpet room D also covers about a quarter of the right column.' },
  '12V': { g: ['BCD', 'AAA', 'EFG'], notes: 'Mansion interior - no streets. Middle row is a corridor; the bottom middle cell holds two small rooms merged into F.' },
  '13R': { g: ['BDF', 'CEF', 'ooo'], notes: 'Top two rows are White House offices, the bottom row is an open lawn with sandbags.' },
  '13V': { g: ['ABC', 'DEE', 'FGH'], notes: 'White House offices - no streets. Room F spans the lower left of row 1 slightly.' },
  '14R': { g: ['AOB', 'AOB', 'ooo'], notes: 'Oval Office O is round and overlaps the right column; the bottom row is rubble strewn open ground.' },
  '14V': { g: ['ABC', 'DOO', 'EOO'], notes: 'Oval room O is round and fills the bottom right 2x2 cells.' },
  '15R': { g: ['ABC', 'ABD', 'ooo'], notes: 'A stone corridor between rooms A and B is folded into A. Bottom row is an open lawn with sandbags.' },
  '15V': { g: ['ABC', 'BBD', 'EFG'], notes: 'White House interior. Blue hall B is L-shaped; D is two small rooms merged into one cell.' },
  '16R': { g: ['.A.', '.B.', '.C.'], e: ['left', 'right', 'bottom'], notes: 'Fort Hendrix - building is 0.6 wide, rooms A B C stack top to bottom; C and the bottom street strip share the bottom row. Building touches the top edge.' },
  '16V': { g: ['...', '.AB', 'ooo'], e: ['top', 'left'], notes: 'Building is inset about 0.2 from the left and bottom; the bottom strip is a paved lot not a road. Rooms A and B overlap rows 0 and 2 by about 40 percent.' },
  '17R': { g: ['...', 'ABC', '...'], notes: 'Rooms B (top) and C (bottom) of the middle column are merged into B. Building spans the full width.' },
  '17V': { g: ['...', '.AB', '.CC'] },
  '18R': { g: ['.A.', '...', '.B.'], notes: 'A road crosses the middle row (STOP signs, yellow crosswalks) left to right between the two rooms.' },
  '18V': { g: ['...', 'AB.', 'CD.'] },
  '19R': { g: ['...', 'ABC', '...'] },
  '19V': { g: ['AB.', 'CC.', 'DE.'], notes: 'Right strip is a paved street strip with debris and crosswalks - official maps (wm-27) run the street along it, so it is a street edge although the old roadEdges said none.' },
  '20R': { g: ['...', '.A.', '...'], notes: 'Building has two rooms stacked N and S (centres fall in the same cell) merged into A. Street all around it.' },
  '20V': { g: ['...', 'ABC', 'DDD'], notes: 'Building reaches the bottom edge; D may be split by a wall near the middle.' },
  '21R': { g: ['.AB', '.CC', '.DE'], e: ['left', 'top', 'bottom'], notes: 'Building is inset about 0.2 from top and bottom so those strips are thinner than a cell. Building touches the right edge.' },
  '21V': { g: ['...', '...', '...'], notes: 'Helicopter wreck covers the centre of the intersection; crosswalks on all four edges.' },
  '22R': { g: ['AB.', '...', 'CD.'], notes: 'Favela. Rooms A and B each also cover a bit more than their cell; the middle row is an alley street.' },
  '22V': { g: ['oo.', 'oo.', 'oo.'], notes: 'Beach with promenade, asphalt strip on the right. Sea along the left edge is ignored.' },
  '23R': { g: ['...', 'A.C', 'DEE'], b: ['ACDE'], notes: 'Middle cell is an alley open to the top street. Room D covers the left cell and part of the middle one.' },
  '23V': { g: ['...', 'oo.', '...'], notes: 'Garden park in the middle ringed by streets on top right and bottom.' },
  '24R': { g: ['.Ao', '..o', '.Bo'], notes: 'Right column is a lawn strip; rooms A and B are about 1.3 cells wide. Gap between them is a street.' },
  '24V': { g: ['oAo', 'ooo', '...'], notes: 'Beach with a beached yacht A (treated as a room). Bottom row is promenade plus street.' },
  '25R': { g: ['.AA', 'Boo', 'Boo'], notes: 'B is a tall room on the left; the rest is a grassy lot.' },
  '25V': { g: ['ooF', 'CBG', 'DEH'], b: ['CBDE', 'FGH'], notes: 'Shacks plus a bleacher block on the right. B is about 1.4 cells wide, E is a tin roof shed.' },
  '26R': { g: ['.A.', '...', '.BC'], notes: 'A road runs across the middle row; the top right graffiti alley is street.' },
  '26V': { g: ['ooE', 'ABF', 'ooG'], b: ['AB', 'EFG'], notes: 'Rooms B (white) and C (blue) stacked in the middle are merged into B. Right column is a bleacher block in three parts.' },
  '27R': { g: ['.BC', '.DD', 'AEE'], notes: 'A street runs down the left column for the top two rows only and dead-ends at room A.' },
  '27V': { g: ['Aoo', 'ooC', 'Boo'], b: ['A', 'B', 'C'], notes: 'Open lot with two small buildings; the right one has two stacked rooms merged into C.' },
  '28R': { g: ['...', 'oAo', '###'], notes: 'Beach hut A, promenade above, open sea below (blocked).' },
  '28V': { g: ['Aoo', 'AoC', 'Boo'], b: ['AB', 'C'], notes: 'Lawn lot with a tall house on the left and a shed on the right (two rooms merged into C).' },
  '29R': { g: ['.AB', '.#C', '..D'], notes: 'PariZ. The Eiffel arch is marked blocked - check game rules. The pavement strip next to the arch is folded into the blocked cell.' },
  '29V': { g: ['...', '.oA', '...'], notes: 'Plaza with fountain and stairs (open) with a blue room on the right edge. Streets on top left and bottom.' },
  '30R': { g: ['.#B', '.#B', '.CD'], notes: 'Eiffel arch marked blocked - check game rules. B is a tall room on the right.' },
  '30V': { g: ['...', 'AAB', '...'] },
  '31R': { g: ['.oo', '.oo', '.oo'], notes: 'Park lawn with a street along the left edge. A car wreck sits in the left middle cell.' },
  '31V': { g: ['AEB', 'EEE', 'CED'], notes: 'Catacombs - no streets. Cross shaped corridor E with an ossuary pit in the centre; blue chambers A B C D in the corners.' },
  '32R': { g: ['.oo', '.oo', '.oo'], notes: 'Park lawn with a street along the left edge.' },
  '32V': { g: ['AAB', 'AEE', 'CED'], notes: 'Catacombs - no streets. L-shaped chamber A, corridor floor E.' },
  '33R': { g: ['.oo', '.oo', '.oo'], notes: 'Park lawn with a street along the left edge.' },
  '33V': { g: ['AEB', 'EEE', 'CFD'], notes: 'Catacombs - no streets. Three chambers C F D along the bottom, E is the open floor.' },
  '34R': { g: ['.oo', '.oo', '.oo'], notes: 'Park lawn with a street along the left edge.' },
  '34V': { g: ['...', '.o.', '.A.'], notes: 'Cafe A at the bottom with a terrace (open) in front; streets on top left and right. Terrace overlaps the right street cell slightly.' },
  '35R': { g: ['.A.', '...', '.B.'], notes: 'A courtyard street runs across the middle row between rooms A (top) and B (bottom).' },
  '35V': { g: ['.A.', '.BC', '.BC'], arcs: ['top-right'] },
  '36V': { g: ['ABC', 'DBE', 'FBG'], notes: 'Squid Game (library only). Red carpet stage hall B runs the whole middle column; stair room A, bathroom C, lounge D, dark room E, parquet room F and the surgery room G around it.' },
  '37R': { g: ['ABC', 'DEF', 'ooo'], notes: 'Squid Game (library only). Three rooms on top, dorm D and F around the stair hall E, and a pale tiled yard along the bottom row (treated as open ground).' },
  '37V': { g: ['ooo', 'ooo', 'ABC'], notes: 'Squid Game (library only). Chalk game courtyard fills the top two rows (open ground), three small rooms along the bottom.' },
  '38V': { g: ['AAo', 'BCo', 'DEE'], notes: 'Squid Game (library only). Sandy room A top left, two dark rooms B C, rainbow yard on the right (open), stair room D and a big hopscotch room E along the bottom.' },
  '39R': { g: ['ABo', 'Doo', 'ooE'], notes: 'Squid Game (library only). Warehouse rooms A B D around a big pale open floor, stair room E in the bottom right corner.' },
};
// RAW-END

/**
 * Faces that have zone data (so the map editor, the connection checks and the library missions can use them) but are NOT in
 * the procedural generator pool: the Squid Game faces have no per-face door / annotation data and the generator was never
 * tuned for their indoor layouts. See `multi-game-tile-catalog.md`, "Squid Game".
 */
export const LIBRARY_ONLY_TILES: ReadonlySet<string> = new Set(['36V', '37R', '37V', '38V', '39R']);

const EDGES: TileEdge[] = ['top', 'right', 'bottom', 'left'];

function edgeChars(g: string[], edge: TileEdge): string {
  switch (edge) {
    case 'top': return g[0];
    case 'bottom': return g[2];
    case 'left': return g.map((r) => r[0]).join('');
    case 'right': return g.map((r) => r[2]).join('');
  }
}

function build(name: string, raw: Raw): TileZones {
  const letters = new Set<string>();
  for (const row of raw.g) for (const ch of row) if (/[A-Z]/.test(ch)) letters.add(ch);
  const groups = raw.b ?? [[...letters].join('')];
  const buildingOf = new Map<string, string>();
  groups.forEach((grp, i) => {
    for (const ch of grp) buildingOf.set(ch, `${name}-b${i + 1}`);
  });
  const cells: CellKind[][] = [];
  const buildings: (string | null)[][] = [];
  const rooms: (string | null)[][] = [];
  const open: boolean[][] = [];
  for (const row of raw.g) {
    const cr: CellKind[] = [];
    const br: (string | null)[] = [];
    const rr: (string | null)[] = [];
    const or: boolean[] = [];
    for (const ch of row) {
      if (/[A-Z]/.test(ch)) {
        cr.push('room');
        br.push(buildingOf.get(ch) ?? null);
        rr.push(`${name}-${ch}`);
        or.push(false);
      } else {
        cr.push(ch === '#' ? 'blocked' : 'street');
        br.push(null);
        rr.push(null);
        or.push(ch === 'o');
      }
    }
    cells.push(cr);
    buildings.push(br);
    rooms.push(rr);
    open.push(or);
  }
  const edgeStreets = raw.e ?? EDGES.filter((e) => edgeChars(raw.g, e) === '...');
  return { cells, buildings, rooms, open, edgeStreets, arcs: raw.arcs, notes: raw.notes };
}

export const TILE_ZONES: Record<string, TileZones> = Object.fromEntries(
  Object.entries(RAW).map(([name, raw]) => [name, build(name, raw)]),
);

export interface RotatedCell {
  kind: CellKind;
  building: string | null;
  room: string | null;
  /** Open (non-asphalt) outdoor ground. */
  open: boolean;
}

/** Rotate a 3x3 grid one clockwise quarter turn: new[r][c] = old[2-c][r]. */
function rotateOnce<T>(g: T[][]): T[][] {
  return [0, 1, 2].map((r) => [0, 1, 2].map((c) => g[2 - c][r]));
}

/**
 * The tile's 3x3 cells as rendered after rotating the placed tile
 * `rotation` degrees clockwise (same sense as `rotatedRoadEdges` / the
 * Fabric angle). `[row][col]`, row 0 = top of the *rotated* tile.
 */
export function rotatedCells(tileName: string, rotation: TileRotation): RotatedCell[][] {
  const z = TILE_ZONES[tileName];
  if (!z) throw new Error(`No zone data for tile ${tileName}`);
  let g: RotatedCell[][] = z.cells.map((row, r) =>
    row.map((kind, c) => ({ kind, building: z.buildings[r][c], room: z.rooms[r][c], open: z.open[r][c] })),
  );
  for (let i = 0; i < (rotation / 90) % 4; i++) g = rotateOnce(g);
  return g;
}

/**
 * The three cells along `edge` of the tile as rendered (i.e. after
 * rotating), ordered left to right for top/bottom and top to bottom for
 * left/right. At rotation 90 the profile of `top` is the artwork's left
 * column read bottom to top.
 */
export function edgeProfile(tileName: string, rotation: TileRotation, edge: TileEdge): CellKind[] {
  const g = rotatedCells(tileName, rotation);
  switch (edge) {
    case 'top': return g[0].map((x) => x.kind);
    case 'bottom': return g[2].map((x) => x.kind);
    case 'left': return g.map((row) => row[0].kind);
    case 'right': return g.map((row) => row[2].kind);
  }
}

/** `edgeStreets` as rendered after rotating (same shift as `rotatedRoadEdges`). */
export function rotatedEdgeStreets(tileName: string, rotation: TileRotation): TileEdge[] {
  const base = TILE_ZONES[tileName]?.edgeStreets ?? [];
  const steps = (rotation / 90) % 4;
  return base.map((e) => EDGES[(EDGES.indexOf(e) + steps) % 4]);
}

const ARC_ORDER: Arc[] = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];

/** Corner arcs as rendered after rotating clockwise. */
export function rotatedArcs(tileName: string, rotation: TileRotation): Arc[] {
  const steps = (rotation / 90) % 4;
  return (TILE_ZONES[tileName]?.arcs ?? []).map((a) => ARC_ORDER[(ARC_ORDER.indexOf(a) + steps) % 4]);
}

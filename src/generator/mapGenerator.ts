import { tileExpansion } from '../data/assetManifest';
import { makeTile } from '../data/mapPlacement';
import { LIBRARY_ONLY_TILES, rotatedArcs, TILE_ZONES } from '../data/tileZones';
import type { PlacedTile, TileRotation } from '../data/types';
import { edgesCompatible, streetGraph, tileAdjacencies, type PlacedRef } from './connections';
import { annotationEpoch } from './annotations';
import { rotatedEdgeTerrain, terrainCompatible, type Terrain } from './edgeTerrain';
import type { TileEdge } from '../data/tileMetadata';
import type { Rng } from './rng';
import type { BoardShape } from './shapes';

/**
 * Procedural tile-map generator. A map is a `BoardShape` (set of whole- or
 * half-cell positions) filled with tile faces. Rules enforced:
 * - each physical tile NUMBER at most once (R/V are faces of one tile);
 * - every pair of adjacent tiles (including half-offset neighbours) passes
 *   `edgesCompatible` (data-derived from 458 official joins, see
 *   `scripts/missions/analysis-connections.md`), which also covers painted
 *   corner arcs;
 * - the finished layout passes `validateLayout`: street graph without dead
 *   ends, at least `minMouths` board-edge mouths and no enclosed street
 *   component (every non-arc component reaches the board edge).
 *
 * Search: backtracking, always expanding the most-constrained cell (fewest
 * candidates left given the placed neighbours and used tile numbers),
 * candidates shuffled by the rng, node cap per attempt, several forked
 * attempts.
 */

const ROTATIONS: TileRotation[] = [0, 90, 180, 270];

export function tileNumber(tileName: string): string {
  return tileName.replace(/[RV]$/, '');
}

const ALL_EXPANSIONS = ['base', 'zc', 'fh', 'rio', 'pariz', 'cbe2', 'sg'];

/** Tile faces the procedural generator can use given the owned expansions (everything with zone data). */
export function eligibleProceduralTiles(ownedExpansions: string[]): string[] {
  const owned = new Set(ownedExpansions);
  return Object.keys(TILE_ZONES).filter((name) => owned.has(tileExpansion(name)) && !LIBRARY_ONLY_TILES.has(name));
}

/** Whole rectangle cols x rows as a shape. */
export function rectangleShape(cols: number, rows: number): BoardShape {
  const cells = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) cells.push({ gridX: x, gridY: y });
  return { cells, cols, rows, tileCount: cols * rows, family: 'rectangle' };
}

// ---------------------------------------------------------------------------
// Layout validation
// ---------------------------------------------------------------------------

const ARC_CELL: Record<string, [number, number]> = {
  'top-left': [0, 0],
  'top-right': [0, 2],
  'bottom-left': [2, 0],
  'bottom-right': [2, 2],
};

/**
 * Why a finished layout is unacceptable, or null when it is fine: street dead
 * ends, too few board-edge mouths, or a non-arc street component that never
 * reaches the board edge.
 */
export function validateLayout(tiles: PlacedRef[], minMouths: number): string | null {
  const g = streetGraph(tiles);
  if (g.deadEnds.length > 0) return 'dead-end';
  if (g.mouths.length < minMouths) return 'few-mouths';
  const compOf = new Map<number, number>();
  g.components.forEach((comp, i) => comp.forEach((id) => compOf.set(id, i)));
  const reaching = new Set<number>();
  for (const m of g.mouths) for (const c of m.cells) reaching.add(compOf.get(c.id)!);
  // Streets hugging the board border (official ring roads) also count as reaching the edge.
  const six = (v: number) => Math.round(v * 6);
  const boxes = tiles.map((t) => ({ x: six(t.gridX), y: six(t.gridY) }));
  const covered = (px: number, py: number) => boxes.some((b) => px >= b.x && px < b.x + 6 && py >= b.y && py < b.y + 6);
  for (const c of g.cells) {
    const b = boxes[c.tile];
    const cx = b.x + c.col * 2 + 1;
    const cy = b.y + c.row * 2 + 1;
    const free =
      (c.row === 0 && !covered(cx, b.y - 1)) ||
      (c.row === 2 && !covered(cx, b.y + 6)) ||
      (c.col === 0 && !covered(b.x - 1, cy)) ||
      (c.col === 2 && !covered(b.x + 6, cy));
    if (free) reaching.add(compOf.get(c.id)!);
  }
  const isArcCell = (id: number) => {
    const c = g.cells[id];
    const t = tiles[c.tile];
    return rotatedArcs(t.tileName, t.rotation).some((a) => ARC_CELL[a][0] === c.row && ARC_CELL[a][1] === c.col);
  };
  for (let i = 0; i < g.components.length; i++) {
    if (reaching.has(i)) continue;
    if (g.components[i].every(isArcCell)) continue; // isolated painted arc: legit
    return 'enclosed';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Candidate table (module level, built once)
// ---------------------------------------------------------------------------

interface Cand {
  idx: number;
  tileName: string;
  rotation: TileRotation;
  num: string;
  /** No asphalt street at all (mansion interiors, fields). */
  streetless: boolean;
  /** Edge terrain in board space (edge-terrain rule, see edgeTerrain.ts). */
  terrain: Record<TileEdge, Terrain | undefined>;
}

let CANDS: Cand[] | null = null;
let CAND_COUNT = 0;
let memo: Uint8Array | null = null;
let memoEpoch = -1;

function cands(): Cand[] {
  // The join verdicts depend on the annotation set (tests swap it): drop them when it changes.
  if (CANDS && memoEpoch !== annotationEpoch()) {
    memo = new Uint8Array(CANDS.length * CANDS.length * 6);
    memoEpoch = annotationEpoch();
  }
  if (CANDS) return CANDS;
  const out: Cand[] = [];
  for (const name of Object.keys(TILE_ZONES)) {
    if (LIBRARY_ONLY_TILES.has(name)) continue;
    const z = TILE_ZONES[name];
    const streetless = z.edgeStreets.length === 0 && !z.cells.some((row, r) => row.some((k, c) => k === 'street' && !z.open[r][c]));
    for (const rotation of ROTATIONS) out.push({
      idx: out.length,
      tileName: name,
      rotation,
      num: tileNumber(name),
      streetless,
      terrain: {
        top: rotatedEdgeTerrain(name, rotation, 'top'),
        right: rotatedEdgeTerrain(name, rotation, 'right'),
        bottom: rotatedEdgeTerrain(name, rotation, 'bottom'),
        left: rotatedEdgeTerrain(name, rotation, 'left'),
      },
    });
  }
  CANDS = out;
  CAND_COUNT = out.length;
  memo = new Uint8Array(out.length * out.length * 6);
  memoEpoch = annotationEpoch();
  return out;
}

/** rel: 0..2 = right/left with offset -0.5/0/0.5, 3..5 = bottom/top. */
function compat(a: Cand, b: Cand, rel: number): boolean {
  const key = (a.idx * CAND_COUNT + b.idx) * 6 + rel;
  const hit = memo![key];
  if (hit) return hit === 1;
  const offset = ((rel % 3) - 1) * 0.5 as 0 | 0.5 | -0.5;
  const ok = rel < 3
    ? terrainCompatible(a.terrain.right, b.terrain.left) && edgesCompatible(a, 'right', b, 'left', offset)
    : terrainCompatible(a.terrain.bottom, b.terrain.top) && edgesCompatible(a, 'bottom', b, 'top', offset);
  memo![key] = ok ? 1 : 2;
  return ok;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export interface GenerateMapOptions {
  /** Board shape. Defaults to the cols x rows rectangle. */
  shape?: BoardShape;
  cols?: number;
  rows?: number;
  allowedTiles: string[];
  forceInclude?: string[];
  /** Minimum number of board-edge street mouths (default 2). */
  minMouths?: number;
  rng: Rng;
  /** Backtracking nodes per attempt (default 600). */
  maxNodes?: number;
  /** Independent randomized attempts (default 16). */
  attempts?: number;
  /** Filled with search effort when given (diagnostics). */
  stats?: { nodes: number; attempts: number };
}

interface Nbr {
  other: number;
  /** True when this cell is the left/top tile of the pair. */
  first: boolean;
  rel: number;
}

/**
 * Fill `shape` with tiles. Returns null when there are too few eligible
 * tiles or the search gave up (caller retries with a forked rng or a
 * different / smaller shape).
 */
export function generateMap(opts: GenerateMapOptions): PlacedTile[] | null {
  const { rng } = opts;
  const shape = opts.shape ?? rectangleShape(opts.cols ?? 2, opts.rows ?? 2);
  const minMouths = opts.minMouths ?? 2;
  const maxNodes = opts.maxNodes ?? 600;
  const attempts = opts.attempts ?? 16;
  const n = shape.cells.length;
  if (n < 1) return null;

  const all = cands();
  const eligible = new Set(eligibleProceduralTiles(ALL_EXPANSIONS));
  const names = [...new Set(opts.allowedTiles)].filter((x) => eligible.has(x));
  const forced = [...new Set(opts.forceInclude ?? [])].filter((x) => eligible.has(x));
  if (new Set(forced.map(tileNumber)).size !== forced.length) return null; // both faces of one tile
  if (forced.length > n) return null;
  const forcedNumbers = new Set(forced.map(tileNumber));
  for (const f of forced) if (!names.includes(f)) names.push(f);
  if (new Set(names.map(tileNumber)).size < n) return null;

  const byFace = new Map<string, Cand[]>();
  for (const c of all) {
    if (!byFace.has(c.tileName)) byFace.set(c.tileName, []);
    byFace.get(c.tileName)!.push(c);
  }
  const poolCands = names.filter((x) => !forcedNumbers.has(tileNumber(x))).flatMap((x) => byFace.get(x)!);

  // Adjacency structure of the shape.
  const nbrs: Nbr[][] = shape.cells.map(() => []);
  for (const adj of tileAdjacencies(shape.cells)) {
    const base = adj.aEdge === 'right' ? 0 : 3;
    const rel = base + Math.round(adj.offset * 2) + 1;
    nbrs[adj.a].push({ other: adj.b, first: true, rel });
    nbrs[adj.b].push({ other: adj.a, first: false, rel });
  }

  // Edge-terrain sea rule: per cell, the edges that have a neighbour (a sea edge must face the board edge).
  const joinedEdges: TileEdge[][] = nbrs.map((list) => [
    ...new Set(list.map((nb): TileEdge => (nb.first ? (nb.rel < 3 ? 'right' : 'bottom') : nb.rel < 3 ? 'left' : 'top'))),
  ]);

  const toTiles = (assign: Cand[]): PlacedTile[] =>
    assign.map((c, i) => makeTile(c.tileName, shape.cells[i].gridX, shape.cells[i].gridY, c.rotation));

  let totalNodes = 0;
  let tried = 0;
  for (let attempt = 0; attempt < attempts; attempt++) {
    tried++;
    const r = rng.fork(`map-${attempt}`);
    const forcedAt = new Map<number, string>();
    const order = r.shuffle(Array.from({ length: n }, (_, i) => i));
    forced.forEach((name, i) => forcedAt.set(order[i], name));

    const assign: (Cand | null)[] = new Array(n).fill(null);
    const used = new Set<string>(forcedNumbers); // forced numbers reserved for their own cells
    let nodes = 0;

    const domain = (cell: number): Cand[] => {
      const f = forcedAt.get(cell);
      const base = f ? byFace.get(f)! : poolCands;
      const out: Cand[] = [];
      for (const c of base) {
        if (!f && used.has(c.num)) continue;
        if (joinedEdges[cell].some((e) => c.terrain[e] === 'sea')) continue;
        let ok = true;
        for (const nb of nbrs[cell]) {
          const o = assign[nb.other];
          if (!o) continue;
          if (!(nb.first ? compat(c, o, nb.rel) : compat(o, c, nb.rel))) {
            ok = false;
            break;
          }
        }
        if (ok) out.push(c);
      }
      return out;
    };

    const solve = (placedCount: number): PlacedTile[] | null => {
      if (placedCount === n) {
        const tiles = toTiles(assign as Cand[]);
        if (validateLayout(tiles, minMouths) === null) return tiles;
        nodes += 4; // validation is the expensive part: count it so thrashing restarts early
        return null;
      }
      if (++nodes > maxNodes) return null;
      // Most constrained cell: fewest candidates among cells touching a placed tile.
      let best = -1;
      let bestDom: Cand[] = [];
      let bestKey = Infinity;
      for (let cell = 0; cell < n; cell++) {
        if (assign[cell]) continue;
        const touching = nbrs[cell].filter((nb) => assign[nb.other]).length;
        if (placedCount > 0 && touching === 0 && !forcedAt.has(cell)) continue;
        const dom = domain(cell);
        if (dom.length === 0) return null;
        const key = dom.length - (placedCount === 0 ? nbrs[cell].length * 1000 : 0) + r.next() * 0.5;
        if (key < bestKey) {
          bestKey = key;
          best = cell;
          bestDom = dom;
        }
      }
      if (best < 0) return null;
      // Streetless faces (mansions, fields) are tried later on average.
      const keyed = bestDom.map((c) => ({ c, k: r.next() * (c.streetless ? 0.45 : 1) }));
      keyed.sort((a, b) => b.k - a.k);
      for (const { c } of keyed) {
        assign[best] = c;
        const fresh = !forcedAt.has(best);
        if (fresh) used.add(c.num);
        const res = solve(placedCount + 1);
        if (res) return res;
        if (fresh) used.delete(c.num);
        assign[best] = null;
        if (nodes > maxNodes) return null;
      }
      return null;
    };

    const result = solve(0);
    totalNodes += nodes;
    if (result) {
      if (opts.stats) {
        opts.stats.nodes = totalNodes;
        opts.stats.attempts = tried;
      }
      return result;
    }
  }
  if (opts.stats) {
    opts.stats.nodes = totalNodes;
    opts.stats.attempts = tried;
  }
  return null;
}

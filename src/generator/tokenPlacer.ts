import { GRID_SIZE } from '../data/mapGeometry';
import { createTokenFactory, spawnRotationForEdge } from '../data/mapPlacement';
import type { TileEdge } from '../data/tileMetadata';
import { rotatedCells, type RotatedCell } from '../data/tileZones';
import type { PlacedTile, PlacedToken } from '../data/types';
import { boardEdgeMouths, streetGraph, type StreetMouth } from './connections';
import { DOOR_ROTATION, doorSpots, type WorldDoorSpot } from './doorSpots';
import { flatPoly } from '../data/tileAnnotations/arc';
import { pointInPoly } from '../data/tileAnnotations/geometry';
import { rotatedAnchors, rotatedZones } from '../data/tileAnnotations/rotate';
import type { AnchorKind } from '../data/tileAnnotations/types';
import { approvedAnnotation } from './annotations';
import { BALANCE, maxCarsFor, PLACEMENT_RULES } from './placementStats';
import type { Rng } from './rng';

export type TokenColor = 'Red' | 'Blue' | 'Green';

/** What the mission needs on the board. */
export interface TokenPlan {
  /** Coloured spawns (Red/Blue/Green); the Spawn-StartingSpawn token is always added on top. */
  spawns: number;
  /**
   * Colours for the first spawns, in order. A non-Red entry is a colour the rule text relies on
   * (it is unique on the board); Red / missing entries are generic spawns whose colour is drawn
   * from the official mix (never one of the required colours).
   */
  spawnColors?: TokenColor[];
  objectives: { color: TokenColor; count: number }[];
  exit: boolean;
  crates: number;
  cars: number;
  /** Place door tokens on printed doorways (count scales with the board size): Closed on interior ones, Open on exterior ones. */
  doors: boolean;
  /** Coloured (non-Red) key doors to place, one each, mostly on exterior doorways; every other closed door is Red and interior. */
  doorColors?: TokenColor[];
  /** Doors that start open (`Door-Open-Red`), on exterior doorways only (they are closed by default). Needs `doors`. */
  openDoors?: number;
  /** Noise tokens on streets, away from the start. */
  noise?: number;
  /** Pariz-only: Trapdoor token on a street. */
  trapdoors?: number;
  /** Pariz-only: Exploration token in a room. */
  explorations?: number;
  /** Abomination standees on streets, away from the start and the spawns. */
  abominations?: number;
}

export const EMPTY_TOKEN_PLAN: TokenPlan = { spawns: 0, objectives: [], exit: false, crates: 0, cars: 0, doors: false };

/** Real token names from assetManifest.ts. */
export const TOKEN_NAMES_USED = {
  start: 'Survivor Starting Zone',
  exit: 'Exit',
  crate: 'Pimweapon Crate',
  startingSpawn: 'Spawn-StartingSpawn',
  spawn: (c: TokenColor) => `Spawn-${c}`,
  door: (c: TokenColor) => `Door-Closed-${c}`,
  objective: (c: TokenColor) => `Objective-${c}`,
  cars: ['Car-PoliceCar', 'Car-PimpMobile'],
  /** Green is spelled with an underscore in the app's art (`Door-Open_Green`). */
  doorOpen: (c: TokenColor) => (c === 'Green' ? 'Door-Open_Green' : `Door-Open-${c}`),
  noise: 'Noise Token',
  trapdoor: 'Trapdoor',
  exploration: 'Exploration',
  abomination: 'Zombie-Abomination',
} as const;

export interface PlacementReport {
  tokens: PlacedToken[];
  /** Human-readable notes for things that could not be placed as requested. */
  shortfalls: string[];
}

/** Minimum center distance between any two tokens, px. */
const MIN_DIST = 46;
const CAR_MIN_DIST = 64;
const ROOM_MIN_DIST = 40;
const DOOR_TOKEN_DIST = 22;
/** Looser clearance for the one door an objective building must have (the objective sits mid-room, near its walls). */
const DOOR_TOKEN_DIST_TIGHT = 4;
const DOOR_DOOR_DIST = 22;
/** A door keeps this far from a car (the car art is long). */
const DOOR_CAR_DIST = 30;
/** Looser clearance for the extra (Noise / Abomination / ...) tokens against doors, which sit on walls. */
const EXTRA_DOOR_DIST = 28;
/** Door art is 31x34 at scale 0.7; half its width puts the bar on the wall when the token is nudged off it. */
const DOOR_HALF = 11;
const ZONE = GRID_SIZE / 3;
/** Unit vector of the side a door faces. */
const SIDE_DIR: Record<TileEdge, [number, number]> = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };

interface Pt {
  x: number;
  y: number;
}
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
/** Manhattan distance in 3x3 zone cells. */
const zoneDist = (a: Pt, b: Pt) => (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) / ZONE;

/** A zone cell (1/3 of a tile) a token may sit in. */
interface Spot extends Pt {
  /** Index into the tiles array. */
  tile: number;
  /** Room zone key (tile + room id) for load balancing. */
  zone: string;
  /** Building key (tile + building id), null outside buildings. */
  building: string | null;
  /** The cell touches the board boundary (no tile beyond one of its sides). */
  boundary: boolean;
}

/** A street cell with the direction the street runs through it. */
interface StreetSpot extends Pt {
  tile: number;
  orient: 'h' | 'v';
  /** Exactly two opposite street neighbours (not an intersection / bend / end). */
  straight: boolean;
  /** Real asphalt (not open ground, not a thin strip painted over a building cell). */
  asphalt: boolean;
  /** At least three street neighbours: an intersection (or the side lane of a boulevard). */
  junction: boolean;
  /** Board side the cell touches, if any. */
  freeEdge: TileEdge | null;
}

const pickWeighted = <T,>(rng: Rng, items: readonly T[], w: (t: T) => number): T => rng.weighted(items, w);

/**
 * Place tokens for a mission following the statistics measured on the official
 * maps (`placementStats.ts`), working on the zone grids of `tileZones.ts` and the
 * street graph of `connections.ts`, so it is shape-agnostic (irregular and
 * half-offset boards included):
 * - Spawns (coloured + one Spawn-StartingSpawn) at board-edge street mouths,
 *   spread over distinct edges; fallback: asphalt street cells on the board
 *   boundary that are not junctions; last resort: skipped with a shortfall;
 * - one Survivor Starting Zone, 90% on a street cell, 48% on the board edge,
 *   within 5 zones of the nearest spawn (avg ~2);
 * - Exit (when planned) at a mouth, ~5.5 zones from the start;
 * - Objectives and Supply Crates in room cells, one per building where possible;
 * - at most 2 cars, on straight street cells only;
 * - closed doors only on the doorways printed in the tile art that lead from a
 *   room to the street or to another room (`tileDoors.ts` via `doorSpots.ts`), bar on the wall line.
 * Everything sits inside occupied tiles, never overlapping. Falls back and
 * reports `shortfalls` instead of failing.
 */
export function placeTokensDetailed(tiles: PlacedTile[], plan: TokenPlan, rng: Rng): PlacementReport {
  const makeToken = createTokenFactory();
  const tokens: PlacedToken[] = [];
  const shortfalls: string[] = [];
  const hostedTile = new Map<number, number>();
  const hostedZone = new Map<string, number>();
  const hostedBuilding = new Map<string, number>();
  const objectiveBuildings = new Set<string>();

  const isDoor = (t: PlacedToken) => t.tokenName.startsWith('Door-');
  const free = (p: Pt, d = MIN_DIST) => tokens.every((t) => dist(t, p) >= d);
  const add = (name: string, p: Pt, rotation = 0) => {
    tokens.push(makeToken(name, p.x, p.y, { rotation }));
  };

  const grids = tiles.map((t) => rotatedCells(t.tileName, t.rotation));
  const inBoard = (x: number, y: number) =>
    tiles.some((t) => x >= t.gridX * GRID_SIZE - 0.01 && x < (t.gridX + 1) * GRID_SIZE - 0.01 && y >= t.gridY * GRID_SIZE - 0.01 && y < (t.gridY + 1) * GRID_SIZE - 0.01);
  const SIDES: [number, number, TileEdge][] = [
    [1, 0, 'right'],
    [-1, 0, 'left'],
    [0, 1, 'bottom'],
    [0, -1, 'top'],
  ];
  const freeSide = (p: Pt): TileEdge | null => {
    for (const [dx, dy, e] of SIDES) if (!inBoard(p.x + dx * ZONE, p.y + dy * ZONE)) return e;
    return null;
  };

  const g = streetGraph(tiles);

  // --- Street cells with a direction ------------------------------------
  const dirsOf = (id: number): Set<string> => {
    const c = g.cells[id];
    const dirs = new Set<string>();
    for (const q of g.adj[id].map((x) => g.cells[x])) {
      const dx = q.x - c.x;
      const dy = q.y - c.y;
      if (Math.abs(dx) > Math.abs(dy)) dirs.add(dx > 0 ? 'E' : 'W');
      else dirs.add(dy > 0 ? 'S' : 'N');
    }
    return dirs;
  };
  const allDirs = g.cells.map((c) => dirsOf(c.id));
  const streets: StreetSpot[] = g.cells.map((c) => {
    const d = allDirs[c.id];
    // Straight = continues N-S (or E-W) and is not a junction: a side neighbour is
    // fine only when it is itself a straight cell of the same direction (two-lane boulevard).
    const runs = (dirs: Set<string>, a: string, b: string) => dirs.has(a) && dirs.has(b);
    const side = (axis: 'v' | 'h') =>
      g.adj[c.id].every((qid) => {
        const q = g.cells[qid];
        const along = axis === 'v' ? Math.abs(q.y - c.y) > Math.abs(q.x - c.x) : Math.abs(q.x - c.x) > Math.abs(q.y - c.y);
        return along || (axis === 'v' ? runs(allDirs[qid], 'N', 'S') : runs(allDirs[qid], 'E', 'W'));
      });
    const alongCount = (axis: 'v' | 'h') => (axis === 'v' ? ['N', 'S'] : ['E', 'W']).filter((x) => d.has(x)).length;
    const vStraight = runs(d, 'N', 'S') && !(d.has('E') && d.has('W')) && side('v');
    const hStraight = runs(d, 'E', 'W') && !(d.has('N') && d.has('S')) && side('h');
    const orient: 'h' | 'v' = hStraight && !vStraight ? 'h' : vStraight ? 'v' : alongCount('h') > alongCount('v') ? 'h' : 'v';
    // Thin strips (rendered over a building cell of the 3x3 grid) are streets for routing, but a car needs real asphalt.
    const zc = grids[c.tile][c.row][c.col];
    let asphalt = zc.kind === 'street' && !zc.open;
    if (asphalt) {
      // The 3x3 grid is coarse: on an approved face the real zone at the cell centre must be street too (e.g. the 29R arch foot).
      const t = tiles[c.tile];
      const ann = approvedAnnotation(t.tileName);
      if (ann) {
        const pt: [number, number] = [c.x / GRID_SIZE - t.gridX, c.y / GRID_SIZE - t.gridY];
        const z = rotatedZones(ann, t.rotation).find((q) => pointInPoly(pt, flatPoly(q)));
        if (z && z.kind !== 'street') asphalt = false;
      }
    }
    return {
      x: c.x,
      y: c.y,
      tile: c.tile,
      orient,
      straight: asphalt && vStraight !== hStraight,
      asphalt,
      junction: g.adj[c.id].length >= 3,
      freeEdge: freeSide(c),
    };
  });

  /** A free street spot; `straightOnly` restricts to straight cells (cars). */
  const streetSpot = (minDist: number, straightOnly: boolean, avoid?: Pt[], extra: StreetSpot[] = [], skipTiles?: Set<number>): StreetSpot | null => {
    const pool = rng.shuffle([...streets.filter((s) => (!straightOnly || s.straight) && s.asphalt && !s.junction && !skipTiles?.has(s.tile)), ...extra]);
    let fallback: StreetSpot | null = null;
    for (const s of pool) {
      if (!free(s, minDist)) continue;
      if (avoid && avoid.some((a) => dist(a, s) < minDist * 2)) {
        fallback ??= s;
        continue;
      }
      return s;
    }
    return fallback;
  };

  // --- Street mouths and board-boundary street cells ------------------------
  const mouths = rng.shuffle(boardEdgeMouths(g));
  const mouthEdges = new Set(mouths.map((m) => m.edge));
  const boundaryStreets = streets.filter((s) => s.freeEdge && s.asphalt && !s.junction);
  const boundaryEdges = new Set(boundaryStreets.map((s) => s.freeEdge as TileEdge));

  /** Candidates for an edge placement, with the board side they sit on. */
  interface EdgeCand extends Pt {
    edge: TileEdge;
    rotation: number;
    mouth: boolean;
  }
  const mouthCands = (reserve: number): EdgeCand[] =>
    mouths.length <= reserve
      ? []
      : mouths
          .filter((m) => free(m, 40))
          .map((m: StreetMouth) => ({ x: m.x, y: m.y, edge: m.edge, rotation: spawnRotationForEdge(m.edge), mouth: true }));
  const boundaryCands = (minDist: number): EdgeCand[] =>
    boundaryStreets
      .filter((s) => free(s, minDist))
      .map((s) => ({ x: s.x, y: s.y, edge: s.freeEdge as TileEdge, rotation: spawnRotationForEdge(s.freeEdge as TileEdge), mouth: false }));

  // --- Spawns: coloured + one Spawn-StartingSpawn ---------------------------
  const R = PLACEMENT_RULES;
  const required = new Set<TokenColor>((plan.spawnColors ?? []).slice(0, plan.spawns).filter((c) => c !== 'Red'));
  const genericColors = (Object.keys(R.spawns.colourWeights) as (keyof typeof R.spawns.colourWeights)[])
    .map((k) => k.replace('Spawn-', '') as TokenColor)
    .filter((c) => !required.has(c));
  const spawnNamesRaw: string[] = [];
  for (let i = 0; i < plan.spawns; i++) {
    let c: TokenColor = plan.spawnColors?.[i] ?? 'Red';
    if (c === 'Red') {
      c = pickWeighted(rng, genericColors.length > 0 ? genericColors : (['Red'] as TokenColor[]), (x) => R.spawns.colourWeights[`Spawn-${x}` as keyof typeof R.spawns.colourWeights]);
    }
    spawnNamesRaw.push(TOKEN_NAMES_USED.spawn(c));
  }
  spawnNamesRaw.push(TOKEN_NAMES_USED.startingSpawn);
  const spawnNames = rng.shuffle(spawnNamesRaw);

  const edgePool = Math.max(1, new Set([...mouthEdges, ...boundaryEdges]).size);
  const wantEdges = Math.min(
    edgePool,
    spawnNames.length,
    Number(pickWeighted(rng, Object.keys(R.spawns.distinctEdgesWeights), (k) => R.spawns.distinctEdgesWeights[Number(k) as 1 | 2 | 3 | 4])),
  );
  const usedEdges = new Set<TileEdge>();
  const spawnPoints: Pt[] = [];
  const reserveMouths = plan.exit ? 1 : 0;

  /** Pick among candidates, preferring new edges until `wantEdges` are used, then used ones. */
  const pickSpread = (cands: EdgeCand[]): EdgeCand | undefined => {
    if (cands.length === 0) return undefined;
    const fresh = cands.filter((c) => !usedEdges.has(c.edge));
    const seen = cands.filter((c) => usedEdges.has(c.edge));
    const prefer = usedEdges.size < wantEdges ? fresh : seen;
    const list = prefer.length > 0 ? prefer : cands;
    return rng.pick(list);
  };

  for (const name of spawnNames) {
    let c = pickSpread(mouthCands(reserveMouths).filter((m) => free(m, MIN_DIST * 0.85)));
    if (!c) c = pickSpread(boundaryCands(MIN_DIST * 1.2));
    if (!c) {
      shortfalls.push(name === TOKEN_NAMES_USED.startingSpawn ? 'starting spawn' : `spawn ${name}`);
      continue;
    }
    add(name, c, c.rotation);
    usedEdges.add(c.edge);
    spawnPoints.push(c);
    if (c.mouth) mouths.splice(mouths.findIndex((m) => m.x === c!.x && m.y === c!.y), 1);
  }

  // --- Cells -------------------------------------------------------------------
  const cellSpot = (ti: number, r: number, c: number, cell: RotatedCell): Spot => {
    const t = tiles[ti];
    const x = (t.gridX + (c + 0.5) / 3) * GRID_SIZE;
    const y = (t.gridY + (r + 0.5) / 3) * GRID_SIZE;
    return {
      x,
      y,
      tile: ti,
      zone: `${ti}:${cell.room ?? `${r}${c}`}`,
      building: cell.kind === 'room' && cell.building ? `${ti}:${cell.building}` : null,
      boundary: freeSide({ x, y }) !== null,
    };
  };
  const rooms: Spot[] = [];
  const open: Spot[] = [];
  tiles.forEach((tt, ti) => {
    // Approved annotation: objective / crate anchors replace the room cell centres of this tile.
    const ann = approvedAnnotation(tt.tileName);
    // Corridors are walkable but not searchable: never put objective / crate tokens there.
    const corridors = new Set(ann ? ann.zones.filter((z) => z.kind === 'corridor').map((z) => z.id) : []);
    const roomAnchors = ann ? rotatedAnchors(ann, tt.rotation).filter((a) => (a.kind === 'objective' || a.kind === 'crate') && !corridors.has(a.zone)) : [];
    if (ann && roomAnchors.length > 0) {
      const byZone = new Map(ann.zones.map((z) => [z.id, z]));
      for (const a of roomAnchors) {
        const x = (tt.gridX + a.at[0]) * GRID_SIZE;
        const y = (tt.gridY + a.at[1]) * GRID_SIZE;
        const b = byZone.get(a.zone)?.building;
        rooms.push({ x, y, tile: ti, zone: `${ti}:${a.zone}`, building: b ? `${ti}:${b}` : null, boundary: freeSide({ x, y }) !== null });
      }
    }
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (ann && roomAnchors.length > 0 && grids[ti][r][c].kind === 'room') continue;
        const cell = grids[ti][r][c];
        if (cell.kind === 'room') rooms.push(cellSpot(ti, r, c, cell));
        else if (cell.kind === 'street' && cell.open) open.push(cellSpot(ti, r, c, cell));
      }
    }
  });
  const load = (s: Spot) => (hostedTile.get(s.tile) ?? 0) * 2 + (hostedZone.get(s.zone) ?? 0) * 3 + (s.building ? (hostedBuilding.get(s.building) ?? 0) * 10 : 0);
  const claim = (name: string, s: Spot) => {
    add(name, s);
    hostedTile.set(s.tile, (hostedTile.get(s.tile) ?? 0) + 1);
    hostedZone.set(s.zone, (hostedZone.get(s.zone) ?? 0) + 1);
    if (s.building) {
      hostedBuilding.set(s.building, (hostedBuilding.get(s.building) ?? 0) + 1);
      objectiveBuildings.add(s.building);
    }
  };

  const nearestSpawn = (p: Pt) => (spawnPoints.length === 0 ? Infinity : Math.min(...spawnPoints.map((q) => zoneDist(p, q))));

  // --- Survivor Starting Zone ------------------------------------------------
  const streetCands = (): Spot[] => {
    const asphalt = streets.filter((s) => s.asphalt);
    const calm = asphalt.filter((s) => !s.junction);
    const legacy = (calm.length > 0 ? calm : asphalt).map((s) => ({ x: s.x, y: s.y, tile: s.tile, zone: `s${s.tile}`, building: null, boundary: s.freeEdge !== null }));
    // Approved annotation: its `start` anchors replace the street cells of that tile.
    const anchored: Spot[] = [];
    const anchoredTiles = new Set<number>();
    tiles.forEach((tt, ti) => {
      const ann = approvedAnnotation(tt.tileName);
      if (!ann) return;
      for (const a of rotatedAnchors(ann, tt.rotation)) {
        if (a.kind !== 'start') continue;
        const x = (tt.gridX + a.at[0]) * GRID_SIZE;
        const y = (tt.gridY + a.at[1]) * GRID_SIZE;
        anchored.push({ x, y, tile: ti, zone: `s${ti}`, building: null, boundary: freeSide({ x, y }) !== null });
        anchoredTiles.add(ti);
      }
    });
    return anchored.length === 0 ? legacy : [...legacy.filter((s) => !anchoredTiles.has(s.tile)), ...anchored];
  };
  let startSpot: Spot | undefined;
  {
    const kindPools: Record<'street' | 'room' | 'open', Spot[]> = { street: streetCands(), room: rooms, open };
    const kindOrder = (() => {
      const w = R.startZone.cellKindWeights;
      const first = pickWeighted(rng, ['street', 'room', 'open'] as const, (k) => w[k]);
      return [first, ...(['street', 'room', 'open'] as const).filter((k) => k !== first)];
    })();
    const wantEdge = rng.chance(R.startZone.onEdgeProb);
    const startTarget = rng.pick([1, 1, 2, 2, 2, 3, 3, 4]);
    for (const kind of kindOrder) {
      const pool = kindPools[kind].filter((s) => free(s, MIN_DIST));
      if (pool.length === 0) continue;
      const pref = pool.filter((s) => s.boundary === wantEdge);
      const base = pref.length > 0 ? pref : pool;
      // Within the official range of the nearest spawn when possible.
      const maxD = R.startZone.nearestSpawnDistance.max;
      let near = base.filter((s) => nearestSpawn(s) <= maxD);
      if (near.length === 0) near = pool.filter((s) => nearestSpawn(s) <= maxD);
      if (near.length === 0) {
        near = [...base].sort((a, b) => nearestSpawn(a) - nearestSpawn(b)).slice(0, 4);
      }
      startSpot = pickWeighted(rng, near, (s) => (Number.isFinite(nearestSpawn(s)) ? Math.exp(-((nearestSpawn(s) - startTarget) ** 2) / 2) : 1) + 0.02);
      break;
    }
    if (startSpot) {
      add(TOKEN_NAMES_USED.start, startSpot);
      hostedTile.set(startSpot.tile, (hostedTile.get(startSpot.tile) ?? 0) + 1);
    } else shortfalls.push('start zone');
  }

  // --- Exit --------------------------------------------------------------------
  if (plan.exit) {
    const exitTarget = rng.pick([3, 4, 5, 5, 6, 7, 8]);
    const weigh = (p: Pt) => {
      if (!startSpot) return 1;
      const d = zoneDist(p, startSpot);
      return Math.exp(-((d - exitTarget) ** 2) / 8) * (d < 3 ? 0.25 : 1) + 0.02;
    };
    const cands = mouthCands(0).filter((m) => free(m, MIN_DIST));
    const pool = cands.length > 0 ? cands : boundaryCands(MIN_DIST);
    if (pool.length > 0) {
      const e = pickWeighted(rng, pool, weigh);
      add(TOKEN_NAMES_USED.exit, e);
    } else {
      const s = streetSpot(MIN_DIST, false);
      if (s) add(TOKEN_NAMES_USED.exit, s);
      else shortfalls.push('exit');
    }
  }

  // --- Objectives and crates: rooms, one per building ----------------------------
  const indoor =
    rooms.length > 0
      ? rooms
      : open.length > 0
        ? open
        : streets.filter((s) => s.asphalt).map((s): Spot => ({ x: s.x, y: s.y, tile: s.tile, zone: `s${s.tile}`, building: null, boundary: s.freeEdge !== null }));
  const roomItems: string[] = [];
  for (const o of plan.objectives) {
    for (let i = 0; i < o.count; i++) roomItems.push(TOKEN_NAMES_USED.objective(o.color));
  }
  for (let i = 0; i < plan.crates; i++) roomItems.push(TOKEN_NAMES_USED.crate);
  for (const name of roomItems) {
    const penalty = (s: Spot) => load(s) + (s.tile === startSpot?.tile ? 3 : 0);
    const pool = (list: Spot[]) =>
      rng
        .shuffle(list.filter((s) => free(s, ROOM_MIN_DIST)))
        .sort((a, b) => penalty(a) - penalty(b));
    const spot = pool(indoor)[0] ?? pool(open)[0] ?? pool(rooms)[0];
    if (spot) claim(name, spot);
    else shortfalls.push(name);
  }

  // --- Cars: 5+ tiles with a 3x3 bounding box or plenty of straight street, max 2, straight street cells only ----
  const cols = Math.max(...tiles.map((t) => Math.ceil(t.gridX))) + 1;
  const rows = Math.max(...tiles.map((t) => Math.ceil(t.gridY))) + 1;
  /** Approved-annotation anchors of the given kinds, in world px. */
  const anchorsOf = (kinds: AnchorKind[]): StreetSpot[] => {
    const out: StreetSpot[] = [];
    tiles.forEach((tt, ti) => {
      const ann = approvedAnnotation(tt.tileName);
      if (!ann) return;
      for (const a of rotatedAnchors(ann, tt.rotation)) {
        if (!kinds.includes(a.kind)) continue;
        const x = (tt.gridX + a.at[0]) * GRID_SIZE;
        const y = (tt.gridY + a.at[1]) * GRID_SIZE;
        out.push({ x, y, tile: ti, orient: (a.rotation ?? 0) % 180 === 90 ? 'h' : 'v', straight: true, asphalt: true, junction: false, freeEdge: freeSide({ x, y }) });
      }
    });
    return out;
  };
  const straightCells = streets.filter((s) => s.straight && !s.junction).length;
  const carAnchors = anchorsOf(['car']);
  if (plan.cars > 0 && tiles.length >= BALANCE.cars.minTiles && ((cols >= 3 && rows >= 3) || straightCells >= 8 || carAnchors.length > 0)) {
    const n = Math.min(plan.cars, maxCarsFor(tiles.length));
    const carPts: Pt[] = [];
    const annotatedTiles = new Set(carAnchors.map((a) => a.tile));
    for (let i = 0; i < n; i++) {
      const s = streetSpot(CAR_MIN_DIST, true, carPts, carAnchors, annotatedTiles);
      if (!s) {
        shortfalls.push('car');
        continue;
      }
      // Car art is nose-up at 0: 0/180 on a north-south street, 90/270 on an east-west one.
      const rotation = s.orient === 'h' ? rng.pick([90, 270]) : rng.pick([0, 180]);
      add(TOKEN_NAMES_USED.cars[carPts.length % TOKEN_NAMES_USED.cars.length], s, rotation);
      carPts.push(s);
    }
  } else if (plan.cars > 0) shortfalls.push('car');

  // --- Doors: printed doorways, exterior (building <-> outside) and interior (building zone <-> building zone) ----------
  // Zombicide as played here: an EXTERIOR doorway is closed by default (no token needed; an Open-door token opens it),
  // an INTERIOR doorway (room|room, room|corridor, also across a tile seam) is open by default (a Closed-door token closes it).
  // So: neutral (Red) Closed-door tokens only go on interior doorways, Open-door tokens only on exterior ones, and the
  // coloured (Blue/Green) key doors prefer exterior doorways (26 of the 33 official ones are building entrances).
  if (plan.doors) placeDoors();

  function placeDoors() {
    const D = R.doors;
    const spots = doorSpots(tiles);
    if (spots.length === 0) {
      shortfalls.push('doors');
      return;
    }
    const byBuilding = new Map<string, WorldDoorSpot[]>();
    for (const s of spots) byBuilding.set(s.building, [...(byBuilding.get(s.building) ?? []), s]);
    const buildings = [...byBuilding.keys()];
    const interiorOf = (b: string) => byBuilding.get(b)!.filter((x) => x.kind === 'interior');

    // How many closed-door tokens: avg 3.7 on a ~5.5-tile official board, of which the coloured ones are keyed.
    const coloured = (plan.doorColors ?? []).filter((c) => c !== 'Red');
    const scaled = (D.perBoardWithDoors.avg * tiles.length) / 5.5;
    const target = Math.max(coloured.length + 1, Math.min(D.perBoardWithDoors.max, Math.round(scaled + rng.int(-1, 1))));

    const holders = buildings.filter((b) => objectiveBuildings.has(b));
    const used = new Set<WorldDoorSpot>();
    let placedCount = 0;

    /** The token sits inside the room with its bar on the wall line (as on the official maps). */
    const tryPlace = (s: WorldDoorSpot, tokenDist = DOOR_TOKEN_DIST, name = 'Door-Closed-Red'): boolean => {
      if (used.has(s)) return false;
      // Invariants (also tested): no neutral Closed token on an exterior doorway, no Open token on an interior one.
      if (s.kind === 'exterior' && name === 'Door-Closed-Red') return false;
      if (s.kind === 'interior' && name.startsWith('Door-Open')) return false;
      const [dx, dy] = SIDE_DIR[s.wall];
      const p = { x: s.x - dx * DOOR_HALF, y: s.y - dy * DOOR_HALF };
      if (!inBoard(p.x, p.y)) return false;
      if (tokens.some((t) => dist(t, p) < (isDoor(t) ? DOOR_DOOR_DIST : t.tokenName.startsWith('Car-') ? Math.max(tokenDist, DOOR_CAR_DIST) : tokenDist))) return false;
      used.add(s);
      add(name, p, DOOR_ROTATION[s.wall]);
      placedCount++;
      return true;
    };

    // Coloured key doors first: the doorway of a building holding an objective, mostly an exterior one.
    for (const c of coloured) {
      const name = TOKEN_NAMES_USED.door(c);
      let done = false;
      const inHolders = holders.flatMap((b) => byBuilding.get(b)!);
      for (const cands of [inHolders, spots]) {
        const left = cands.filter((x) => !used.has(x));
        while (!done && left.length > 0) {
          const sp = pickWeighted(rng, left, (x) => (x.kind === 'exterior' ? D.colouredSides.exterior : D.colouredSides.interior));
          left.splice(left.indexOf(sp), 1);
          if (tryPlace(sp, DOOR_TOKEN_DIST, name) || tryPlace(sp, DOOR_TOKEN_DIST_TIGHT, name)) done = true;
        }
        if (done) break;
      }
      if (!done) shortfalls.push(`door ${c}`);
    }

    /** Place up to `k` Red closed doors on distinct interior doorways of a building. */
    const fill = (b: string, k: number, tokenDist = DOOR_TOKEN_DIST) => {
      let placed = 0;
      const left = [...interiorOf(b)];
      while (left.length > 0 && placed < k) {
        const s = rng.pick(left);
        left.splice(left.indexOf(s), 1);
        if (tryPlace(s, tokenDist)) placed++;
      }
      return placed;
    };
    const kDoors = () => pickWeighted(rng, [1, 2, 3], (n) => (n === 1 ? 0.4 : n === 2 ? 0.4 : 0.2));
    const withInterior = buildings.filter((b) => interiorOf(b).length > 0);
    const holdersI = holders.filter((b) => withInterior.includes(b));
    const othersI = withInterior.filter((b) => !objectiveBuildings.has(b));

    // Interior doors close some rooms: more in objective buildings, and the usual share of the other buildings.
    for (const b of rng.shuffle(holdersI)) {
      if (placedCount >= target) break;
      if (rng.chance(0.6)) fill(b, kDoors());
    }
    for (const b of rng.shuffle(othersI)) {
      if (placedCount >= target) break;
      if (rng.chance(D.buildingWithDoorProb)) fill(b, Math.min(kDoors(), target - placedCount));
    }
    // Not enough yet: sweep every building with an interior doorway again.
    for (let round = 0; round < 2 && placedCount < target; round++) {
      for (const b of rng.shuffle(withInterior)) {
        if (placedCount >= target) break;
        fill(b, 1);
      }
    }

    // Doors that start open: exterior doorways only (they are closed otherwise); all 29 official ones are exterior.
    const wantOpen = Math.min(plan.openDoors ?? 0, BALANCE.openDoors.max);
    if (wantOpen > 0) {
      const left = spots.filter((x) => !used.has(x) && x.kind === 'exterior');
      let placed = 0;
      while (left.length > 0 && placed < wantOpen) {
        const sp = rng.pick(left);
        left.splice(left.indexOf(sp), 1);
        if (tryPlace(sp, DOOR_TOKEN_DIST, TOKEN_NAMES_USED.doorOpen('Red'))) placed++;
      }
      for (let i = placed; i < wantOpen; i++) shortfalls.push('open door');
    }

    // Last resort: every interior doorway was crowded by another token (start zone, objective...): squeeze one in with the tight
    // clearance (as the coloured doors do) rather than leave a map that has interior doorways without any closed door.
    if (placedCount === 0) {
      for (const s of rng.shuffle(spots.filter((x) => x.kind === 'interior'))) {
        if (tryPlace(s, DOOR_TOKEN_DIST_TIGHT)) break;
      }
    }

    // Exterior doors are closed by default, so a map with no interior doorway legitimately has no Closed token.
    if (placedCount === 0 && spots.some((x) => x.kind === 'interior')) shortfalls.push('doors');
  }

  // --- Extras (own rng stream, after everything else so the placements above never shift) ------------------
  placeExtras();

  function placeExtras() {
    const xr = rng.fork('extras');
    const wants = (plan.noise ?? 0) + (plan.trapdoors ?? 0) + (plan.explorations ?? 0) + (plan.abominations ?? 0);
    if (wants === 0) return;
    const clear = (p: Pt, d: number) => tokens.every((t) => dist(t, p) >= (isDoor(t) ? Math.min(d, EXTRA_DOOR_DIST) : d));
    /** Street spot for an extra: anchors of `kinds` on approved tiles, asphalt non-junction cells elsewhere. */
    const streetFor = (kinds: AnchorKind[], minStart: number, minSpawn: number, dMin = MIN_DIST): Pt | null => {
      const anchors = anchorsOf(kinds);
      const annotated = new Set(anchors.map((a) => a.tile));
      const all: Pt[] = [...streets.filter((x) => x.asphalt && !x.junction && !annotated.has(x.tile)), ...anchors];
      const pool = xr.shuffle(all.filter((p) => clear(p, dMin)));
      const far = (p: Pt) => (!startSpot || zoneDist(p, startSpot) >= minStart) && nearestSpawn(p) >= minSpawn;
      return pool.find(far) ?? pool[0] ?? null;
    };
    for (let i = 0; i < (plan.noise ?? 0); i++) {
      const p = streetFor(['street-corner', 'street-mouth'], 3, 2);
      if (p) add(TOKEN_NAMES_USED.noise, p);
      else shortfalls.push('noise');
    }
    for (let i = 0; i < (plan.abominations ?? 0); i++) {
      const p = streetFor(['street-corner'], 4, 2, CAR_MIN_DIST * 0.75);
      if (p) add(TOKEN_NAMES_USED.abomination, p);
      else shortfalls.push('abomination');
    }
    for (let i = 0; i < (plan.trapdoors ?? 0); i++) {
      const p = streetFor(['street-corner'], 2, 1);
      if (p) add(TOKEN_NAMES_USED.trapdoor, p);
      else shortfalls.push('trapdoor');
    }
    for (let i = 0; i < (plan.explorations ?? 0); i++) {
      // A car at the building's edge keeps the usual token clearance (the car art is long).
      const awayFromCars = (x: Pt) => tokens.every((t) => !t.tokenName.startsWith('Car-') || dist(t, x) >= MIN_DIST);
      const pool = xr.shuffle(rooms.filter((x) => clear(x, ROOM_MIN_DIST) && awayFromCars(x))).sort((a, b) => load(a) - load(b));
      if (pool[0]) claim(TOKEN_NAMES_USED.exploration, pool[0]);
      else shortfalls.push('exploration');
    }
  }

  // Doors sit under every other token (higher order = drawn on top).
  const sorted = [...tokens.filter(isDoor), ...tokens.filter((t) => !isDoor(t))];
  sorted.forEach((t, i) => (t.order = i));

  return { tokens: sorted, shortfalls };
}

export function placeTokens(tiles: PlacedTile[], plan: TokenPlan, rng: Rng): PlacedToken[] {
  return placeTokensDetailed(tiles, plan, rng).tokens;
}

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GRID_SIZE } from '../data/mapGeometry';
import { TILE_ZONES } from '../data/tileZones';
import type { PlacedTile, PlacedToken } from '../data/types';
import { setAnnotationSource } from './annotations';
import { zoneAt } from './testSupport';
import { boardEdgeMouths, streetGraph } from './connections';
import { eligibleProceduralTiles, generateMap, rectangleShape } from './mapGenerator';
import { doorSpots } from './doorSpots';
import { createRng } from './rng';
import { shapesInRange, type BoardShape } from './shapes';
import { PLACEMENT_RULES } from './placementStats';
import { placeTokens, placeTokensDetailed, type TokenPlan } from './tokenPlacer';

const ALLOWED = eligibleProceduralTiles(['base', 'zc', 'fh', 'rio', 'pariz']);
const PLAN: TokenPlan = {
  spawns: 2,
  objectives: [
    { color: 'Red', count: 2 },
    { color: 'Blue', count: 1 },
  ],
  exit: true,
  crates: 1,
  cars: 2,
  doors: true,
};

/**
 * Run every invariant on BOTH paths: the legacy 3x3 fallback (no approved face) and the annotation path (the committed approved
 * faces; a map mixes annotated and plain tiles). Each hook decides per tile, so both must hold the same rules.
 */
const MODES = [
  { name: 'legacy 3x3 fallback', source: {} as Record<string, never> },
  { name: 'annotation path', source: null },
] as const;
const useMode = (m: (typeof MODES)[number]) => {
  beforeAll(() => setAnnotationSource(m.source));
  afterAll(() => setAnnotationSource(null));
};

/** What is at a world point: the annotated zone when its face is approved, otherwise the 3x3 cell. Null = a hole in the board. */
function cellAt(tiles: PlacedTile[], x: number, y: number) {
  const z = zoneAt(tiles, x, y);
  if (!z) return null;
  return { kind: z.room ? 'room' : z.kind === 'open' ? 'street' : z.kind, open: z.open };
}

function checkTokens(tiles: PlacedTile[], tokens: PlacedToken[], shape: BoardShape, shortfalls: string[]) {
  const count = (n: string) => tokens.filter((t) => t.tokenName === n).length;
  if (!shortfalls.includes('start zone')) expect(count('Survivor Starting Zone')).toBe(1);
  const cars = tokens.filter((t) => t.tokenName.startsWith('Car-'));
  const big = shape.cols >= 3 && shape.rows >= 3 && shape.tileCount >= 5;
  if (!big && shape.tileCount < 5) expect(cars).toHaveLength(0);
  expect(cars.length).toBeLessThanOrEqual(2);
  for (const a of tokens) {
    // Never in a hole of an irregular board.
    expect(cellAt(tiles, a.x, a.y), `${a.tokenName} at ${a.x},${a.y}`).not.toBeNull();
    for (const b of tokens) if (a !== b && !a.tokenName.startsWith('Door-') && !b.tokenName.startsWith('Door-')) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(36);
  }
  const g = streetGraph(tiles);
  const mouths = boardEdgeMouths(g);
  const atMouth = (t: PlacedToken) => mouths.some((m) => Math.hypot(m.x - t.x, m.y - t.y) < 1);
  const atEdge = tokens.filter((t) => t.tokenName.startsWith('Spawn-') || t.tokenName === 'Exit');
  // As many as there are mouths go to mouths.
  expect(atEdge.filter(atMouth).length).toBeGreaterThanOrEqual(Math.min(atEdge.length, mouths.length) - 1);
  for (const t of tokens.filter((x) => x.tokenName.startsWith('Objective-') || x.tokenName === 'Pimweapon Crate')) {
    const c = cellAt(tiles, t.x, t.y)!;
    expect(c.kind === 'room' || (c.kind === 'street' && c.open)).toBe(true);
  }
  // Cars park on street cells.
  for (const t of cars) {
    const c = cellAt(tiles, t.x, t.y)!;
    expect(c.kind).toBe('street');
  }
}

describe.each(MODES)('placeTokens ($name)', (mode) => {
  useMode(mode);
  const shapes: BoardShape[] = [
    rectangleShape(2, 2),
    rectangleShape(3, 3),
    ...shapesInRange({ minCols: 2, minRows: 2, maxCols: 4, maxRows: 4, kind: 'irregular' }).filter((_, i) => i % 6 === 0),
  ];

  it('follows the placement rules on rectangles and irregular / half-offset shapes', () => {
    let checked = 0;
    let carShort = 0;
    let carWanted = 0;
    for (const [si, shape] of shapes.entries()) {
      for (let seed = 0; seed < 6; seed++) {
        const rng = createRng(`t${si}-${seed}`);
        const tiles = generateMap({ shape, allowedTiles: ALLOWED, rng: rng.fork('map'), minMouths: 3 });
        if (!tiles) continue;
        checked++;
        const { tokens, shortfalls } = placeTokensDetailed(tiles, PLAN, rng.fork('tokens'));
        checkTokens(tiles, tokens, shape, shortfalls);
        if (shape.cols >= 3 && shape.rows >= 3 && shape.tileCount >= 5) {
          carWanted += 2;
          carShort += shortfalls.filter((s) => s === 'car').length;
        }
      }
    }
    expect(checked).toBeGreaterThan(shapes.length * 3);
    // Straight street cells are scarce on some maps, but cars should usually fit.
    expect(carShort / Math.max(1, carWanted)).toBeLessThan(0.4);
  });

  it('places exactly the requested counts on a plain 3x3', () => {
    let checked = 0;
    for (let seed = 0; seed < 40; seed++) {
      const rng = createRng(`p${seed}`);
      const tiles = generateMap({ cols: 3, rows: 3, allowedTiles: ALLOWED, rng: rng.fork('map'), minMouths: 3 });
      if (!tiles) continue;
      checked++;
      const tokens = placeTokens(tiles, PLAN, rng.fork('tokens'));
      const count = (n: string) => tokens.filter((t) => t.tokenName === n).length;
      expect(count('Survivor Starting Zone')).toBe(1);
      expect(count('Exit')).toBe(1);
      const spawns = tokens.filter((t) => t.tokenName.startsWith('Spawn-') && t.tokenName !== 'Spawn-StartingSpawn');
      expect(spawns.length).toBeGreaterThanOrEqual(1);
      expect(spawns.length).toBeLessThanOrEqual(2);
      expect(count('Spawn-StartingSpawn')).toBe(1);
      expect(count('Objective-Red')).toBe(2);
      expect(count('Objective-Blue')).toBe(1);
      expect(count('Pimweapon Crate')).toBe(1);
    }
    expect(checked).toBeGreaterThan(30);
  });

  it('omits exit when not requested', () => {
    const rng = createRng('noexit');
    const tiles = generateMap({ cols: 2, rows: 2, allowedTiles: ALLOWED, rng })!;
    const tokens = placeTokens(tiles, { ...PLAN, exit: false, cars: 0 }, rng.fork('t'));
    expect(tokens.some((t) => t.tokenName === 'Exit')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Statistics-driven rules
// ---------------------------------------------------------------------------
const ZONE = GRID_SIZE / 3;
const zd = (a: { x: number; y: number }, b: { x: number; y: number }) => (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) / ZONE;
const isDoor = (t: PlacedToken) => t.tokenName.startsWith('Door-');
const isSpawn = (t: PlacedToken) => t.tokenName.startsWith('Spawn-');

function build(seed: number, plan: TokenPlan, cols = 3, rows = 3) {
  const rng = createRng(`stat-${seed}`);
  const tiles = generateMap({ cols, rows, allowedTiles: ALLOWED, rng: rng.fork('map'), minMouths: 3 });
  if (!tiles) return null;
  const r = placeTokensDetailed(tiles, plan, rng.fork('tokens'));
  return { tiles, ...r };
}
const DOOR_PLAN: TokenPlan = { spawns: 2, objectives: [{ color: 'Red', count: 3 }], exit: true, crates: 1, cars: 0, doors: true };

describe.each(MODES)('placement statistics ($name)', (mode) => {
  useMode(mode);
  let runs: NonNullable<ReturnType<typeof build>>[] = [];
  beforeAll(() => {
    runs = Array.from({ length: 300 }, (_, i) => build(i, DOOR_PLAN, i % 2 ? 3 : 2, i % 3 === 0 ? 3 : 2)).filter((x) => x !== null);
  });

  it('puts the start zone on a street cell in >= 75% of maps, near a spawn in >= 90%', () => {
    expect(runs.length).toBeGreaterThan(250);
    let street = 0;
    let near = 0;
    for (const { tiles, tokens } of runs) {
      const start = tokens.find((t) => t.tokenName === 'Survivor Starting Zone')!;
      expect(tokens.filter((t) => t.tokenName === 'Survivor Starting Zone')).toHaveLength(1);
      if (cellAt(tiles, start.x, start.y)!.kind === 'street') street++;
      const d = Math.min(...tokens.filter(isSpawn).map((s) => zd(s, start)));
      if (d <= PLACEMENT_RULES.startZone.nearestSpawnDistance.max) near++;
    }
    expect(street / runs.length).toBeGreaterThanOrEqual(0.75);
    expect(near / runs.length).toBeGreaterThanOrEqual(0.9);
  });

  it('places one Spawn-StartingSpawn and never spawns on junctions or open ground', () => {
    for (const { tiles, tokens } of runs) {
      expect(tokens.filter((t) => t.tokenName === 'Spawn-StartingSpawn')).toHaveLength(1);
      const g = streetGraph(tiles);
      const mouths = boardEdgeMouths(g);
      for (const sp of tokens.filter(isSpawn)) {
        if (mouths.some((m) => Math.hypot(m.x - sp.x, m.y - sp.y) < 1)) continue;
        const cell = cellAt(tiles, sp.x, sp.y)!;
        expect(cell.kind).toBe('street');
        expect(cell.open).toBe(false);
        const c = g.cells.find((q) => Math.hypot(q.x - sp.x, q.y - sp.y) < 1)!;
        expect(g.adj[c.id].length).toBeLessThan(3);
      }
    }
  });

  it('exit presence matches the plan and never shares a spot with a spawn', () => {
    for (const { tokens } of runs) {
      const exits = tokens.filter((t) => t.tokenName === 'Exit');
      expect(exits.length).toBeLessThanOrEqual(1);
      for (const e of exits) for (const s of tokens.filter(isSpawn)) expect(Math.hypot(e.x - s.x, e.y - s.y)).toBeGreaterThan(30);
    }
    const noExit = build(1, { ...DOOR_PLAN, exit: false })!;
    expect(noExit.tokens.some((t) => t.tokenName === 'Exit')).toBe(false);
    expect(runs.filter((r) => r.tokens.some((t) => t.tokenName === 'Exit')).length).toBeGreaterThan(runs.length * 0.9);
  });

  it('places doors only on printed doorways (exterior or interior), facing a street or room cell, inside the board, without overlaps', () => {
    let withDoors = 0;
    let withInterior = 0;
    // Bar side per rotation (our art has the bar on the left at 0).
    const SIDE: Record<number, [number, number]> = { 0: [-1, 0], 90: [0, -1], 180: [1, 0], 270: [0, 1] };
    for (const { tiles, tokens } of runs) {
      const spots = doorSpots(tiles);
      const doors = tokens.filter(isDoor);
      if (spots.some((x) => x.kind === 'interior')) {
        withInterior++;
        if (doors.length > 0) withDoors++;
      }
      for (const d of doors) {
        expect(cellAt(tiles, d.x, d.y), 'door inside board').not.toBeNull();
        // The bar sits 11px from the centre toward the rotation's side: that point is the doorway on the wall line.
        const [sx, sy] = SIDE[d.rotation];
        const wx = d.x + sx * 11;
        const wy = d.y + sy * 11;
        expect(spots.some((s) => Math.hypot(s.x - wx, s.y - wy) < 0.5), `door at ${d.x},${d.y} rot ${d.rotation} is on a printed doorway`).toBe(true);
        // The far side of the doorway is a street or room cell on the board.
        const beyond = cellAt(tiles, wx + sx * 8, wy + sy * 8);
        expect(beyond, 'beyond the doorway is on the board').not.toBeNull();
        expect(['street', 'room']).toContain(beyond!.kind);

      }
      const keys = doors.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)}`);
      expect(new Set(keys).size).toBe(keys.length);
      for (const a of doors) for (const b of doors) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(20);
      // Doors are drawn under every other token (higher order = on top).
      const maxDoor = Math.max(-1, ...doors.map((d) => d.order));
      const minOther = Math.min(Infinity, ...tokens.filter((t) => !isDoor(t)).map((t) => t.order));
      expect(maxDoor).toBeLessThan(minOther);
    }
    // Neutral Closed-door tokens need an interior doorway, so the share is measured over the maps that have one.
    expect(withInterior / runs.length).toBeGreaterThan(0.8);
    expect(withDoors / withInterior).toBeGreaterThan(0.95);
  });

  it('door invariants over many seeds: neutral Closed only on interior doorways, Open only on exterior ones, seam doorways are interior', { timeout: 120000 }, () => {
    const barSide: Record<number, [number, number]> = { 0: [-1, 0], 90: [0, -1], 180: [1, 0], 270: [0, 1] };
    let closed = 0;
    let open = 0;
    let coloured = 0;
    let colouredExt = 0;
    let seam = 0;
    for (let seed = 0; seed < 150; seed++) {
      const rng = createRng(`inv-${seed}`);
      const tiles = generateMap({ cols: 3, rows: 3, allowedTiles: ALLOWED, rng: rng.fork('map'), minMouths: 2 });
      if (!tiles) continue;
      const plan: TokenPlan = { ...PLAN, doorColors: seed % 3 === 0 ? ['Blue'] : seed % 3 === 1 ? ['Green'] : [], openDoors: seed % 2 ? 2 : 0 };
      const spots = doorSpots(tiles);
      const tokens = placeTokens(tiles, plan, rng.fork('tokens'));
      // Seam doorways (the neighbouring tile has a room right behind the wall) are interior, never exterior.
      for (const s of spots) {
        const [dx, dy] = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] }[s.wall];
        const beyond = cellAt(tiles, s.x + dx * 8, s.y + dy * 8);
        expect(beyond, 'doorway faces a tile').not.toBeNull();
        expect(s.kind, `doorway at ${s.x},${s.y} faces ${beyond!.kind}`).toBe(beyond!.kind === 'room' ? 'interior' : 'exterior');
        const own = spots.length && tiles.find((t) => s.x / GRID_SIZE >= t.gridX && s.x / GRID_SIZE <= t.gridX + 1 && s.y / GRID_SIZE >= t.gridY && s.y / GRID_SIZE <= t.gridY + 1);
        if (own && (s.x % GRID_SIZE < 0.5 || s.x % GRID_SIZE > GRID_SIZE - 0.5 || s.y % GRID_SIZE < 0.5 || s.y % GRID_SIZE > GRID_SIZE - 0.5) && beyond!.kind === 'room') seam++;
      }
      for (const d of tokens.filter(isDoor)) {
        const [sx, sy] = barSide[d.rotation];
        const spot = spots.find((s) => Math.hypot(s.x - (d.x + sx * 11), s.y - (d.y + sy * 11)) < 0.5)!;
        expect(spot, 'door token on a doorway').toBeTruthy();
        if (d.tokenName === 'Door-Closed-Red') {
          expect(spot.kind, 'neutral Closed-door token only on an interior doorway').toBe('interior');
          closed++;
        } else if (d.tokenName.startsWith('Door-Open')) {
          expect(spot.kind, 'Open-door token only on an exterior doorway').toBe('exterior');
          open++;
        } else {
          coloured++;
          if (spot.kind === 'exterior') colouredExt++;
        }
      }
    }
    expect(closed).toBeGreaterThan(50);
    expect(open).toBeGreaterThan(20);
    expect(coloured).toBeGreaterThan(30);
    expect(seam, 'some seam room|room doorways were exercised').toBeGreaterThan(0);
    // Key doors prefer building entrances (79% of the official ones).
    expect(colouredExt / coloured).toBeGreaterThan(0.5);
  });

  it('places interior doors, also on Fort Hendrix and Rio/PariZ maps', () => {
    const num = (n: string) => parseInt(n);
    const pick = (nums: number[]) => Object.keys(TILE_ZONES).filter((n) => nums.includes(num(n)));
    const sets = { fh: pick([16, 17, 18, 19, 20, 21]), rio: pick([22, 23, 24, 25, 26, 27, 28]), pariz: pick([29, 30, 31, 32, 33, 34, 35]) };
    let street = 0;
    let room = 0;
    for (const [k, allowed] of Object.entries(sets)) {
      let withDoors = 0;
      for (let i = 0; i < 100; i++) {
        const rng = createRng(`set-${k}-${i}`);
        const tiles = generateMap({ cols: 3, rows: 3, allowedTiles: allowed, rng: rng.fork('map'), minMouths: 2 }) ?? generateMap({ cols: 2, rows: 2, allowedTiles: allowed, rng: rng.fork('map2'), minMouths: 1 });
        if (!tiles) continue;
        const spots = doorSpots(tiles);
        const doors = placeTokensDetailed(tiles, DOOR_PLAN, rng.fork('tokens')).tokens.filter(isDoor);
        if (doors.length > 0) withDoors++;
        const SIDE: Record<number, [number, number]> = { 0: [-11, 0], 90: [0, -11], 180: [11, 0], 270: [0, 11] };
        for (const d of doors) {
          const s = spots.find((q) => Math.hypot(q.x - (d.x + SIDE[d.rotation][0]), q.y - (d.y + SIDE[d.rotation][1])) < 0.5);
          expect(s, `${k} door on a usable doorway`).toBeTruthy();
          if (s!.kind === 'exterior') street++;
          else room++;
        }
      }
      // Measured over 100 maps: fh 55, rio 18, pariz 17 (those arts have few interior doorways; before the exterior/interior
      // rule, which allowed neutral Closed tokens on exterior doorways too: 100 / 69 / 71).
      expect(withDoors, k).toBeGreaterThan(k === 'fh' ? 35 : 8);
    }
    // Neutral Closed tokens are interior only, so exterior ones can only be coloured (none here).
    expect(street).toBe(0);
    expect(room).toBeGreaterThan(0);
  });

  it('places no doors when doors are off', () => {
    for (let i = 0; i < 20; i++) {
      const r = build(i, { ...DOOR_PLAN, doors: false })!;
      expect(r.tokens.some(isDoor)).toBe(false);
    }
  });

  it('places the requested coloured door and nothing else coloured', () => {
    let blue = 0;
    for (let i = 0; i < 40; i++) {
      const r = build(i, { ...DOOR_PLAN, doorColors: ['Blue'] })!;
      const names = r.tokens.filter(isDoor).map((t) => t.tokenName);
      if (names.includes('Door-Closed-Blue')) blue++;
      expect(names.filter((n) => n === 'Door-Closed-Blue').length).toBeLessThanOrEqual(1);
      expect(names.some((n) => n === 'Door-Closed-Green')).toBe(false);
    }
    expect(blue).toBeGreaterThan(30);
  });

  it('is deterministic for the same seed', () => {
    const strip = (r: ReturnType<typeof build>) => r!.tokens.map((t) => `${t.tokenName}@${t.x},${t.y},${t.rotation},${t.order}`);
    expect(strip(build(7, DOOR_PLAN))).toEqual(strip(build(7, DOOR_PLAN)));
  });
});

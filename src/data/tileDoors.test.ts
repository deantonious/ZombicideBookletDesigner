import { describe, expect, it } from 'vitest';
import { TILE_DOORS, rotatedDoorSpots } from './tileDoors';
import { LIBRARY_ONLY_TILES, TILE_ZONES, rotatedCells } from './tileZones';
import type { TileRotation } from './types';

const ROTATIONS: TileRotation[] = [0, 90, 180, 270];
const DIR = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] } as const;
const cellAt = (name: string, fx: number, fy: number) => {
  if (fx < 0 || fy < 0 || fx >= 1 || fy >= 1) return null;
  return rotatedCells(name, 0)[Math.floor(fy * 3)][Math.floor(fx * 3)];
};

describe('TILE_DOORS data', () => {
  it('only describes known faces and has a good number of doorways', () => {
    for (const name of Object.keys(TILE_DOORS)) expect(TILE_ZONES[name], name).toBeTruthy();
    const total = Object.values(TILE_DOORS).reduce((a, l) => a + l.length, 0);
    expect(total).toBeGreaterThan(190);
    const street = Object.values(TILE_DOORS).flat().filter((d) => d.to === 'street').length;
    expect(street).toBeGreaterThan(90);
    expect(total - street).toBeGreaterThan(70); // room|room doorways are annotated too
    expect(Object.keys(TILE_DOORS).filter((n) => parseInt(n) >= 22).length).toBeGreaterThan(5);
  });

  it('has no duplicate or overlapping doorways on a face', () => {
    for (const [name, list] of Object.entries(TILE_DOORS)) {
      list.forEach((a, i) => list.slice(i + 1).forEach((b) => expect(Math.hypot(a.fx - b.fx, a.fy - b.fy), `${name} ${a.fx},${a.fy} vs ${b.fx},${b.fy}`).toBeGreaterThan(0.03)));
    }
  });

  it('keeps every doorway on the tile and next to its room, with a street (or the tile border) outside', () => {
    for (const [name, list] of Object.entries(TILE_DOORS)) {
      for (const d of list) {
        const tag = `${name} ${d.fx},${d.fy} ${d.wall}`;
        expect(d.fx >= 0 && d.fx <= 1 && d.fy >= 0 && d.fy <= 1, tag).toBe(true);
        const room = rotatedCells(name, 0)[d.room[0]][d.room[1]];
        expect(room.kind, `${tag}: room cell is a room`).toBe('room');
        const [dx, dy] = DIR[d.wall];
        const out = cellAt(name, d.fx + dx * 0.06, d.fy + dy * 0.06);
        if (out === null) {
          expect(d.edge, `${tag}: border doorway is flagged edge`).toBe(true);
        } else if (d.to === 'street') {
          expect(out.kind, `${tag}: outside is street`).toBe('street');
        } else {
          expect(out.kind, `${tag}: outside is a room`).toBe('room');
        }
      }
    }
  });

  it('rotates clockwise like rotatedCells', () => {
    for (const [name, list] of Object.entries(TILE_DOORS)) {
      for (const rot of ROTATIONS) {
        const rd = rotatedDoorSpots(name, rot);
        expect(rd).toHaveLength(list.length);
        const grid = rotatedCells(name, rot);
        for (const d of rd) {
          expect(d.fx >= -1e-9 && d.fx <= 1 + 1e-9 && d.fy >= -1e-9 && d.fy <= 1 + 1e-9).toBe(true);
          expect(grid[d.room[0]][d.room[1]].kind).toBe('room');
        }
      }
    }
    // A doorway on the top wall moves to the right wall after one clockwise quarter turn.
    const d0 = TILE_DOORS['1R'].find((d) => d.wall === 'top')!;
    const d1 = rotatedDoorSpots('1R', 90).find((d) => d.wall === 'right' && Math.abs(d.fx - (1 - d0.fy)) < 1e-9)!;
    expect(d1.fy).toBeCloseTo(d0.fx);
  });
});

// Official detections (scripts/missions/tokens): every closed door must coincide with a doorway.
type Det = { tokenName: string; rotation: number; tile: { tileName: string; rotation: number }; local: { fx: number; fy: number } };
const files = import.meta.glob('/scripts/missions/tokens/*.json', { eager: true, import: 'default' }) as Record<string, Det[]>;
// Template frame: rotation 0 has the bar to the south, rotating clockwise.
const OUT: Record<number, [number, number]> = { 0: [0, 1], 90: [-1, 0], 180: [0, -1], 270: [1, 0] };
/** Rotate a vector by -rot degrees clockwise (screen coordinates, y down). */
function unrotate(v: [number, number], rot: number): [number, number] {
  let [x, y] = v;
  for (let i = 0; i < (rot / 90) % 4; i++) [x, y] = [y, -x];
  return [x, y];
}
/** Detected doors that do not match an annotated doorway (documented known mismatches), as `<tile>@fx,fy`. */
const EXCEPTIONS = new Set<string>([
  // open-door detections (kvm-06 / wm-03) that sit on a street-side wall with no annotated doorway on that face;
  // the printed tokens are real, the face annotation (or the detected tile rotation) is the uncertain part
  '3R@0.497,0.275',
  '3R@0.505,0.263', // kvm-07 (same wall; that map is the irregular one)
  '9V@0.451,0.943',
  // kvmgn-3d / kvmgn-3f open doors (checked on tokens-debug.png: real printed tokens on room walls the face annotation lacks)
  '9R@0.712,0.492',
  '5R@0.487,0.272',
  '1V@0.492,0.275',
  '5R@0.274,0.496',
]);

describe('official door detections vs TILE_DOORS', () => {
  const doors: { mission: string; d: Det }[] = [];
  for (const [path, list] of Object.entries(files)) for (const d of list) if (d.tokenName.startsWith('Door-')) doors.push({ mission: path.split('/').pop()!, d });

  it('finds the detections', () => {
    expect(doors.length).toBeGreaterThan(100);
  });

  it('every detected door sits within 0.12 tile of an annotated doorway of its face (bar or body side)', () => {
    const misses: string[] = [];
    for (const { mission, d } of doors) {
      if (!TILE_ZONES[d.tile.tileName] || LIBRARY_ONLY_TILES.has(d.tile.tileName)) continue; // (Squid Game faces have no door annotations) // detections on tiles outside the catalog (Into the Shadows F*, 36V-39V)
      const [ox, oy] = unrotate(OUT[Math.round(d.rotation) % 360], d.tile.rotation);
      const bar = { x: d.local.fx + ox * 0.086, y: d.local.fy + oy * 0.086 };
      const list = TILE_DOORS[d.tile.tileName] ?? [];
      const ok = list.some((s) => Math.hypot(s.fx - bar.x, s.fy - bar.y) <= 0.12 || Math.hypot(s.fx - d.local.fx, s.fy - d.local.fy) <= 0.12);
      if (!ok && !EXCEPTIONS.has(`${d.tile.tileName}@${d.local.fx},${d.local.fy}`)) misses.push(`${mission} ${d.tile.tileName} (${d.local.fx},${d.local.fy}) bar ${bar.x.toFixed(2)},${bar.y.toFixed(2)}`);
    }
    expect(misses).toEqual([]);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import type { FaceAnnotation } from '../data/tileAnnotations/types';
import type { PlacedTile } from '../data/types';
import { setAnnotationSource } from './annotations';
import { doorSpots, type WorldDoorSpot } from './doorSpots';
import { GRID_SIZE } from '../data/mapGeometry';

const files = import.meta.glob<FaceAnnotation>('../../scripts/tiles/proposals/*.json', { eager: true, import: 'default' });
const face6R = Object.entries(files).find(([p]) => p.endsWith('/6R.json'))![1];

/** The spot of tile `a`'s top-border doorway (door-1, centre of the top edge), if any. */
const seamOf = (spots: WorldDoorSpot[]): WorldDoorSpot | undefined => spots.find((s) => s.tile === 0 && Math.abs(s.x - 0.5 * GRID_SIZE) < 2 && Math.abs(s.y) < 2);

const tile = (id: string, gridX: number, gridY: number, rotation: 0 | 90 | 180 | 270): PlacedTile => ({ id, tileName: '6R', gridX, gridY, rotation });

/**
 * 6R: the centre room (room-A) has a doorway on the top tile border. Seam doorways are interior (join rule): they need a
 * building room right behind the wall on the neighbouring tile; the board edge or a street there means no door at all.
 */
describe('seam (tile-border) doorways in doorSpots', () => {
  afterEach(() => setAnnotationSource(null));

  it('the proposal marks the top-border doorway of 6R as interior', () => {
    const d = face6R.doorways.find((x) => x.zones[1] === null)!;
    expect(d.kind).toBe('interior');
  });

  it('is an interior door spot when the neighbour has a room behind it', () => {
    setAnnotationSource({ '6R': { ...face6R, status: 'approved' } });
    // 6R turned 180 degrees above: its room-A sits at its bottom, right against our top wall.
    const seam = seamOf(doorSpots([tile('a', 0, 0, 0), tile('b', 0, -1, 180)]));
    expect(seam?.kind).toBe('interior');
    expect(seam?.wall).toBe('top');
  });

  it('is dropped at the board edge and when the neighbour shows a street there (never exterior, never a token spot)', () => {
    setAnnotationSource({ '6R': { ...face6R, status: 'approved' } });
    expect(seamOf(doorSpots([tile('a', 0, 0, 0)]))).toBeUndefined();
    expect(seamOf(doorSpots([tile('a', 0, 0, 0), tile('b', 0, -1, 0)]))).toBeUndefined(); // the neighbour's street end faces our room wall
  });
});

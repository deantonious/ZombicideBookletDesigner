import { afterEach, describe, expect, it } from 'vitest';
import { TILE_ANNOTATIONS } from '../tileAnnotations.generated';
import { isKnownFace } from './catalog';
import { approvedAnnotation, setAnnotationSource } from '../../generator/annotations';
import { doorSpots } from '../../generator/doorSpots';
import { createRng } from '../../generator/rng';
import { placeTokens } from '../../generator/tokenPlacer';
import { buildAnnotations, renderGenerated, resolveFace } from './build';
import type { FaceAnnotation, FaceReview } from './types';
import { validateFace } from './validate';

const files = import.meta.glob<FaceAnnotation>('../../../scripts/tiles/proposals/*.json', { eager: true, import: 'default' });
const proposals: Record<string, FaceAnnotation> = {};
for (const [p, a] of Object.entries(files)) {
  const id = p.replace(/^.*\/(.+)\.json$/, '$1');
  if (!id.includes('-')) proposals[id] = a; // 2E faces only; other games have their own proposals
}
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

describe('validateFace', () => {
  it('accepts every seeded proposal (no errors)', () => {
    expect(Object.keys(proposals).filter(() => true)).toHaveLength(78);
    for (const [face, ann] of Object.entries(proposals)) {
      const r = validateFace(ann);
      expect(r.errors, face).toEqual([]);
      expect(ann.status).toBe('proposed');
    }
  });

  it('flags the documented defects', () => {
    const base = proposals['9R'];
    const msgs = (f: FaceAnnotation) => validateFace(f).errors.map((e) => e.message).join('|');
    let f = clone(base);
    f.zones[0].poly = [[0, 0], [1, 1], [1, 0], [0, 1]]; // bow tie
    expect(msgs(f)).toMatch(/self-intersecting/);
    f = clone(base);
    f.zones[0].poly[0] = [-0.2, 0.3];
    expect(msgs(f)).toMatch(/\[0,1\]/);
    f = clone(base);
    f.zones.pop();
    expect(msgs(f)).toMatch(/uncovered/);
    f = clone(base);
    f.zones.push({ ...clone(f.zones[1]), id: 'dup' });
    expect(msgs(f)).toMatch(/overlap/);
    f = clone(base);
    f.doorways[0].a = [0.5, 0.5];
    f.doorways[0].b = [0.55, 0.5];
    expect(msgs(f)).toMatch(/boundary/);
    f = clone(base);
    f.anchors[0].at = [0.5, 0.5]; // street-mouth in the middle of the building
    expect(msgs(f)).toMatch(/not inside its zone|tile border/);
    f = clone(base);
    f.edges.top[0].to = 0.9;
    expect(msgs(f)).toMatch(/edge top/);
    f = clone(base);
    f.edges.left = [];
    expect(msgs(f)).toMatch(/edge left/);
  });

  it('accepts a corridor zone: no building, room doorways, no searchable anchors', () => {
    const f: FaceAnnotation = {
      schemaVersion: 1, face: 'scifi-base-1A', status: 'proposed', revision: 1, confidence: 'low', notes: '',
      zones: [
        { id: 'room1', kind: 'room', building: 'b1', poly: [[0, 0], [0.5, 0], [0.5, 1], [0, 1]] },
        { id: 'corr1', kind: 'corridor', poly: [[0.5, 0], [1, 0], [1, 1], [0.5, 1]] },
      ],
      doorways: [{ id: 'd1', a: [0.5, 0.4], b: [0.5, 0.5], zones: ['room1', 'corr1'], kind: 'interior' }],
      walls: [],
      anchors: [{ id: 'a1', kind: 'start', at: [0.8, 0.5], zone: 'corr1' }, { id: 'a2', kind: 'objective', at: [0.8, 0.2], zone: 'corr1' }],
      edges: {
        top: [{ from: 0, to: 0.5, kind: 'room' }, { from: 0.5, to: 1, kind: 'corridor' }],
        bottom: [{ from: 0, to: 0.5, kind: 'room' }, { from: 0.5, to: 1, kind: 'corridor' }],
        left: [{ from: 0, to: 1, kind: 'room' }],
        right: [{ from: 0, to: 1, kind: 'corridor' }],
      },
    };
    const r = validateFace(f);
    expect(r.errors).toEqual([]);
    expect(r.warnings.map((w) => w.message).join('|')).toMatch(/objective anchor in a corridor/);
    expect(r.warnings.map((w) => w.message).join('|')).not.toMatch(/doorway kind|building id/);
  });
});

describe('buildAnnotations', () => {
  const approvedReview = (face: string): FaceReview => ({
    schema: 'tile-review/1',
    face,
    proposalRevision: proposals[face].revision,
    reviewedAt: '2026-01-01T00:00:00Z',
    status: 'approved',
    comment: '',
    items: [],
    annotation: { ...clone(proposals[face]), status: 'approved' },
  });

  it('includes only approved faces by default and everything with includeProposed', () => {
    const none = buildAnnotations(proposals, {});
    expect(Object.keys(none.faces)).toHaveLength(0);
    expect(none.skipped).toHaveLength(78);
    const one = buildAnnotations(proposals, { '3R': approvedReview('3R') });
    expect(Object.keys(one.faces)).toEqual(['3R']);
    expect(Object.keys(buildAnnotations(proposals, {}, { includeProposed: true }).faces)).toHaveLength(78);
  });

  it('prefers the review annotation, but a newer proposal revision wins again as proposed', () => {
    const rev = approvedReview('3R');
    expect(resolveFace(proposals['3R'], rev)?.status).toBe('approved');
    const revised = { ...clone(proposals['3R']), revision: proposals['3R'].revision + 1 };
    expect(resolveFace(revised, rev)?.status).toBe('proposed');
  });

  it('reports invalid approved faces and leaves them out', () => {
    const rev = approvedReview('3R');
    rev.annotation.zones.pop();
    const r = buildAnnotations(proposals, { '3R': rev });
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.faces['3R']).toBeUndefined();
  });

  it('renders a module exporting TILE_ANNOTATIONS', () => {
    const text = renderGenerated({ '9R': proposals['9R'] }, false);
    expect(text).toContain('export const TILE_ANNOTATIONS');
    expect(text).toContain('"9R"');
  });
});

describe('generator adapter', () => {
  afterEach(() => setAnnotationSource(null));
  const tiles = [{ id: 'a', tileName: '9R', gridX: 0, gridY: 0, rotation: 0 as const }];

  it('the committed generated module only holds approved, valid, catalogued faces (and the adapter exposes exactly those)', () => {
    const ids = Object.keys(TILE_ANNOTATIONS);
    for (const id of ids) {
      const f = TILE_ANNOTATIONS[id];
      expect(f.face, id).toBe(id);
      expect(f.status, id).toBe('approved');
      expect(isKnownFace(id), id).toBe(true);
      expect(validateFace(f).errors, id).toEqual([]);
      expect(approvedAnnotation(id), id).toBe(f);
    }
    // A face that is not in the module has no annotation: the generator falls back to the 3x3 data for it.
    expect(approvedAnnotation('not-a-face')).toBeUndefined();
    setAnnotationSource({});
    expect(ids.some((id) => approvedAnnotation(id) !== undefined)).toBe(false);
  });

  it('uses annotated doorways and anchors once a face is approved', () => {
    setAnnotationSource({}); // explicit legacy 3x3 path, whatever the committed module holds
    const before = doorSpots(tiles as never).length;
    setAnnotationSource({ '9R': proposals['9R'] });
    const spots = doorSpots(tiles as never);
    expect(spots.length).toBeGreaterThan(0);
    expect(before).toBeGreaterThan(0);
    const tokens = placeTokens(
      tiles as never,
      { spawns: 0, objectives: [{ color: 'Red', count: 1 }], exit: false, crates: 0, cars: 0, doors: false },
      createRng('x'),
    );
    const obj = tokens.find((t) => t.tokenName === 'Objective-Red')!;
    const anchor = proposals['9R'].anchors.find((a) => a.kind === 'objective')!;
    expect(obj.x / 128).toBeCloseTo(anchor.at[0], 1); 
  });
});

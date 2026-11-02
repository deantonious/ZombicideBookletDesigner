import { describe, expect, it } from 'vitest';
import { GENERATED_TILES } from '../gameManifest.generated';
import { buildAnnotations, renderGenerated } from './build';
import { FACE_ID_RE, TILE_CATALOG, isKnownFace } from './catalog';
import { aspectOf } from './geometry';
import { emptyEdges } from './types';
import type { FaceAnnotation, FaceReview } from './types';
import { validateFace } from './validate';

/** A whole-tile street face for any id, optionally non-square. */
function wholeStreet(face: string, size?: { w: number; h: number }): FaceAnnotation {
  const edges = emptyEdges();
  for (const e of ['top', 'right', 'bottom', 'left'] as const) edges[e] = [{ from: 0, to: 1, kind: 'street' }];
  return {
    schemaVersion: 1,
    face,
    status: 'approved',
    revision: 1,
    confidence: 'medium',
    notes: 'test',
    ...(size ? { size } : {}),
    zones: [{ id: 'z1', kind: 'street', poly: [[0, 0], [1, 0], [1, 1], [0, 1]] }],
    doorways: [],
    walls: [],
    anchors: [{ id: 'a1', kind: 'street-corner', at: [0.5, 0.5], zone: 'z1' }],
    edges,
  };
}

describe('tile catalog', () => {
  it('covers 2E (78) plus every generated tile, all matching the face id shape', () => {
    expect(TILE_CATALOG).toHaveLength(78 + GENERATED_TILES.length);
    expect(GENERATED_TILES.length).toBe(212);
    for (const f of TILE_CATALOG) expect(FACE_ID_RE.test(f.id), f.id).toBe(true);
    expect(isKnownFace('9R')).toBe(true);
    expect(isKnownFace('classic-base-2C')).toBe(true);
    expect(isKnownFace('../9R')).toBe(false);
    expect(isKnownFace('36R')).toBe(false);
  });
});

describe('non-square faces and non-2E ids', () => {
  it('aspectOf defaults to square', () => {
    expect(aspectOf({})).toBe(1);
    expect(aspectOf({ size: { w: 1000, h: 250 } })).toBe(4);
  });

  it('validates a narrow classic face and rejects a bad size', () => {
    const f = wholeStreet('classic-base-2C', { w: 300, h: 900 });
    expect(validateFace(f).errors).toEqual([]);
    const bad = { ...f, size: { w: 0, h: 10 } };
    expect(validateFace(bad).errors.map((e) => e.message).join('|')).toMatch(/size/);
    expect(validateFace({ ...f, face: 'not a face' }).errors.length).toBeGreaterThan(0);
  });

  it('builds approved non-2E faces under their ids and skips unannotated ones', () => {
    const empty: FaceAnnotation = { ...wholeStreet('fantasy-black-plague-5V'), status: 'unannotated', revision: 0, zones: [], anchors: [], edges: emptyEdges() };
    const review: FaceReview = {
      schema: 'tile-review/1',
      face: 'classic-base-2C',
      proposalRevision: 0,
      reviewedAt: '2026-01-01T00:00:00.000Z',
      status: 'approved',
      comment: '',
      items: [],
      annotation: wholeStreet('classic-base-2C', { w: 300, h: 900 }),
    };
    const r = buildAnnotations({ 'fantasy-black-plague-5V': empty, 'classic-base-2C': { ...empty, face: 'classic-base-2C' } }, { 'classic-base-2C': review });
    expect(r.errors).toEqual([]);
    expect(Object.keys(r.faces)).toEqual(['classic-base-2C']);
    expect(r.faces['classic-base-2C'].size).toEqual({ w: 300, h: 900 });
    expect(r.skipped.map((s) => s.face)).toEqual(['fantasy-black-plague-5V']);
    expect(renderGenerated(r.faces, false)).toContain('"classic-base-2C"');
  });
});

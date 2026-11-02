import { describe, expect, it } from 'vitest';
import { resolveFace } from './build';
import { deriveDoorwayKind, normalizeDoorwayKind, normalizeFace, normalizeReview } from './doorways';
import type { Doorway, FaceAnnotation, FaceReview, ZoneKind } from './types';
import { validateFace } from './validate';

/**
 * Doorway kinds: `exterior` = building <-> outside (closed by default), `interior` = both sides indoor (open by default).
 * Legacy files say `street` / `room`.
 */
const files = import.meta.glob<FaceAnnotation>('../../../scripts/tiles/proposals/*.json', { eager: true, import: 'default' });

const edges = (k: ZoneKind) => ({
  top: [{ from: 0, to: 1, kind: k }],
  right: [{ from: 0, to: 1, kind: k }],
  bottom: [{ from: 0, to: 1, kind: k }],
  left: [{ from: 0, to: 1, kind: k }],
});

/** Left half = zone `a`, right half = zone `b`; one doorway on the shared boundary x = 0.5. */
function face(a: ZoneKind, b: ZoneKind, kind: unknown, second: string | null = 'zb'): FaceAnnotation {
  return {
    schemaVersion: 1,
    face: '9R',
    status: 'proposed',
    revision: 1,
    confidence: 'low',
    notes: '',
    zones: [
      { id: 'za', kind: a, ...(a === 'room' ? { building: 'b1' } : {}), poly: [[0, 0], [0.5, 0], [0.5, 1], [0, 1]] },
      { id: 'zb', kind: b, ...(b === 'room' ? { building: 'b2' } : {}), poly: [[0.5, 0], [1, 0], [1, 1], [0.5, 1]] },
    ],
    doorways: [{ id: 'd1', a: [0.5, 0.4], b: [0.5, 0.5], zones: ['za', second], kind: kind as Doorway['kind'] }],
    walls: [],
    anchors: [],
    edges: edges(a === 'room' || a === 'corridor' ? 'room' : 'street'),
  };
}
const errs = (f: FaceAnnotation) => validateFace(f).errors.map((e) => e.message).join('|');

describe('doorway kind derivation', () => {
  it('exactly one indoor side = exterior, both indoor = interior, none = invalid', () => {
    expect(deriveDoorwayKind('room', 'street')).toEqual({ kind: 'exterior', seam: false });
    expect(deriveDoorwayKind('street', 'room').kind).toBe('exterior');
    expect(deriveDoorwayKind('room', 'open').kind).toBe('exterior');
    expect(deriveDoorwayKind('corridor', 'street').kind).toBe('exterior');
    expect(deriveDoorwayKind('room', 'room').kind).toBe('interior');
    expect(deriveDoorwayKind('room', 'corridor').kind).toBe('interior');
    expect(deriveDoorwayKind('corridor', 'corridor').kind).toBe('interior');
    expect(deriveDoorwayKind('street', 'open').kind).toBeNull();
    expect(deriveDoorwayKind('street', 'street').kind).toBeNull();
    expect(deriveDoorwayKind('blocked', 'street').kind).toBeNull();
  });
  it('a tile-border (seam) doorway on an indoor zone is interior: a building side on a tile edge only faces another building', () => {
    expect(deriveDoorwayKind('room', null)).toEqual({ kind: 'interior', seam: true });
    expect(deriveDoorwayKind('corridor', null).kind).toBe('interior');
    expect(deriveDoorwayKind('street', null).kind).toBeNull();
    expect(deriveDoorwayKind('open', null).kind).toBeNull();
  });
  it('reads the legacy values: street = exterior, room = interior', () => {
    expect(normalizeDoorwayKind('street')).toBe('exterior');
    expect(normalizeDoorwayKind('room')).toBe('interior');
    expect(normalizeDoorwayKind('exterior')).toBe('exterior');
    expect(normalizeDoorwayKind('interior')).toBe('interior');
    expect(normalizeDoorwayKind('nonsense')).toBeUndefined();
  });
});

describe('doorway kind validation', () => {
  it('accepts the derived kind and (as legacy) the old names', () => {
    expect(errs(face('room', 'street', 'exterior'))).toBe('');
    expect(errs(face('room', 'room', 'interior'))).toBe('');
    expect(errs(face('room', 'street', 'street'))).toBe('');
    expect(errs(face('room', 'room', 'room'))).toBe('');
  });
  it('rejects a kind that disagrees with the zones', () => {
    expect(errs(face('room', 'street', 'interior'))).toMatch(/doorway kind "interior" but the zones are room\|street/);
    expect(errs(face('room', 'room', 'exterior'))).toMatch(/doorway kind "exterior" but the zones are room\|room/);
    expect(errs(face('room', 'street', 'room'))).toMatch(/expected exterior/);
  });
  it('rejects an outside-to-outside doorway', () => {
    expect(errs(face('street', 'open', 'exterior'))).toMatch(/two outside zones/);
  });
  it('rejects an unknown kind', () => {
    expect(errs(face('room', 'street', 'wide'))).toMatch(/expected exterior or interior/);
  });
  it('tile-border doorway: interior is the derived kind (no issue); exterior is a manual override and only a warning', () => {
    const f = face('room', 'street', 'interior', null);
    f.doorways[0].a = [0, 0.4];
    f.doorways[0].b = [0, 0.5];
    expect(errs(f)).toBe('');
    expect(validateFace(f).warnings.filter((x) => x.item === 'd1')).toHaveLength(0);
    f.doorways[0].kind = 'exterior';
    const v = validateFace(f);
    expect(v.errors).toHaveLength(0);
    expect(v.warnings.filter((x) => x.item === 'd1').map((x) => x.message).join('|')).toMatch(/overrides the derived "interior"/);
  });
  it('an internal doorway that contradicts its zones stays an error (no override), also on a tile-border-adjacent zone', () => {
    expect(errs(face('room', 'room', 'exterior'))).toMatch(/expected interior/);
    expect(errs(face('room', 'street', 'interior'))).toMatch(/expected exterior/);
  });
  it('a border doorway on an outside zone is an error (a street-to-tile-edge door is meaningless)', () => {
    const f = face('street', 'street', 'exterior', null);
    f.doorways[0].a = [0, 0.4];
    f.doorways[0].b = [0, 0.5];
    expect(errs(f)).toMatch(/meaningless/);
  });
});

describe('migration and transparent reading of old files', () => {
  const all = Object.values(files);
  it('all proposals are migrated: no legacy kind left, every kind equals the derived one', () => {
    let n = 0;
    let border = 0;
    for (const f of all) {
      const zk = new Map(f.zones.map((z) => [z.id, z.kind]));
      for (const d of f.doorways) {
        n++;
        expect(['exterior', 'interior'], `${f.face} ${d.id}`).toContain(d.kind);
        // Internal doorways and seam (tile-border) doorways alike: the stored kind is the derived one (border indoor = interior).
        expect(deriveDoorwayKind(zk.get(d.zones[0])!, d.zones[1] === null ? null : zk.get(d.zones[1])!).kind, `${f.face} ${d.id}`).toBe(d.kind);
        if (d.zones[1] === null) {
          border++;
          expect(d.kind, `${f.face} ${d.id}: a seam doorway is interior`).toBe('interior');
        }
      }
    }
    // Border-doorway migration: the 61 doorways that used to be exterior on 23 faces are interior now; none is left exterior (asserted
    // above). The total keeps growing with every review folded into the proposals, so no magic count: just that some exist.
    expect(border).toBeGreaterThan(0);
    expect(n).toBeGreaterThan(500);
    expect(all).toHaveLength(290);
  });
  it('normalizeFace / resolveFace turn a legacy face or review into the new kinds without mutating it', () => {
    const legacy = face('room', 'street', 'street');
    legacy.doorways.push({ id: 'd2', a: [0.5, 0.6], b: [0.5, 0.7], zones: ['za', 'zb'], kind: 'room' as never });
    const out = normalizeFace(legacy);
    expect(out.doorways.map((d) => d.kind)).toEqual(['exterior', 'interior']);
    expect(legacy.doorways.map((d) => d.kind as string)).toEqual(['street', 'room']);
    expect(normalizeFace(out)).toBe(out);
    const review: FaceReview = {
      schema: 'tile-review/1', face: '9R', proposalRevision: 1, reviewedAt: 'x', status: 'reviewed', comment: '',
      items: [{ id: 'd1', type: 'doorway', verdict: 'modified', before: legacy.doorways[0], after: legacy.doorways[1] }],
      annotation: legacy,
    };
    expect(resolveFace(undefined, review)!.doorways.map((d) => d.kind)).toEqual(['exterior', 'interior']);
    const nr = normalizeReview(review);
    expect((nr.items[0].before as Doorway).kind).toBe('exterior');
    expect((nr.items[0].after as Doorway).kind).toBe('interior');
    expect(review.items[0].after && (review.items[0].after as Doorway).kind).toBe('room');
  });
});

import { describe, expect, it } from 'vitest';
import { cornerArcsJoin } from '../../generator/annotations';
import { arcApex, bulgeFromPoint, flatPoly, flattenArc, halfBulge, QUARTER_BULGE } from './arc';
import { cornerEdges, cornerPoint, cornerSpanOn, kerbEnds, makeCorner, setCornerRadius, shapeCorner } from './corners';
import { pointInPoly, polyArea, rotatePt } from './geometry';
import { rotatedCorners, rotatedZones } from './rotate';
import type { EdgeSpan, FaceAnnotation, Pt, Zone } from './types';
import { validateFace } from './validate';

const files = import.meta.glob<FaceAnnotation>('../../../scripts/tiles/proposals/*.json', { eager: true, import: 'default' });
const face = (id: string): FaceAnnotation => JSON.parse(JSON.stringify(files[`../../../scripts/tiles/proposals/${id}.json`]));
const msgs = (f: FaceAnnotation) => validateFace(f).errors.map((e) => e.message).join('|');

const R = 0.22;
/** Quarter disc centred on the bottom-left corner, kerb arc (0,0.78) -> (0.22,1) bowing up-right. */
const disc: Zone = { id: 'd', kind: 'street', poly: [[0, 1 - R], [R, 1], [0, 1]], bulge: [QUARTER_BULGE, 0, 0] };

describe('arc geometry', () => {
  it('a quarter-circle bulge flattens to the quarter disc (area, apex, point in polygon)', () => {
    const flat = flatPoly(disc);
    expect(polyArea(flat)).toBeCloseTo((Math.PI * R * R) / 4, 3);
    const apex = arcApex(disc.poly[0], disc.poly[1], QUARTER_BULGE);
    expect(Math.hypot(apex[0], apex[1] - 1)).toBeCloseTo(R, 6); // on the circle around the corner
    expect(apex[0]).toBeGreaterThan(0.1); // bows away from the corner
    expect(pointInPoly([0.05, 0.95], flat)).toBe(true);
    expect(pointInPoly([0.2, 0.8], flat)).toBe(false); // outside the arc, inside the chord's triangle corner
    expect(pointInPoly([0.14, 0.86], flat)).toBe(true);
    expect(flatPoly({ poly: disc.poly })).toBe(disc.poly); // straight zones are returned untouched
  });
  it('bulge conventions: reversing the direction flips the sign, a half bulge splits exactly', () => {
    const a: Pt = [0, 0.78], b: Pt = [0.22, 1];
    expect(bulgeFromPoint(a, b, arcApex(a, b, QUARTER_BULGE))).toBeCloseTo(QUARTER_BULGE, 6);
    expect(bulgeFromPoint(b, a, arcApex(a, b, QUARTER_BULGE))).toBeCloseTo(-QUARTER_BULGE, 6);
    const mid = arcApex(a, b, QUARTER_BULGE);
    const h = halfBulge(QUARTER_BULGE);
    expect(arcApex(a, mid, h)[0]).toBeCloseTo(flattenArc(a, b, QUARTER_BULGE, 32)[7][0], 1);
    expect(h).toBeCloseTo(Math.tan(Math.PI / 16), 9);
  });
  it('validates bulge arrays and arcs leaving the tile', () => {
    const f = face('1R');
    f.zones.find((z) => z.bulge)!.bulge = [5, 0, 0];
    expect(msgs(f)).toMatch(/bulge/);
    const g = face('1R');
    g.zones.find((z) => z.bulge)!.bulge = [-QUARTER_BULGE, 0, 0]; // bows into the corner side... still inside; flip a straight edge out instead
    g.zones[0].bulge = [-1, 0, 0, 0];
    expect(msgs(g)).toMatch(/frame|self-intersecting|overlap|uncovered/);
  });
});

describe('rotation of arcs and corners', () => {
  it('rotating the zone rotates its flattened arc point by point (bulge is orientation-invariant)', () => {
    const f = face('1R');
    for (const rot of [90, 180, 270]) {
      const z = f.zones.find((q) => q.bulge)!;
      const rz = rotatedZones(f, rot).find((q) => q.id === z.id)!;
      expect(rz.bulge).toEqual(z.bulge);
      const want = flatPoly(z).map((p) => rotatePt(p, rot / 90));
      const got = flatPoly(rz);
      want.forEach((p, i) => {
        expect(got[i][0]).toBeCloseTo(p[0], 9);
        expect(got[i][1]).toBeCloseTo(p[1], 9);
      });
    }
  });
  it('rotates the corner name and its edges clockwise', () => {
    const f = face('1R');
    expect(f.corners![0].corner).toBe('bl');
    const names = [0, 90, 180, 270].map((r) => rotatedCorners(f, r)[0].corner);
    expect(names).toEqual(['bl', 'tl', 'tr', 'br']);
    expect(rotatedCorners(f, 90)[0].edges.slice().sort()).toEqual(cornerEdges('tl').slice().sort());
    // the corner point moves like a point
    expect(rotatePt(cornerPoint('bl'), 1)).toEqual(cornerPoint('tl'));
  });
});

describe('corner validation', () => {
  it('the seeded corner faces are valid', () => {
    for (const id of ['1R', '2R', '7V', '9V', '25R', '35V']) {
      const f = face(id);
      expect(f.corners?.length, id).toBe(1);
      expect(validateFace(f).errors, id).toEqual([]);
    }
  });
  it('flags inconsistent corners', () => {
    let f = face('1R');
    f.corners![0].zone = 'room-A';
    expect(msgs(f)).toMatch(/must be a street zone/);
    f = face('1R');
    f.corners![0].edges = ['top', 'right'];
    expect(msgs(f)).toMatch(/connects the edges/);
    f = face('1R');
    f.edges.left = [{ from: 0, to: 1, kind: 'room' }];
    expect(msgs(f)).toMatch(/is street along only/);
    f = face('1R');
    f.corners![0].radius = 0.1; // kerb ends no longer match the zone
    expect(msgs(f)).toMatch(/continues past the kerb|outside the kerb should be street/); // the zone is larger than the declared bend
    f = face('1R');
    f.corners![0].radius = 0.4; // the bend would be wider than the disc: street along the edges only to 0.22
    expect(msgs(f)).toMatch(/is street along only|continues past the kerb|outside the kerb should be street/);
    f = face('1R');
    f.zones.find((z) => z.id === 's20-out')!.kind = 'street'; // street outside the kerb is the expected state
    expect(validateFace(f).errors).toEqual([]);
    f = face('1R');
    f.zones.find((z) => z.id === 's20-out')!.kind = 'open'; // pavement outside the kerb should be street
    expect(validateFace(f).warnings.map((w) => w.message).join(' | ')).toMatch(/outside the kerb should be street/);
    f = face('1R');
    // the bend zone itself extends past the kerb: one street zone continuing diagonally
    const bend = f.zones.find((z) => z.id === 's20')!;
    bend.poly = [[0, 0.78], [0.3, 0.685], [0.3, 1], [0, 1]];
    delete bend.bulge;
    f.zones = f.zones.filter((z) => z.id !== 's20-out');
    f.doorways.forEach((d) => (d.zones = d.zones.map((x) => (x === 's20-out' ? 's20' : x)) as typeof d.zones));
    expect(msgs(f)).toMatch(/street continues past the kerb as one zone/);
    f = face('1R');
    f.corners![0].corner = 'tr';
    expect(msgs(f)).toBeTruthy();
  });
});

describe('shaping a corner', () => {
  it('turns a rectangle into disc + street remainder, and changing the radius slides the shared vertices', () => {
    const f = face('1R');
    // rebuild from the unshaped rectangle
    const z = f.zones.find((q) => q.id === 's20')!;
    z.poly = [[0, 0.685], [0.3, 0.685], [0.3, 1], [0, 1]];
    delete z.bulge;
    f.zones = f.zones.filter((q) => q.id !== 's20-out');
    f.doorways.forEach((d) => (d.zones = d.zones.map((x) => (x === 's20-out' ? 's20' : x)) as typeof d.zones));
    const c = makeCorner('c', 'bl', 0.2, 's20');
    expect(shapeCorner(f, c)).toMatchObject({ ok: true, outZone: 's20-out' });
    f.corners = [c];
    expect(polyArea(flatPoly(f.zones.find((q) => q.id === 's20')!))).toBeCloseTo((Math.PI * 0.04) / 4, 3);
    expect(validateFace(f).errors).toEqual([]);
    expect(setCornerRadius(f, c, 0.25)).toBe(true);
    const { h, v } = kerbEnds('bl', 0.25);
    expect(f.zones.find((q) => q.id === 's20')!.poly).toEqual(expect.arrayContaining([h, v]));
    expect(validateFace(f).errors).toEqual([]);
    expect(shapeCorner(f, c)).toEqual({ ok: true }); // idempotent
  });
  it('refuses a zone that is not a rectangle at the corner', () => {
    const f = face('1R');
    const c = makeCorner('c', 'tr', 0.2, 's02');
    f.zones.find((q) => q.id === 's02')!.poly = [[0.69, 0], [1, 0], [1, 0.3], [0.8, 0.305], [0.69, 0.3]];
    expect(shapeCorner(f, c).ok).toBe(false);
  });
});

describe('closed round corner join rule', () => {
  const S: EdgeSpan[] = [{ from: 0, to: 1, kind: 'street' }];
  const Rm: EdgeSpan[] = [{ from: 0, to: 1, kind: 'room' }];
  const G: EdgeSpan[] = [{ from: 0, to: 0.7, kind: 'street' }, { from: 0.7, to: 1, kind: 'room' }];
  const f = face('1R'); // bl corner: street along the bottom edge [0, 0.22] and the left edge [0.78, 1]
  it('needs asphalt facing the bend', () => {
    expect(cornerArcsJoin(f, 0, 'left', S, 0)).toBe(true);
    expect(cornerArcsJoin(f, 0, 'left', Rm, 0)).toBe(false);
    expect(cornerArcsJoin(f, 0, 'left', G, 0)).toBe(false); // the bend's span (0.78..1) faces the room part
    expect(cornerArcsJoin(f, 0, 'top', Rm, 0)).toBe(true); // no corner on the top edge
  });
  it('follows rotation and the half-cell offset', () => {
    // rotated 90 degrees the bend sits at tl: top edge [0, 0.22], left edge [0, 0.22]
    expect(cornerArcsJoin(f, 90, 'left', G, 0)).toBe(true);
    expect(cornerArcsJoin(f, 90, 'left', [{ from: 0, to: 0.1, kind: 'room' }, { from: 0.1, to: 1, kind: 'street' }], 0)).toBe(false);
    // neighbour shifted by +0.5: it only overlaps [0.5,1] of this edge; the bend [0.78,1] faces its [0.28,0.5]
    expect(cornerArcsJoin(f, 0, 'left', [{ from: 0, to: 0.6, kind: 'street' }, { from: 0.6, to: 1, kind: 'room' }], 0.5)).toBe(true);
    expect(cornerArcsJoin(f, 0, 'left', [{ from: 0, to: 0.3, kind: 'street' }, { from: 0.3, to: 1, kind: 'room' }], 0.5)).toBe(false);
  });
  it('span helper', () => {
    expect(cornerSpanOn('bl', 'left', 0.2)).toEqual([0.8, 1]);
    expect(cornerSpanOn('tr', 'top', 0.2)).toEqual([0.8, 1]);
    expect(cornerSpanOn('tl', 'right', 0.2)).toBeNull();
  });
});

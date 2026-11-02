import { rotateCornerName, rotateEdgeName } from './corners.ts';
import { rotatePt } from './geometry.ts';
import type { Anchor, Corner, Doorway, EdgeConnectors, EdgeName, EdgeSpan, FaceAnnotation, Wall, Zone } from './types.ts';

const ORDER: EdgeName[] = ['top', 'right', 'bottom', 'left'];

const flip = (spans: EdgeSpan[]): EdgeSpan[] => [...spans].reverse().map((s) => ({ from: 1 - s.to, to: 1 - s.from, kind: s.kind }));

/**
 * The edge connectors as rendered after rotating the tile `rotation` degrees clockwise.
 * One quarter turn moves top->right and bottom->left keeping the along-edge direction,
 * and right->bottom, left->top reversing it (x = 1 - y).
 */
export function rotatedConnectors(f: FaceAnnotation, rotation: number): EdgeConnectors {
  const steps = (((rotation / 90) % 4) + 4) % 4;
  let cur: EdgeConnectors = f.edges;
  for (let i = 0; i < steps; i++) {
    cur = {
      right: cur.top,
      bottom: flip(cur.right),
      left: cur.bottom,
      top: flip(cur.left),
    };
  }
  return cur;
}

const steps4 = (rotation: number) => (((rotation / 90) % 4) + 4) % 4;

export function rotatedAnchors(f: FaceAnnotation, rotation: number): Anchor[] {
  const n = steps4(rotation);
  return f.anchors.map((a) => ({ ...a, at: rotatePt(a.at, n), rotation: a.rotation === undefined ? undefined : (a.rotation + rotation) % 180 }));
}

export function rotatedDoorways(f: FaceAnnotation, rotation: number): Doorway[] {
  const n = steps4(rotation);
  return f.doorways.map((d) => ({ ...d, a: rotatePt(d.a, n), b: rotatePt(d.b, n) }));
}

export function rotatedZones(f: FaceAnnotation, rotation: number): Zone[] {
  const n = steps4(rotation);
  return f.zones.map((z) => ({ ...z, poly: z.poly.map((p) => rotatePt(p, n)) }));
}

export { ORDER as EDGE_ORDER };

/** Walls rotated with the tile (curved segments keep their bulge: a rotation preserves orientation). */
export function rotatedWalls(f: FaceAnnotation, rotation: number): Wall[] {
  const n = steps4(rotation);
  return f.walls.map((w) => ({ ...w, pts: w.pts.map((p) => rotatePt(p, n)) }));
}

/** Round corners as rendered after rotating: the corner and the two edges it connects move with the tile. */
export function rotatedCorners(f: FaceAnnotation, rotation: number): Corner[] {
  const n = steps4(rotation);
  return (f.corners ?? []).map((c) => ({
    ...c,
    corner: rotateCornerName(c.corner, n),
    edges: [rotateEdgeName(c.edges[0], n), rotateEdgeName(c.edges[1], n)],
  }));
}

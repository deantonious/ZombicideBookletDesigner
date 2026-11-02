import { create } from 'zustand';
import { flatPoly } from '../../../src/data/tileAnnotations/arc';
import { cornerPoint, makeCorner, shapeCorner } from '../../../src/data/tileAnnotations/corners';
import { pointInPoly, polyArea } from '../../../src/data/tileAnnotations/geometry';
import { deriveDoorwayKind } from '../../../src/data/tileAnnotations/doorways';
import type { CornerName, Doorway, DoorwayKind, FaceAnnotation, Pt, Zone, ZoneKind } from '../../../src/data/tileAnnotations/types';
import { freshId, useStore } from './store';

export const KIND_COLOR = { street: '#4f8bff', room: '#ffab2e', open: '#3fc95a', blocked: '#e8485a', corridor: '#19c4c4' } as const;
export const ANCHOR_COLOR: Record<string, string> = {
  spawn: '#ff3b3b',
  start: '#2ee6a6',
  exit: '#ffe14a',
  objective: '#b366ff',
  crate: '#ff9d4a',
  car: '#5ad1ff',
  'street-corner': '#ffffff',
  'street-mouth': '#9be15d',
};
/** Exterior doorway (building <-> outside): closed by default. Solid magenta. */
export const DOOR_COLOR = '#ff2bd6';
/** Interior doorway (between two building zones): open by default. Dashed lime. */
export const DOOR_INTERIOR_COLOR = '#7dff3a';
export const doorColor = (k: DoorwayKind): string => (k === 'interior' ? DOOR_INTERIOR_COLOR : DOOR_COLOR);
export const CORNER_COLOR = '#ff4de3';
export const DEFAULT_CORNER_RADIUS = 0.21;

export interface Layers {
  zones: boolean;
  walls: boolean;
  doors: boolean;
  anchors: boolean;
  corners: boolean;
  edges: boolean;
  labels: boolean;
}

interface UiState {
  draft: Pt[];
  cursor: Pt | null;
  link: boolean;
  snap: boolean;
  sideBySide: boolean;
  opacity: number;
  layers: Layers;
  showHelp: boolean;
  set(p: Partial<UiState>): void;
}

export const useUi = create<UiState>((set) => ({
  draft: [],
  cursor: null,
  link: true,
  snap: true,
  sideBySide: true,
  opacity: 0.22,
  layers: { zones: true, walls: true, doors: true, anchors: true, corners: true, edges: true, labels: false },
  showHelp: false,
  set: (p) => set(p),
}));

export const round4 = (p: Pt): Pt => [Math.round(p[0] * 10000) / 10000, Math.round(p[1] * 10000) / 10000];

/** The smallest zone containing p (boundary-tolerant). */
export function zoneAt(a: FaceAnnotation, p: Pt, tol = 0.002): Zone | undefined {
  return a.zones
    .filter((z) => pointInPoly(p, flatPoly(z), tol))
    .sort((x, y) => polyArea(flatPoly(x)) - polyArea(flatPoly(y)))[0];
}

/** Remove any item (zone, doorway, wall, anchor, corner) by id. */
export function removeItem(a: FaceAnnotation, id: string) {
  a.zones = a.zones.filter((x) => x.id !== id);
  a.doorways = a.doorways.filter((x) => x.id !== id);
  a.walls = a.walls.filter((x) => x.id !== id);
  a.anchors = a.anchors.filter((x) => x.id !== id);
  if (a.corners) {
    a.corners = a.corners.filter((x) => x.id !== id);
    if (a.corners.length === 0) delete a.corners;
  }
}

/** The tile corner nearest to a point. */
export function nearestCorner(p: Pt): CornerName {
  return p[1] < 0.5 ? (p[0] < 0.5 ? 'tl' : 'tr') : p[0] < 0.5 ? 'bl' : 'br';
}

/**
 * "Round corner" tool: click near a tile corner. Selects the corner feature when it exists, else creates one in the street
 * zone covering that corner and shapes the zone into the quarter disc (curved kerb edge + a street zone outside it: pavement, merged into an adjacent street zone when they share an edge).
 * Returns the corner id, or a message when nothing could be done.
 */
export function roundCornerAt(p: Pt): { id: string } | { message: string } {
  const st = useStore.getState();
  const a0 = st.work[st.face!].annotation;
  const name = nearestCorner(p);
  const have = (a0.corners ?? []).find((c) => c.corner === name);
  if (have) return { id: have.id };
  const [cx, cy] = cornerPoint(name);
  const probe: Pt = [cx === 0 ? 0.03 : 0.97, cy === 0 ? 0.03 : 0.97];
  const z = zoneAt(a0, probe, 0);
  if (!z || z.kind !== 'street') return { message: `The ${name} corner is not inside a street zone (${z ? z.kind : 'no zone'}): draw or retype the street zone first` };
  let msg = '';
  let id = '';
  st.edit((a) => {
    id = freshId(a, 'corner');
    const c = makeCorner(id, name, DEFAULT_CORNER_RADIUS, z.id);
    const r = shapeCorner(a, c);
    if (!r.ok) {
      msg = r.message ?? 'cannot shape the street zone';
      return;
    }
    a.corners = [...(a.corners ?? []), c];
  });
  return msg ? { message: msg } : { id };
}

/** The kind a doorway's zones derive (null when it has no valid kind or a zone is missing). */
export function derivedDoorKind(a: FaceAnnotation, d: Doorway): DoorwayKind | null {
  const za = a.zones.find((z) => z.id === d.zones[0]);
  const zb = d.zones[1] ? a.zones.find((z) => z.id === d.zones[1]) : null;
  if (!za || (d.zones[1] && !zb)) return null;
  return deriveDoorwayKind(za.kind, zb ? zb.kind : null).kind;
}

/** A doorway whose stored kind disagrees with the derivation (a manual override; only legal on the tile border). */
export function isDoorKindOverridden(a: FaceAnnotation, d: Doorway): boolean {
  const k = derivedDoorKind(a, d);
  return k !== null && k !== d.kind;
}

/**
 * Re-derive a doorway's zones and kind after its geometry changed. A manual kind override on a tile-border doorway
 * survives (the derivation would silently undo what the user chose); an internal doorway always follows its zones.
 */
export function rederiveDoor(a: FaceAnnotation, dw: Doorway): void {
  const kept = dw.zones[1] === null && isDoorKindOverridden(a, dw) ? dw.kind : null;
  const z = deriveDoorZones(a, dw.a, dw.b);
  if (!z) return;
  dw.zones = z.zones;
  dw.kind = kept && z.zones[1] === null ? kept : z.kind;
}

/** Derive a doorway's two zones from its geometry: probe both sides of the segment. */
export function deriveDoorZones(a: FaceAnnotation, p: Pt, q: Pt): { zones: [string, string | null]; kind: DoorwayKind } | null {
  const mx = (p[0] + q[0]) / 2;
  const my = (p[1] + q[1]) / 2;
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const nx = (q[1] - p[1]) / len;
  const ny = -(q[0] - p[0]) / len;
  const probe = (s: number): Zone | null | undefined => {
    const t: Pt = [mx + nx * 0.012 * s, my + ny * 0.012 * s];
    if (t[0] < 0 || t[0] > 1 || t[1] < 0 || t[1] > 1) return null;
    return zoneAt(a, t, 0);
  };
  const s1 = probe(1);
  const s2 = probe(-1);
  const ordered = [s1, s2].sort((x, y) => (y && y.kind !== 'street' && y.kind !== 'open' && y.kind !== 'blocked' ? 1 : 0) - (x && x.kind !== 'street' && x.kind !== 'open' && x.kind !== 'blocked' ? 1 : 0));
  const [za, zb] = ordered;
  if (!za) return null;
  // Auto-kind from the two zones: both indoor = interior (open by default), one indoor = exterior (closed by default).
  // outside|outside has no valid kind: keep `exterior` so the validator flags it.
  const kind = deriveDoorwayKind(za.kind, zb ? zb.kind : null).kind ?? 'exterior';
  return { zones: [za.id, zb ? zb.id : null], kind };
}

const PREFIX = { street: 'street', room: 'room', open: 'open', blocked: 'blocked', corridor: 'corridor' } as const;

export function addDraftPoint(p: Pt) {
  const ui = useUi.getState();
  ui.set({ draft: [...ui.draft, p] });
}

export function cancelDraft() {
  useUi.getState().set({ draft: [], cursor: null });
}

/** Finish the polygon / polyline being drawn. */
export function finishDraft() {
  const st = useStore.getState();
  const ui = useUi.getState();
  const pts = [...ui.draft];
  if (st.tool === 'zone' && pts.length >= 3) {
    st.edit((a) => {
      const kind = st.zoneKind;
      const id = freshId(a, PREFIX[kind]);
      const z: Zone = { id, kind, poly: pts };
      if (kind === 'room') z.building = [...a.zones].reverse().find((q) => q.building)?.building ?? 'b1';
      a.zones.push(z);
    });
    const a = useStore.getState().work[st.face!].annotation;
    st.setSel({ type: 'zone', id: a.zones[a.zones.length - 1].id });
  } else if (st.tool === 'wall' && pts.length >= 2) {
    st.edit((a) => {
      a.walls.push({ id: freshId(a, 'wall'), pts });
    });
    const a = useStore.getState().work[st.face!].annotation;
    st.setSel({ type: 'wall', id: a.walls[a.walls.length - 1].id });
  }
  cancelDraft();
}

export function createDoorway(p: Pt, q: Pt) {
  const st = useStore.getState();
  const a0 = st.work[st.face!].annotation;
  const d = deriveDoorZones(a0, p, q);
  const fallback = zoneAt(a0, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], 0.01)?.id ?? a0.zones[0]?.id;
  st.edit((a) => {
    const door: Doorway = { id: freshId(a, 'door'), a: p, b: q, zones: d?.zones ?? [fallback, null], kind: d?.kind ?? 'exterior' };
    a.doorways.push(door);
  });
  const a = useStore.getState().work[st.face!].annotation;
  st.setSel({ type: 'doorway', id: a.doorways[a.doorways.length - 1].id });
}

/** Edge spans sampled from the zones just inside one edge (a quick start for faces drawn from scratch). */
export function deriveEdgeSpans(a: FaceAnnotation, edge: 'top' | 'right' | 'bottom' | 'left'): { from: number; to: number; kind: ZoneKind }[] {
  const N = 200;
  const inset = 0.006;
  const kinds: ZoneKind[] = [];
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N;
    const p: Pt = edge === 'top' ? [t, inset] : edge === 'bottom' ? [t, 1 - inset] : edge === 'left' ? [inset, t] : [1 - inset, t];
    kinds.push(zoneAt(a, p, 0.001)?.kind ?? kinds[kinds.length - 1] ?? 'open');
  }
  const spans: { from: number; to: number; kind: ZoneKind }[] = [];
  kinds.forEach((k, i) => {
    const last = spans[spans.length - 1];
    if (last && last.kind === k) last.to = (i + 1) / N;
    else spans.push({ from: i / N, to: (i + 1) / N, kind: k });
  });
  if (spans.length) {
    spans[0].from = 0;
    spans[spans.length - 1].to = 1;
  }
  return spans;
}

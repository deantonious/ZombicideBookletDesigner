import { useEffect, useMemo, useRef, useState } from 'react';
import { arcApex, bulgeAt, bulgeFromPoint, flatPoly, flattenArc, halfBulge, QUARTER_BULGE, reverseBulge, spliceBulgeInsert, spliceBulgeRemove, withBulge } from '../../../src/data/tileAnnotations/arc';
import { cornerPoint, kerbBulge, kerbEnds, maxCornerRadius, setCornerRadius } from '../../../src/data/tileAnnotations/corners';
import { aspectOf, distToSeg, pointInPoly, polyArea } from '../../../src/data/tileAnnotations/geometry';
import type { Corner, FaceAnnotation, Pt } from '../../../src/data/tileAnnotations/types';
import { useStore } from './store';
import { addDraftPoint, ANCHOR_COLOR, cancelDraft, CORNER_COLOR, createDoorway, doorColor, finishDraft, isDoorKindOverridden, KIND_COLOR, nearestCorner, round4, rederiveDoor, roundCornerAt, useUi, zoneAt } from './ui';

export interface View {
  cx: number;
  cy: number;
  k: number;
}

type VRef = { t: 'zone' | 'wall'; id: string; i: number } | { t: 'door'; id: string; end: 'a' | 'b' } | { t: 'anchor'; id: string };

type Drag =
  | { t: 'pan'; sx: number; sy: number; cx: number; cy: number }
  | { t: 'verts'; refs: VRef[]; started: boolean }
  | { t: 'bulge'; zone: string; i: number; started: boolean }
  | { t: 'radius'; id: string; started: boolean }
  | { t: 'move'; start: Pt; orig: FaceAnnotation; started: boolean };

const getPt = (a: FaceAnnotation, r: VRef): Pt | undefined => {
  if (r.t === 'zone') return a.zones.find((z) => z.id === r.id)?.poly[r.i];
  if (r.t === 'wall') return a.walls.find((z) => z.id === r.id)?.pts[r.i];
  if (r.t === 'door') return a.doorways.find((z) => z.id === r.id)?.[r.end];
  return a.anchors.find((z) => z.id === r.id)?.at;
};
const setPt = (a: FaceAnnotation, r: VRef, p: Pt) => {
  if (r.t === 'zone') {
    const z = a.zones.find((q) => q.id === r.id);
    if (z) z.poly[r.i] = p;
  } else if (r.t === 'wall') {
    const w = a.walls.find((q) => q.id === r.id);
    if (w) w.pts[r.i] = p;
  } else if (r.t === 'door') {
    const d = a.doorways.find((q) => q.id === r.id);
    if (d) d[r.end] = p;
  } else {
    const an = a.anchors.find((q) => q.id === r.id);
    if (an) an.at = p;
  }
};
const allVerts = (a: FaceAnnotation): { r: VRef; p: Pt }[] => [
  ...a.zones.flatMap((z) => z.poly.map((p, i) => ({ r: { t: 'zone', id: z.id, i } as VRef, p }))),
  ...a.walls.flatMap((w) => w.pts.map((p, i) => ({ r: { t: 'wall', id: w.id, i } as VRef, p }))),
  ...a.doorways.flatMap((d) => [
    { r: { t: 'door', id: d.id, end: 'a' } as VRef, p: d.a },
    { r: { t: 'door', id: d.id, end: 'b' } as VRef, p: d.b },
  ]),
];
const sameRef = (x: VRef, y: VRef) => JSON.stringify(x) === JSON.stringify(y);

const samePt = (p: Pt, q: Pt) => Math.abs(p[0] - q[0]) < 0.0008 && Math.abs(p[1] - q[1]) < 0.0008;

/** Handle of a corner's radius: the point of its kerb arc at 45 degrees. */
const radiusHandlePt = (c: Corner): Pt => {
  const [cx, cy] = cornerPoint(c.corner);
  const k = c.radius * Math.SQRT1_2;
  return [cx === 0 ? k : 1 - k, cy === 0 ? k : 1 - k];
};

/** The kerb arc of a corner as a polyline (tile coordinates). */
const kerbLine = (c: Corner): Pt[] => {
  const { h, v } = kerbEnds(c.corner, c.radius);
  return [h, ...flattenArc(h, v, kerbBulge(c.corner, h, v)), v];
};

/** Give the same bulge to every other zone edge that runs along the same two points (the shared boundary stays watertight). */
function syncSharedBulge(an: FaceAnnotation, zoneId: string, i: number) {
  const src = an.zones.find((q) => q.id === zoneId)!;
  const p = src.poly[i];
  const q = src.poly[(i + 1) % src.poly.length];
  const b = bulgeAt(src, i);
  for (const z of an.zones) {
    if (z.id === zoneId) continue;
    for (let j = 0; j < z.poly.length; j++) {
      const s = z.poly[j];
      const t = z.poly[(j + 1) % z.poly.length];
      if (samePt(s, p) && samePt(t, q)) z.bulge = withBulge(z.bulge, z.poly.length, j, b);
      else if (samePt(s, q) && samePt(t, p)) z.bulge = withBulge(z.bulge, z.poly.length, j, reverseBulge(b));
      if (z.bulge === undefined) delete z.bulge;
    }
  }
}

interface PaneProps {
  face: string;
  art: string;
  view: View;
  setView(v: View): void;
  interactive: boolean;
}

export function Pane({ face, art, view, setView, interactive }: PaneProps) {
  const a = useStore((s) => s.work[face].annotation);
  const tool = useStore((s) => s.tool);
  const sel = useStore((s) => s.sel);
  const ui = useUi();
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 600, h: 600 });
  const drag = useRef<Drag | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const A = aspectOf(a);
  const aRef = useRef(A);
  aRef.current = A;
  /** Distance in screen-proportional units (x stretched by the art's aspect ratio). */
  const dist = (p: Pt, q: Pt) => Math.hypot((p[0] - q[0]) * A, p[1] - q[1]);
  const dseg = (p: Pt, s: Pt, t: Pt) => distToSeg([p[0] * A, p[1]], [s[0] * A, s[1]], [t[0] * A, t[1]]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    // Non-passive wheel listener for zoom at the cursor.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = viewRef.current;
      const ar = aRef.current;
      const S = Math.min(el.clientWidth / ar, el.clientHeight) * 0.92;
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left - el.clientWidth / 2;
      const my = e.clientY - rect.top - el.clientHeight / 2;
      const k2 = Math.max(0.4, Math.min(24, v.k * Math.exp(-e.deltaY * 0.0015)));
      // Keep the tile point under the cursor fixed.
      const px = v.cx + mx / (S * v.k * ar);
      const py = v.cy + my / (S * v.k);
      setView({ k: k2, cx: px - mx / (S * k2 * ar), cy: py - my / (S * k2) });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
  }, [setView]);

  const S = Math.min(size.w / A, size.h) * 0.92;
  const sc = S * view.k; // screen px per unit of the tile's height
  const scX = sc * A; // ... and of its width
  const px = (n: number) => n / sc; // screen px -> tile units (y)
  const pxX = (n: number) => n / scX; // ... (x)
  const tx = size.w / 2 - view.cx * scX;
  const ty = size.h / 2 - view.cy * sc;

  const toTile = (e: { clientX: number; clientY: number }): Pt => {
    const r = ref.current!.getBoundingClientRect();
    return [(e.clientX - r.left - size.w / 2) / scX + view.cx, (e.clientY - r.top - size.h / 2) / sc + view.cy];
  };

  /** Snap to an existing vertex, else (optionally) the nearest zone boundary, else the tile border. */
  const snapPt = (raw: Pt, skip: VRef[] = [], onBoundary = false): Pt => {
    if (!ui.snap) return round4(raw);
    let best: Pt | null = null;
    let bd = px(11);
    for (const v of allVerts(a)) {
      if (skip.some((s) => sameRef(s, v.r))) continue;
      const d = dist(v.p, raw);
      if (d < bd) {
        bd = d;
        best = v.p;
      }
    }
    if (best) return round4(best);
    let p: Pt = raw;
    if (onBoundary) {
      let ed = px(9);
      for (const z of a.zones) {
        const fp = flatPoly(z);
        for (let i = 0; i < fp.length; i++) {
          const s = fp[i];
          const t = fp[(i + 1) % fp.length];
          const d = dseg(raw, s, t);
          if (d < ed) {
            ed = d;
            const dx = t[0] - s[0], dy = t[1] - s[1];
            const l2 = dx * dx + dy * dy || 1;
            const u = Math.max(0, Math.min(1, ((raw[0] - s[0]) * dx + (raw[1] - s[1]) * dy) / l2));
            p = [s[0] + u * dx, s[1] + u * dy];
          }
        }
      }
    }
    const tol = px(7);
    p = [Math.abs(p[0]) < tol ? 0 : Math.abs(p[0] - 1) < tol ? 1 : p[0], Math.abs(p[1]) < tol ? 0 : Math.abs(p[1] - 1) < tol ? 1 : p[1]];
    return round4(p);
  };

  const linkedRefs = (r: VRef): VRef[] => {
    if (!ui.link || r.t === 'anchor') return [r];
    const p = getPt(a, r)!;
    return allVerts(a)
      .filter((v) => dist(v.p, p) < 0.0008)
      .map((v) => v.r);
  };

  const hit = (p: Pt): { type: 'zone' | 'doorway' | 'wall' | 'anchor'; id: string } | null => {
    const r = px(10);
    if (ui.layers.anchors) {
      const an = a.anchors.find((q) => dist(q.at, p) < r);
      if (an) return { type: 'anchor', id: an.id };
    }
    if (ui.layers.doors) {
      const d = a.doorways.find((q) => dseg(p, q.a, q.b) < r);
      if (d) return { type: 'doorway', id: d.id };
    }
    if (ui.layers.walls) {
      const w = a.walls.find((q) => q.pts.some((pt, i) => i > 0 && dseg(p, q.pts[i - 1], pt) < px(6)));
      if (w) return { type: 'wall', id: w.id };
    }
    const z = a.zones.filter((q) => pointInPoly(p, flatPoly(q))).sort((x, y) => polyArea(flatPoly(x)) - polyArea(flatPoly(y)))[0];
    return z ? { type: 'zone', id: z.id } : null;
  };

  /** Radius handle of the selected corner. */
  const radiusHandleHit = (p: Pt): Corner | null => {
    if (sel?.type !== 'corner') return null;
    const c = a.corners?.find((q) => q.id === sel.id);
    return c && dist(radiusHandlePt(c), p) < px(11) ? c : null;
  };

  /** A corner whose kerb arc is under the cursor (clicking the arc selects the corner instead of its zone). */
  const cornerAt = (p: Pt): string | null => {
    if (!ui.layers.corners) return null;
    for (const c of a.corners ?? []) {
      const line = kerbLine(c);
      if (line.some((s, i) => i > 0 && dseg(p, line[i - 1], s) < px(6))) return c.id;
    }
    return null;
  };

  /** Handles of the selected item: grabbing them starts a vertex drag. */
  const handleAt = (p: Pt): VRef | null => {
    const r = px(9);
    if (!sel) return null;
    const near = (q: Pt) => dist(q, p) < r;
    if (sel.type === 'zone') {
      const z = a.zones.find((q) => q.id === sel.id);
      const i = z?.poly.findIndex(near) ?? -1;
      if (z && i >= 0) return { t: 'zone', id: z.id, i };
    } else if (sel.type === 'wall') {
      const w = a.walls.find((q) => q.id === sel.id);
      const i = w?.pts.findIndex(near) ?? -1;
      if (w && i >= 0) return { t: 'wall', id: w.id, i };
    } else if (sel.type === 'doorway') {
      const d = a.doorways.find((q) => q.id === sel.id);
      if (d && near(d.a)) return { t: 'door', id: d.id, end: 'a' };
      if (d && near(d.b)) return { t: 'door', id: d.id, end: 'b' };
    }
    return null;
  };

  /** Edge midpoints of the selected polygon/polyline (click to insert a vertex). */
  const midpointAt = (p: Pt): { kind: 'zone' | 'wall'; id: string; at: number; pt: Pt } | null => {
    if (!sel || (sel.type !== 'zone' && sel.type !== 'wall')) return null;
    const zone = sel.type === 'zone' ? a.zones.find((q) => q.id === sel.id) : undefined;
    const pts = zone ? zone.poly : a.walls.find((q) => q.id === sel.id)?.pts;
    if (!pts) return null;
    const n = sel.type === 'zone' ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const s = pts[i];
      const t = pts[(i + 1) % pts.length];
      // a zone edge's handle sits on the arc (its apex), a straight edge's on the chord midpoint
      const m: Pt = zone ? arcApex(s, t, bulgeAt(zone, i)) : [(s[0] + t[0]) / 2, (s[1] + t[1]) / 2];
      if (dist(m, p) < px(7)) return { kind: sel.type, id: sel.id, at: i + 1, pt: round4(m) };
    }
    return null;
  };

  const st = useStore.getState;
  const onDown = (e: React.PointerEvent) => {
    if (!interactive) return;
    (e.target as Element).closest('svg')?.setPointerCapture(e.pointerId);
    if (e.button === 1 || e.button === 2 || e.shiftKey) {
      drag.current = { t: 'pan', sx: e.clientX, sy: e.clientY, cx: view.cx, cy: view.cy };
      return;
    }
    const raw = toTile(e);
    if (tool === 'zone' || tool === 'wall') {
      if (e.detail >= 2) {
        finishDraft();
        return;
      }
      const p = snapPt(raw);
      const d = ui.draft;
      if (tool === 'zone' && d.length >= 3 && dist(d[0], p) < px(10)) {
        finishDraft();
        return;
      }
      addDraftPoint(p);
      return;
    }
    if (tool === 'doorway') {
      const p = snapPt(raw, [], true);
      if (ui.draft.length === 0) addDraftPoint(p);
      else {
        const q = ui.draft[0];
        cancelDraft();
        if (dist(q, p) > 0.01) createDoorway(q, p);
      }
      return;
    }
    if (tool === 'corner') {
      const rc = radiusHandleHit(raw);
      if (rc) {
        drag.current = { t: 'radius', id: rc.id, started: false };
        return;
      }
      const res = roundCornerAt(raw);
      if ('message' in res) st().setToast(res.message);
      else st().setSel({ type: 'corner', id: res.id });
      return;
    }
    if (tool === 'anchor') {
      const p = snapPt(raw);
      const z = zoneAt(a, p, 0.004);
      if (!z) st().setToast('Click inside a zone to place an anchor');
      else {
        st().addAnchor(st().anchorKind, p, z.id);
        const an = st().work[face].annotation.anchors;
        st().setSel({ type: 'anchor', id: an[an.length - 1].id });
      }
      return;
    }
    // select tool
    const h = handleAt(raw);
    if (h) {
      drag.current = { t: 'verts', refs: linkedRefs(h), started: false };
      return;
    }
    const rc = radiusHandleHit(raw);
    if (rc) {
      drag.current = { t: 'radius', id: rc.id, started: false };
      return;
    }
    const m = midpointAt(raw);
    if (m && m.kind === 'zone') {
      // drag = curve the edge, click without moving = insert a vertex (decided on release)
      drag.current = { t: 'bulge', zone: m.id, i: m.at - 1, started: false };
      return;
    }
    if (m) {
      st().edit((an) => {
        const pts = m.kind === 'zone' ? an.zones.find((q) => q.id === m.id)!.poly : an.walls.find((q) => q.id === m.id)!.pts;
        pts.splice(m.at, 0, m.pt);
      });
      drag.current = { t: 'verts', refs: [m.kind === 'zone' ? { t: 'zone', id: m.id, i: m.at } : { t: 'wall', id: m.id, i: m.at }], started: true };
      return;
    }
    const cid = cornerAt(raw);
    if (cid) {
      st().setSel({ type: 'corner', id: cid });
      return;
    }
    const target = hit(raw);
    if (!target) {
      st().setSel(null);
      drag.current = { t: 'pan', sx: e.clientX, sy: e.clientY, cx: view.cx, cy: view.cy };
      return;
    }
    st().setSel(target);
    if (target.type === 'anchor') drag.current = { t: 'verts', refs: [{ t: 'anchor', id: target.id }], started: false };
    else drag.current = { t: 'move', start: raw, orig: a, started: false };
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!interactive) return;
    if (!d) {
      if (tool === 'corner') useUi.getState().set({ cursor: cornerPoint(nearestCorner(toTile(e))) });
      else if (tool !== 'select') useUi.getState().set({ cursor: snapPt(toTile(e), [], tool === 'doorway') });
      return;
    }
    if (d.t === 'bulge') {
      const raw = toTile(e);
      const z0 = a.zones.find((q) => q.id === d.zone);
      if (!z0) return;
      const s = z0.poly[d.i];
      const t = z0.poly[(d.i + 1) % z0.poly.length];
      if (!d.started) {
        if (dist(arcApex(s, t, bulgeAt(z0, d.i)), raw) < px(4)) return;
        st().snapshot();
        d.started = true;
      }
      let b = bulgeFromPoint(s, t, raw);
      if (Math.abs(b) * Math.hypot(t[0] - s[0], t[1] - s[1]) / 2 < px(4)) b = 0;
      else for (const q of [QUARTER_BULGE, -QUARTER_BULGE, 1, -1]) if (Math.abs(b - q) < 0.03) b = q;
      st().live((an) => {
        const z = an.zones.find((q) => q.id === d.zone)!;
        z.bulge = withBulge(z.bulge, z.poly.length, d.i, b);
        if (z.bulge === undefined) delete z.bulge;
        if (ui.link) syncSharedBulge(an, d.zone, d.i);
      });
      return;
    }
    if (d.t === 'radius') {
      const c0 = a.corners?.find((q) => q.id === d.id);
      if (!c0) return;
      const raw = toTile(e);
      const [cx, cy] = cornerPoint(c0.corner);
      let r = Math.round(Math.hypot((raw[0] - cx) * A, raw[1] - cy) * 200) / 200;
      r = Math.max(0.05, Math.min(maxCornerRadius(a, c0), r));
      if (!d.started) {
        if (Math.abs(r - c0.radius) < 0.004) return;
        st().snapshot();
        d.started = true;
      }
      st().live((an) => {
        const c = an.corners!.find((q) => q.id === d.id)!;
        setCornerRadius(an, c, r);
      });
      return;
    }
    if (d.t === 'pan') {
      setView({ ...view, cx: d.cx - (e.clientX - d.sx) / scX, cy: d.cy - (e.clientY - d.sy) / sc });
    } else if (d.t === 'verts') {
      if (!d.started) {
        st().snapshot();
        d.started = true;
      }
      const p = snapPt(toTile(e), d.refs, d.refs.some((r) => r.t === 'door'));
      st().live((an) => d.refs.forEach((r) => setPt(an, r, p)));
    } else {
      const raw = toTile(e);
      const dx = raw[0] - d.start[0];
      const dy = raw[1] - d.start[1];
      if (!d.started && Math.hypot(dx * A, dy) < px(4)) return;
      if (!d.started) {
        st().snapshot();
        d.started = true;
      }
      const s = st().sel;
      if (!s) return;
      const mv = (q: Pt): Pt => round4([q[0] + dx, q[1] + dy]);
      st().live((an) => {
        const o = d.orig;
        if (s.type === 'zone') an.zones.find((q) => q.id === s.id)!.poly = o.zones.find((q) => q.id === s.id)!.poly.map(mv);
        else if (s.type === 'wall') an.walls.find((q) => q.id === s.id)!.pts = o.walls.find((q) => q.id === s.id)!.pts.map(mv);
        else if (s.type === 'doorway') {
          const od = o.doorways.find((q) => q.id === s.id)!;
          const nd = an.doorways.find((q) => q.id === s.id)!;
          nd.a = mv(od.a);
          nd.b = mv(od.b);
        }
      });
    }
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.t === 'bulge' && !d.started) {
      // a click on an edge handle without moving: insert a vertex at the edge's apex (splits an arc into two exact halves)
      st().edit((an) => {
        const z = an.zones.find((q) => q.id === d.zone);
        if (!z) return;
        const s = z.poly[d.i];
        const t = z.poly[(d.i + 1) % z.poly.length];
        const b = bulgeAt(z, d.i);
        const hb = b ? halfBulge(b) : 0;
        const apex = round4(arcApex(s, t, b));
        const at = d.i + 1;
        z.bulge = spliceBulgeInsert(z.bulge, z.poly.length, at, hb, hb);
        if (z.bulge === undefined) delete z.bulge;
        z.poly.splice(at, 0, apex);
      });
      return;
    }
    if (!d || d.t === 'pan' || !d.started) return;
    // Re-derive what depends on geometry: doorway zones and anchor zones.
    st().live((an) => {
      if (d.t === 'verts') {
        for (const r of d.refs) {
          if (r.t === 'door') {
            rederiveDoor(an, an.doorways.find((q) => q.id === r.id)!);
          } else if (r.t === 'anchor') {
            const anc = an.anchors.find((q) => q.id === r.id)!;
            const z = zoneAt(an, anc.at, 0.004);
            if (z) anc.zone = z.id;
          }
        }
      } else {
        const s = st().sel;
        if (s?.type === 'doorway') {
          const dw = an.doorways.find((q) => q.id === s.id);
          if (dw) rederiveDoor(an, dw);
        }
      }
    });
  };

  const onDouble = (e: React.MouseEvent) => {
    if (!interactive || tool !== 'select' || !sel) return;
    // Double-click a vertex of the selected polygon deletes it.
    const p = toTile(e);
    const h = handleAt(p);
    if (!h || h.t === 'door' || h.t === 'anchor') return;
    st().edit((an) => {
      const pts = h.t === 'zone' ? an.zones.find((q) => q.id === h.id)!.poly : an.walls.find((q) => q.id === h.id)!.pts;
      if (pts.length > (h.t === 'zone' ? 3 : 2)) {
        if (h.t === 'zone') {
          const z = an.zones.find((q) => q.id === h.id)!;
          z.bulge = spliceBulgeRemove(z.bulge, pts.length, h.i);
          if (z.bulge === undefined) delete z.bulge;
        }
        pts.splice(h.i, 1);
      }
    });
  };

  const edgeBars = useMemo(() => {
    const out: { x1: number; y1: number; x2: number; y2: number; kind: keyof typeof KIND_COLOR; edge: string }[] = [];
    const inset = 0.008;
    for (const [edge, spans] of Object.entries(a.edges)) {
      for (const s of spans) {
        if (edge === 'top') out.push({ x1: s.from, y1: inset, x2: s.to, y2: inset, kind: s.kind, edge });
        if (edge === 'bottom') out.push({ x1: s.from, y1: 1 - inset, x2: s.to, y2: 1 - inset, kind: s.kind, edge });
        if (edge === 'left') out.push({ x1: inset, y1: s.from, x2: inset, y2: s.to, kind: s.kind, edge });
        if (edge === 'right') out.push({ x1: 1 - inset, y1: s.from, x2: 1 - inset, y2: s.to, kind: s.kind, edge });
      }
    }
    return out;
  }, [a.edges]);

  const L = ui.layers;
  const overlay = interactive;
  const ns = { vectorEffect: 'non-scaling-stroke' as const };
  const selZone = sel?.type === 'zone' ? a.zones.find((z) => z.id === sel.id) : undefined;
  const selWall = sel?.type === 'wall' ? a.walls.find((z) => z.id === sel.id) : undefined;
  const selDoor = sel?.type === 'doorway' ? a.doorways.find((z) => z.id === sel.id) : undefined;
  const selCorner = sel?.type === 'corner' ? a.corners?.find((z) => z.id === sel.id) : undefined;
  const handleR = px(5);

  return (
    <svg
      ref={ref}
      className={`pane ${interactive ? 'interactive' : ''} tool-${tool}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onDoubleClick={onDouble}
      onContextMenu={(e) => e.preventDefault()}
    >
      <g transform={`translate(${tx} ${ty}) scale(${scX} ${sc})`}>
        <image href={art} x={0} y={0} width={1} height={1} preserveAspectRatio="none" />
        <rect x={0} y={0} width={1} height={1} fill="none" stroke="#fff" strokeOpacity={0.5} strokeWidth={1} {...ns} />
        {overlay && L.zones &&
          a.zones.map((z) => (
            <polygon
              key={z.id}
              points={flatPoly(z).map((p) => p.join(',')).join(' ')}
              fill={KIND_COLOR[z.kind]}
              fillOpacity={sel?.id === z.id ? ui.opacity + 0.2 : ui.opacity}
              stroke={KIND_COLOR[z.kind]}
              strokeWidth={sel?.id === z.id ? 3 : 1.5}
              {...ns}
            />
          ))}
        {overlay && L.corners &&
          (a.corners ?? []).map((c) => {
            const line = kerbLine(c);
            const on = sel?.id === c.id;
            const C = cornerPoint(c.corner);
            return (
              <g key={c.id} style={{ pointerEvents: 'none' }}>
                <polyline points={line.map((p) => p.join(',')).join(' ')} fill="none" stroke={CORNER_COLOR} strokeWidth={on ? 5 : 3} strokeDasharray={c.kind === 'open' ? '2 4' : undefined} {...ns} />
                <polyline points={`${line[0].join(',')} ${C.join(',')} ${line[line.length - 1].join(',')}`} fill="none" stroke={CORNER_COLOR} strokeWidth={1.5} strokeDasharray="3 4" strokeOpacity={0.7} {...ns} />
                <text transform={`translate(${C[0] === 0 ? C[0] + pxX(8) : C[0] - pxX(8)} ${C[1] === 0 ? C[1] + px(16) : C[1] - px(8)}) scale(${1 / A} 1)`} textAnchor={C[0] === 0 ? 'start' : 'end'} fontSize={px(11)} fill={CORNER_COLOR} stroke="#000" strokeWidth={0.4} paintOrder="stroke" {...ns}>
                  {c.kind === 'open' ? 'open' : 'round'} r={c.radius}
                </text>
              </g>
            );
          })}
        {overlay && L.walls &&
          a.walls.map((w) => (
            <polyline key={w.id} points={w.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={sel?.id === w.id ? '#fff' : '#111'} strokeWidth={sel?.id === w.id ? 4 : 2.5} strokeDasharray="6 4" {...ns} />
          ))}
        {overlay && L.edges &&
          edgeBars.map((b, i) => <line key={i} x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke={KIND_COLOR[b.kind]} strokeWidth={6} strokeLinecap="butt" {...ns} />)}
        {overlay && L.doors &&
          a.doorways.map((d) => (
            <g key={d.id}>
              <line x1={d.a[0]} y1={d.a[1]} x2={d.b[0]} y2={d.b[1]} stroke={doorColor(d.kind)} strokeWidth={sel?.id === d.id ? 8 : 5} strokeLinecap="round" {...ns} />
              {isDoorKindOverridden(a, d) && <line x1={d.a[0]} y1={d.a[1]} x2={d.b[0]} y2={d.b[1]} stroke="#fff" strokeWidth={2} strokeDasharray="1 5" strokeLinecap="round" {...ns} />}
              {d.kind === 'interior' && <line x1={d.a[0]} y1={d.a[1]} x2={d.b[0]} y2={d.b[1]} stroke="#063" strokeWidth={1.5} strokeDasharray="3 3" {...ns} />}
            </g>
          ))}
        {overlay && L.anchors &&
          a.anchors.map((an) => (
            <g key={an.id}>
              <ellipse cx={an.at[0]} cy={an.at[1]} rx={pxX(sel?.id === an.id ? 8 : 6)} ry={px(sel?.id === an.id ? 8 : 6)} fill={ANCHOR_COLOR[an.kind]} stroke="#000" strokeWidth={1.5} {...ns} />
              <text transform={`translate(${an.at[0] + pxX(9)} ${an.at[1] + px(4)}) scale(${1 / A} 1)`} fontSize={px(11)} fill="#fff" stroke="#000" strokeWidth={0.4} paintOrder="stroke" {...ns} style={{ pointerEvents: 'none' }}>
                {an.kind}
              </text>
            </g>
          ))}
        {overlay && L.labels &&
          a.zones.map((z) => {
            const c = z.poly.reduce((s, p) => [s[0] + p[0] / z.poly.length, s[1] + p[1] / z.poly.length], [0, 0]);
            return (
              <text key={z.id} transform={`translate(${c[0]} ${c[1]}) scale(${1 / A} 1)`} fontSize={px(12)} textAnchor="middle" fill="#fff" stroke="#000" strokeWidth={0.5} paintOrder="stroke" {...ns} style={{ pointerEvents: 'none' }}>
                {z.id}
              </text>
            );
          })}
        {overlay && (tool === 'select' || tool === 'corner') && selCorner && (() => {
          const hp = radiusHandlePt(selCorner);
          return <ellipse cx={hp[0]} cy={hp[1]} rx={pxX(7)} ry={px(7)} fill={CORNER_COLOR} stroke="#fff" strokeWidth={2} {...ns} />;
        })()}
        {overlay && tool === 'select' && (
          <>
            {selZone && selZone.poly.map((p, i) => <ellipse key={i} cx={p[0]} cy={p[1]} rx={pxX(5)} ry={handleR} fill="#fff" stroke="#000" strokeWidth={1.5} {...ns} />)}
            {selWall && selWall.pts.map((p, i) => <ellipse key={i} cx={p[0]} cy={p[1]} rx={pxX(5)} ry={handleR} fill="#fff" stroke="#000" strokeWidth={1.5} {...ns} />)}
            {selDoor && [selDoor.a, selDoor.b].map((p, i) => <ellipse key={i} cx={p[0]} cy={p[1]} rx={pxX(5)} ry={handleR} fill="#fff" stroke={doorColor(selDoor.kind)} strokeWidth={2} {...ns} />)}
            {(selZone || selWall) &&
              (() => {
                const pts = selZone ? selZone.poly : selWall!.pts;
                const n = selZone ? pts.length : pts.length - 1;
                return Array.from({ length: n }, (_, i) => {
                  const s = pts[i];
                  const t = pts[(i + 1) % pts.length];
                  const bz = selZone ? bulgeAt(selZone, i) : 0;
                  const m: Pt = selZone ? arcApex(s, t, bz) : [(s[0] + t[0]) / 2, (s[1] + t[1]) / 2];
                  return <rect key={i} x={m[0] - pxX(3)} y={m[1] - px(3)} width={pxX(6)} height={px(6)} fill={bz ? CORNER_COLOR : '#000'} stroke="#fff" strokeWidth={1} {...ns} />;
                });
              })()}
          </>
        )}
        {overlay && ui.draft.length > 0 && (
          <g>
            <polyline
              points={[...ui.draft, ...(ui.cursor ? [ui.cursor] : [])].map((p) => p.join(',')).join(' ')}
              fill={tool === 'zone' ? KIND_COLOR[st().zoneKind] : 'none'}
              fillOpacity={0.25}
              stroke="#fff"
              strokeWidth={2}
              strokeDasharray="5 4"
              {...ns}
            />
            {ui.draft.map((p, i) => <ellipse key={i} cx={p[0]} cy={p[1]} rx={pxX(5)} ry={handleR} fill="#fff" stroke="#000" {...ns} />)}
          </g>
        )}
        {overlay && ui.draft.length === 0 && ui.cursor && tool !== 'select' && <ellipse cx={ui.cursor[0]} cy={ui.cursor[1]} rx={pxX(4)} ry={px(4)} fill="none" stroke="#fff" strokeWidth={1.5} {...ns} />}
      </g>
    </svg>
  );
}

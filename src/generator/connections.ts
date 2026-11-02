import { GRID_SIZE } from '../data/mapGeometry';
import type { TileEdge } from '../data/tileMetadata';
import { rotatedArcs, rotatedCells, rotatedEdgeStreets, type Arc } from '../data/tileZones';
import type { TileRotation } from '../data/types';
import type { EdgeSpan } from '../data/tileAnnotations/types';
import { rotatedConnectors } from '../data/tileAnnotations/rotate';
import { annotatedEdgesCompatible, approvedAnnotation, mixedEdgesCompatible } from './annotations';

/**
 * Data-derived tile-connection rules and the zone-level street graph.
 * Derived from every adjacency of the 70 map-ready library missions, see
 * `scripts/missions/analysis-connections.md`.
 *
 * Per facing edge pair (each edge = 3 zone cells, sampled at 6 sub-slots so
 * half-cell offsets work):
 * 1. both edges carry a street strip (`edgeStreets`) - compatible (thin
 *    strips may face building cells in the 3x3 grid);
 * 2. exactly one has a strip - compatible only when the other edge still
 *    has at least two asphalt street cells (the street runs on into a
 *    partly built-up edge);
 * 3. neither has a strip - every overlapping cell pair must be street-street,
 *    room-room or ground-ground (open/blocked);
 *    Building rule (all cases): a room cell never faces a street/open cell, a building
 *    side faces another building or nothing (board edge, hole of an irregular shape).
 *    A declared strip hugs the inside of its edge, so it is outside along the whole
 *    edge even where the 3x3 cell reads "room" (thin strips), and the one measured
 *    exception is a strip beside a partly built-up edge (rule 2: at most one room cell of
 *    the three, official wm-38 26R/22R);
 * 4. a painted corner arc facing a neighbour requires an asphalt street cell
 *    on the neighbour's facing corner.
 */

export interface TileRef {
  tileName: string;
  rotation: TileRotation;
}

export interface PlacedRef extends TileRef {
  gridX: number;
  gridY: number;
}

type Cls = 'S' | 'G' | 'R';
const EDGES: TileEdge[] = ['top', 'right', 'bottom', 'left'];

function edgeCells(t: TileRef, edge: TileEdge) {
  const g = rotatedCells(t.tileName, t.rotation);
  switch (edge) {
    case 'top': return g[0];
    case 'bottom': return g[2];
    case 'left': return g.map((r) => r[0]);
    case 'right': return g.map((r) => r[2]);
  }
}

const clsOf = (c: { kind: string; open: boolean }): Cls =>
  c.kind === 'room' ? 'R' : c.kind === 'street' && !c.open ? 'S' : 'G';

/** A face's facing edge as connector spans read from its 3x3 cells; a declared street strip is street along the whole edge. */
function cellSpans(t: TileRef, edge: TileEdge, strip: boolean): EdgeSpan[] {
  if (strip) return [{ from: 0, to: 1, kind: 'street' }];
  return edgeCells(t, edge).map((c, i): EdgeSpan => ({ from: i / 3, to: (i + 1) / 3, kind: c.kind === 'room' ? 'room' : clsOf(c) === 'S' ? 'street' : 'open' }));
}

/**
 * Mixed seam, the unannotated face's painted corner arcs (3x3 data): the annotated neighbour must carry (>= 75%) street on the
 * stretch facing the arc's corner cell, judged on its real connector spans.
 */
function plainArcsFaceStreet(a: TileRef, aEdge: TileEdge, b: TileRef, bEdge: TileEdge, offset: number): boolean {
  const fb = approvedAnnotation(b.tileName);
  const plainIsA = !approvedAnnotation(a.tileName);
  const plain = plainIsA ? a : b;
  const pEdge = plainIsA ? aEdge : bEdge;
  const other = plainIsA ? b : a;
  const oEdge = plainIsA ? bEdge : aEdge;
  const fo = plainIsA ? fb : approvedAnnotation(a.tileName);
  if (!fo) return true;
  const spans = rotatedConnectors(fo, other.rotation)[oEdge];
  const off = plainIsA ? offset : -offset; // the annotated face's shift along the edge relative to the plain one
  const arcs = rotatedArcs(plain.tileName, plain.rotation);
  for (const idx of [0, 2]) {
    const arc = arcCorner(pEdge, idx);
    if (!arc || !arcs.includes(arc)) continue;
    const lo = Math.max(idx / 3, off);
    const hi = Math.min((idx + 1) / 3, 1 + off);
    if (hi - lo < 1e-6) continue;
    let street = 0;
    for (let i = 0; i < 12; i++) {
      const t = lo + ((i + 0.5) / 12) * (hi - lo) - off;
      if (spans.some((s) => s.kind === 'street' && t >= s.from && t <= s.to)) street++;
    }
    if (street / 12 < 0.75) return false;
  }
  return true;
}

/** Which painted arc sits on the cell at index `idx` (0/2) along `edge`, if any. */
function arcCorner(edge: TileEdge, idx: number): Arc | null {
  if (idx === 1) return null;
  const end = idx === 0 ? 0 : 1;
  switch (edge) {
    case 'top': return end ? 'top-right' : 'top-left';
    case 'bottom': return end ? 'bottom-right' : 'bottom-left';
    case 'left': return end ? 'bottom-left' : 'top-left';
    case 'right': return end ? 'bottom-right' : 'top-right';
  }
}

/** Overlapping (cellIndexA, cellIndexB) pairs for B shifted `offset` cells along the edge. */
function slotPairs(offset: number): [number, number][] {
  const u = Math.round(offset * 6); // B starts u sixths after A
  const out: [number, number][] = [];
  const seen = new Set<string>();
  for (let s = Math.max(0, u); s < Math.min(6, 6 + u); s++) {
    const ia = Math.floor(s / 2);
    const ib = Math.floor((s - u) / 2);
    const k = `${ia},${ib}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push([ia, ib]);
    }
  }
  return out;
}

/**
 * Whether tile `a`'s `aEdge` may face tile `b`'s `bEdge` (b lies beyond that
 * edge). `offset` is b's shift along the edge in cells relative to a, in the
 * direction of increasing x (top/bottom edges) or y (left/right edges).
 */
export function edgesCompatible(
  a: TileRef,
  aEdge: TileEdge,
  b: TileRef,
  bEdge: TileEdge,
  offset: 0 | 0.5 | -0.5 = 0,
): boolean {
  // Both faces annotated (approved): decide from the edge connectors instead of the 3x3 cells.
  const annotated = annotatedEdgesCompatible(a, aEdge, b, bEdge, offset);
  if (annotated !== null) return annotated;
  const sa0 = rotatedEdgeStreets(a.tileName, a.rotation).includes(aEdge);
  const sb0 = rotatedEdgeStreets(b.tileName, b.rotation).includes(bEdge);
  const mixed = mixedEdgesCompatible(a, aEdge, b, bEdge, offset, cellSpans(a, aEdge, sa0), cellSpans(b, bEdge, sb0));
  if (mixed !== null) return mixed && plainArcsFaceStreet(a, aEdge, b, bEdge, offset);
  const ca = edgeCells(a, aEdge);
  const cb = edgeCells(b, bEdge);
  const sa = rotatedEdgeStreets(a.tileName, a.rotation).includes(aEdge);
  const sb = rotatedEdgeStreets(b.tileName, b.rotation).includes(bEdge);
  const pairs = slotPairs(offset);

  // Painted arcs: the facing cell must be asphalt.
  const arcsA = rotatedArcs(a.tileName, a.rotation);
  const arcsB = rotatedArcs(b.tileName, b.rotation);
  for (const [ia, ib] of pairs) {
    const aa = arcCorner(aEdge, ia);
    if (aa && arcsA.includes(aa) && clsOf(cb[ib]) !== 'S') return false;
    const ab = arcCorner(bEdge, ib);
    if (ab && arcsB.includes(ab) && clsOf(ca[ia]) !== 'S') return false;
  }

  // Both edges carry a strip: street along the whole of both (cells that read "room" are thin-strip art).
  if (sa && sb) return true;
  // One strip: the other edge must still have >= 2 asphalt cells, so at most one cell of it can be a building wall
  // flush against the strip (the measured 26R/22R exception).
  if (sa !== sb) {
    const other = sa ? cb : ca;
    return other.filter((c) => clsOf(c) === 'S').length >= 2;
  }
  // No strip: room faces room, street faces street, ground faces ground; a building side never touches the outside.
  // The only tolerated mismatch is a 3x3 artefact: a building edge inset by ~0.2 (Fort Hendrix 19R/21R) has a thin street at
  // each end that the 3x3 grid reads as a "room" corner cell. It needs a room-room pair in the middle of the same edge, and
  // both cells at a corner (an annotated face is judged on its real spans instead, `connectorsJoin`).
  const middleRooms = pairs.some(([ia, ib]) => ia === 1 && ib === 1 && clsOf(ca[1]) === 'R' && clsOf(cb[1]) === 'R');
  for (const [ia, ib] of pairs) {
    const x = clsOf(ca[ia]);
    const y = clsOf(cb[ib]);
    if (x === y) continue;
    if (middleRooms && ia !== 1 && ib !== 1 && ((x === 'S' && y === 'R') || (x === 'R' && y === 'S'))) continue;
    return false;
  }
  return true;
}

/** A whole-cell or half-cell edge adjacency between two tiles of a layout. */
export interface Adjacency {
  a: number;
  b: number;
  /** Edge of `a` facing `b` (always right or bottom) and the matching edge of `b`. */
  aEdge: TileEdge;
  bEdge: TileEdge;
  /** b's shift along the edge relative to a (cells; multiples of 0.5, |x| < 1). */
  offset: number;
}

const U = 6; // sixths of a cell
const sixths = (v: number) => Math.round(v * U);

/** Every pair of tiles sharing (part of) an edge. Each pair appears once. */
export function tileAdjacencies(tiles: { gridX: number; gridY: number }[]): Adjacency[] {
  const out: Adjacency[] = [];
  for (let i = 0; i < tiles.length; i++) {
    for (let j = 0; j < tiles.length; j++) {
      if (i === j) continue;
      const a = tiles[i];
      const b = tiles[j];
      const ax = sixths(a.gridX), ay = sixths(a.gridY), bx = sixths(b.gridX), by = sixths(b.gridY);
      if (bx === ax + U && Math.min(ay, by) + U - Math.max(ay, by) > 0) {
        out.push({ a: i, b: j, aEdge: 'right', bEdge: 'left', offset: (by - ay) / U });
      } else if (by === ay + U && Math.min(ax, bx) + U - Math.max(ax, bx) > 0) {
        out.push({ a: i, b: j, aEdge: 'bottom', bEdge: 'top', offset: (bx - ax) / U });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Street graph
// ---------------------------------------------------------------------------

export interface StreetCell {
  id: number;
  /** Index into the tiles array. */
  tile: number;
  /** Row / column in the *rendered* (rotated) 3x3 grid. */
  row: number;
  col: number;
  /** Centre of the cell in world px. */
  x: number;
  y: number;
}

/** A street leaving the board: zone cell on the outer boundary + world point. */
export interface StreetMouth {
  tile: number;
  edge: TileEdge;
  cells: StreetCell[];
  x: number;
  y: number;
}

export interface StreetGraph {
  cells: StreetCell[];
  /** Neighbour cell ids per cell id. */
  adj: number[][];
  /** Cell ids per connected component, largest first. */
  components: number[][];
  /** Cells with at most one street neighbour and no free board-boundary side. */
  deadEnds: StreetCell[];
  /** Street mouths on the board boundary (a street running off the board). */
  mouths: StreetMouth[];
}

const ROT_EDGE_CELLS: Record<TileEdge, [number, number][]> = {
  top: [[0, 0], [0, 1], [0, 2]],
  bottom: [[2, 0], [2, 1], [2, 2]],
  left: [[0, 0], [1, 0], [2, 0]],
  right: [[0, 2], [1, 2], [2, 2]],
};

/** Inset (px) of a hugging street lane from the board edge, as in mapAnalysis. */
const LANE_INSET = 44;

export function streetGraph(tiles: PlacedRef[]): StreetGraph {
  const G = GRID_SIZE;
  const cellId = new Map<string, number>();
  const cells: StreetCell[] = [];
  const stripEdges = tiles.map((t) => new Set(rotatedEdgeStreets(t.tileName, t.rotation)));

  tiles.forEach((t, ti) => {
    const g = rotatedCells(t.tileName, t.rotation);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const onStrip =
          (r === 0 && stripEdges[ti].has('top')) ||
          (r === 2 && stripEdges[ti].has('bottom')) ||
          (c === 0 && stripEdges[ti].has('left')) ||
          (c === 2 && stripEdges[ti].has('right'));
        if (clsOf(g[r][c]) !== 'S' && !onStrip) continue;
        const id = cells.length;
        cellId.set(`${ti}:${r}:${c}`, id);
        cells.push({ id, tile: ti, row: r, col: c, x: (t.gridX + (c + 0.5) / 3) * G, y: (t.gridY + (r + 0.5) / 3) * G });
      }
    }
  });

  const adj: number[][] = cells.map(() => []);
  const link = (p: number | undefined, q: number | undefined) => {
    if (p === undefined || q === undefined || adj[p].includes(q)) return;
    adj[p].push(q);
    adj[q].push(p);
  };
  tiles.forEach((_, ti) => {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        link(cellId.get(`${ti}:${r}:${c}`), cellId.get(`${ti}:${r}:${c + 1}`));
        link(cellId.get(`${ti}:${r}:${c}`), cellId.get(`${ti}:${r + 1}:${c}`));
      }
    }
  });

  const covered = tiles.map(() => ({ top: new Set<number>(), right: new Set<number>(), bottom: new Set<number>(), left: new Set<number>() }));
  for (const adjc of tileAdjacencies(tiles)) {
    const pairs = slotPairs(adjc.offset);
    for (const [ia, ib] of pairs) {
      const [ra, ca] = ROT_EDGE_CELLS[adjc.aEdge][ia];
      const [rb, cb] = ROT_EDGE_CELLS[adjc.bEdge][ib];
      link(cellId.get(`${adjc.a}:${ra}:${ca}`), cellId.get(`${adjc.b}:${rb}:${cb}`));
      covered[adjc.a][adjc.aEdge].add(ia);
      covered[adjc.b][adjc.bEdge].add(ib);
    }
  }
  // A cell side is "free" when no tile lies beyond it (partial cover of a cell still counts as covered).
  const sideFree = (ti: number, edge: TileEdge, idx: number) => !covered[ti][edge].has(idx);

  // Connected components.
  const comp = new Array<number>(cells.length).fill(-1);
  const components: number[][] = [];
  for (const cell of cells) {
    if (comp[cell.id] >= 0) continue;
    const stack = [cell.id];
    comp[cell.id] = components.length;
    const list: number[] = [];
    while (stack.length) {
      const x = stack.pop()!;
      list.push(x);
      for (const y of adj[x]) if (comp[y] < 0) { comp[y] = components.length; stack.push(y); }
    }
    components.push(list);
  }
  components.sort((p, q) => q.length - p.length);

  // Board-boundary sides and mouths.
  const hasFreeSide = new Set<number>();
  const freeSide = new Set<string>();
  tiles.forEach((_, ti) => {
    for (const edge of EDGES) {
      ROT_EDGE_CELLS[edge].forEach(([r, c], idx) => {
        const id = cellId.get(`${ti}:${r}:${c}`);
        if (id === undefined || !sideFree(ti, edge, idx)) return;
        hasFreeSide.add(id);
        freeSide.add(`${id}:${edge}`);
      });
    }
  });

  const inset = G / 2 - LANE_INSET;
  /** Coordinate of a cell's street lane along the board side `edge` (x for top/bottom, y for left/right). */
  const lanePos = (cell: StreetCell, edge: TileEdge): number => {
    const t = tiles[cell.tile];
    const horizontal = edge === 'top' || edge === 'bottom';
    if (horizontal) {
      if (cell.col === 0 && stripEdges[cell.tile].has('left')) return t.gridX * G + inset;
      if (cell.col === 2 && stripEdges[cell.tile].has('right')) return (t.gridX + 1) * G - inset;
      return cell.x;
    }
    if (cell.row === 0 && stripEdges[cell.tile].has('top')) return t.gridY * G + inset;
    if (cell.row === 2 && stripEdges[cell.tile].has('bottom')) return (t.gridY + 1) * G - inset;
    return cell.y;
  };

  const mouths: StreetMouth[] = [];
  tiles.forEach((t, ti) => {
    for (const edge of EDGES) {
      const run: StreetCell[] = [];
      const flush = () => {
        if (!run.length) return;
        const along = new Set<number>();
        for (const cell of run) along.add(lanePos(cell, edge));
        // Lanes of a facing strip in the neighbouring tile belong to the same boulevard.
        for (const cell of run) {
          for (const q of adj[cell.id]) {
            const qc = cells[q];
            if (qc.tile !== ti && freeSide.has(`${q}:${edge}`)) along.add(lanePos(qc, edge));
          }
        }
        const vals = [...along];
        const mean = vals.reduce((x, y) => x + y, 0) / vals.length;
        const horizontal = edge === 'top' || edge === 'bottom';
        const fixed =
          edge === 'top' ? t.gridY * G + inset
          : edge === 'bottom' ? (t.gridY + 1) * G - inset
          : edge === 'left' ? t.gridX * G + inset
          : (t.gridX + 1) * G - inset;
        mouths.push({ tile: ti, edge, cells: [...run], x: horizontal ? mean : fixed, y: horizontal ? fixed : mean });
        run.length = 0;
      };
      ROT_EDGE_CELLS[edge].forEach(([r, c], idx) => {
        const id = cellId.get(`${ti}:${r}:${c}`);
        // Mouths only where the street runs *off* the board, not along its edge.
        if (id === undefined || !sideFree(ti, edge, idx) || stripEdges[ti].has(edge)) flush();
        else run.push(cells[id]);
      });
      flush();
    }
  });

  // Merge mouths of neighbouring tiles that continue one another along the same
  // board side (two facing lane strips form one boulevard).
  const merged: StreetMouth[] = [];
  const used = new Array<boolean>(mouths.length).fill(false);
  for (let i = 0; i < mouths.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const group = [mouths[i]];
    for (let k = 0; k < group.length; k++) {
      for (let j = 0; j < mouths.length; j++) {
        if (used[j] || mouths[j].edge !== group[k].edge) continue;
        if (group[k].cells.some((p) => mouths[j].cells.some((q) => adj[p.id].includes(q.id)))) {
          used[j] = true;
          group.push(mouths[j]);
        }
      }
    }
    merged.push({
      tile: group[0].tile,
      edge: group[0].edge,
      cells: group.flatMap((m) => m.cells),
      x: group.reduce((a, m) => a + m.x, 0) / group.length,
      y: group.reduce((a, m) => a + m.y, 0) / group.length,
    });
  }

  const deadEnds = cells.filter((c) => adj[c.id].length <= 1 && !hasFreeSide.has(c.id));
  return { cells, adj, components, deadEnds, mouths: merged };
}

/** Connected components of street cells (cell ids), largest first. */
export function connectedComponents(g: StreetGraph): number[][] {
  return g.components;
}

/** Street cells that end in a wall: at most one street neighbour and open to no board edge. */
export function deadEnds(g: StreetGraph): StreetCell[] {
  return g.deadEnds;
}

/** Streets that run off the board boundary (Spawn / Exit candidates). */
export function boardEdgeMouths(g: StreetGraph): StreetMouth[] {
  return g.mouths;
}

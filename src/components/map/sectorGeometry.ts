import type { MapSector, PlacedTile, SectorRect } from '../../data/types';
import { GRID_SIZE } from '../../data/mapGeometry';
import { tileRect } from './tileDiagram';

export interface Point {
  x: number;
  y: number;
}

// Edges are rounded to 0.01px everywhere a rect is produced: a brush cell
// of a 128px tile split 5 ways is 25.6px and a narrow tile's strip is
// 42.666...px, so unrounded float sums would leave sub-pixel slivers (and
// failed exact-equality merges) between cells that are meant to abut.
const round = (v: number) => Math.round(v * 100) / 100;

/**
 * The brush cell under a world-px point: finds the tile there via
 * `tileRect` (its real rendered rect - narrow/rotated tiles and lane
 * offsets included, not the full logical cell) and splits THAT rect into
 * `divisions x divisions`. The grid is tile-relative on purpose, so a tile
 * sitting at a half-cell offset (or a narrow strip) still gets clean cells
 * instead of a grid anchored to the map origin cutting through it.
 * Returns null off any tile. Later tiles win on (rejected-in-UI) overlaps.
 */
export function brushCellAt(
  tiles: PlacedTile[],
  worldX: number,
  worldY: number,
  divisions: number,
  gridSize = GRID_SIZE,
): SectorRect | null {
  for (let t = tiles.length - 1; t >= 0; t--) {
    const r = tileRect(tiles[t], gridSize);
    if (worldX < r.left || worldX >= r.right || worldY < r.top || worldY >= r.bottom) continue;
    const cw = (r.right - r.left) / divisions;
    const ch = (r.bottom - r.top) / divisions;
    const i = Math.min(divisions - 1, Math.floor((worldX - r.left) / cw));
    const j = Math.min(divisions - 1, Math.floor((worldY - r.top) / ch));
    // Round the EDGES then derive w/h, so neighbouring cells share an
    // identical rounded edge value rather than each rounding its own width.
    const x0 = round(r.left + i * cw);
    const x1 = round(r.left + (i + 1) * cw);
    const y0 = round(r.top + j * ch);
    const y1 = round(r.top + (j + 1) * ch);
    return { x: x0, y: y0, w: round(x1 - x0), h: round(y1 - y0) };
  }
  return null;
}

interface Grid {
  xs: number[];
  ys: number[];
  // occ[row][col] covers [xs[col], xs[col+1]) x [ys[row], ys[row+1]).
  occ: boolean[][];
}

const uniqueSorted = (vals: number[]) => [...new Set(vals)].sort((a, b) => a - b);

/** Compressed grid over every distinct x/y edge in `rects` (+ `extra`),
 * with the cells covered by `rects` marked occupied. */
function buildGrid(rects: SectorRect[], extra: SectorRect[] = []): Grid {
  const all = [...rects, ...extra];
  const xs = uniqueSorted(all.flatMap((r) => [round(r.x), round(r.x + r.w)]));
  const ys = uniqueSorted(all.flatMap((r) => [round(r.y), round(r.y + r.h)]));
  const occ = ys.slice(0, -1).map(() => xs.slice(0, -1).map(() => false));
  for (const r of rects) mark(xs, ys, occ, r, true);
  return { xs, ys, occ };
}

function mark(xs: number[], ys: number[], occ: boolean[][], rect: SectorRect, value: boolean) {
  const c0 = xs.indexOf(round(rect.x));
  const c1 = xs.indexOf(round(rect.x + rect.w));
  const r0 = ys.indexOf(round(rect.y));
  const r1 = ys.indexOf(round(rect.y + rect.h));
  for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) occ[r][c] = value;
}

/**
 * Adds/removes one brush cell to/from a sector's rects and returns the
 * re-normalized (non-overlapping, row-runs merged vertically) result.
 * Works on a compressed grid of all distinct edges, so cells of different
 * brush resolutions (the App Setting can change mid-campaign) coexist.
 */
export function applyCell(rects: SectorRect[], cell: SectorRect, mode: 'add' | 'remove'): SectorRect[] {
  const { xs, ys, occ } = buildGrid(rects, [cell]);
  mark(xs, ys, occ, cell, mode === 'add');
  return gridToRects({ xs, ys, occ });
}

function gridToRects({ xs, ys, occ }: Grid): SectorRect[] {
  const out: SectorRect[] = [];
  // Open rects from the previous row, keyed by their column run, so an
  // identical run in the next row grows them downward instead of emitting
  // a new rect.
  let open = new Map<string, SectorRect>();
  for (let r = 0; r < occ.length; r++) {
    const next = new Map<string, SectorRect>();
    let c = 0;
    while (c < occ[r].length) {
      if (!occ[r][c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < occ[r].length && occ[r][c]) c++;
      const key = `${start}:${c}`;
      const prev = open.get(key);
      if (prev) {
        prev.h = round(ys[r + 1] - prev.y);
        next.set(key, prev);
      } else {
        const rect: SectorRect = {
          x: xs[start],
          y: ys[r],
          w: round(xs[c] - xs[start]),
          h: round(ys[r + 1] - ys[r]),
        };
        out.push(rect);
        next.set(key, rect);
      }
    }
    open = next;
  }
  return out;
}

/** True when every part of `cell` is already covered by `rects`. */
export function sectorContainsCell(rects: SectorRect[], cell: SectorRect): boolean {
  if (rects.length === 0) return false;
  const { xs, ys, occ } = buildGrid(rects, [cell]);
  const c0 = xs.indexOf(round(cell.x));
  const c1 = xs.indexOf(round(cell.x + cell.w));
  const r0 = ys.indexOf(round(cell.y));
  const r1 = ys.indexOf(round(cell.y + cell.h));
  for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) if (!occ[r][c]) return false;
  return true;
}

/**
 * Boundary of the rects' union as closed polygons (outer loop plus one per
 * hole), collinear vertices dropped. Same edge-cancellation idea as
 * getMapOutlineSegments (only edges between an occupied and an empty cell
 * survive), but chained into loops so a single SVG <path> dash pattern
 * flows continuously around corners instead of restarting per segment.
 */
export function traceSectorLoops(rects: SectorRect[]): Point[][] {
  if (rects.length === 0) return [];
  const { xs, ys, occ } = buildGrid(rects);
  const filled = (r: number, c: number) => !!occ[r]?.[c];
  // Directed boundary edges between grid VERTEX indices, wound so the
  // interior is on the right; keyed by start vertex.
  const edges = new Map<string, [number, number][]>();
  const add = (c0: number, r0: number, c1: number, r1: number) => {
    const k = `${c0},${r0}`;
    (edges.get(k) ?? edges.set(k, []).get(k)!).push([c1, r1]);
  };
  for (let r = 0; r < occ.length; r++) {
    for (let c = 0; c < occ[r].length; c++) {
      if (!occ[r][c]) continue;
      if (!filled(r - 1, c)) add(c, r, c + 1, r);
      if (!filled(r, c + 1)) add(c + 1, r, c + 1, r + 1);
      if (!filled(r + 1, c)) add(c + 1, r + 1, c, r + 1);
      if (!filled(r, c - 1)) add(c, r + 1, c, r);
    }
  }

  const loops: Point[][] = [];
  for (const [startKey, startList] of edges) {
    while (startList.length > 0) {
      const [sc, sr] = startKey.split(',').map(Number);
      const verts: [number, number][] = [[sc, sr]];
      let [cc, cr] = startList.pop()!;
      // Bounded by the edge count - a malformed (non-closing) chain can't
      // spin forever.
      for (let guard = 0; guard < 100000; guard++) {
        if (cc === sc && cr === sr) break;
        verts.push([cc, cr]);
        const list = edges.get(`${cc},${cr}`);
        if (!list || list.length === 0) break;
        [cc, cr] = list.pop()!;
      }
      const pts = verts.map(([c, r]) => ({ x: xs[c], y: ys[r] }));
      const simplified = pts.filter((p, i) => {
        const a = pts[(i + pts.length - 1) % pts.length];
        const b = pts[(i + 1) % pts.length];
        return !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y));
      });
      if (simplified.length >= 3) loops.push(simplified);
    }
  }
  return loops;
}

/**
 * Splits closed outline loops into individual dash polylines, laid out PER
 * EDGE (corner to corner) instead of with one SVG stroke-dasharray running
 * around the whole loop: each edge gets a whole number of periods (its
 * length / `period`, rounded, min 1) with a HALF dash at each end, so every
 * corner's two half dashes join into one L-shaped dash, whatever the edge
 * lengths. A single global dasharray only does that by luck - any edge that
 * isn't an exact multiple of the period shifts the phase and leaves corners
 * as gaps or one-sided stubs. Corner dashes are 3-point polylines (end
 * half, corner, start half); mid-edge dashes are 2-point lines.
 */
export function sectorDashes(loops: Point[][], period: number, dashRatio = 0.6): Point[][] {
  const out: Point[][] = [];
  for (const loop of loops) {
    const m = loop.length;
    const edges = loop.map((a, i) => {
      const b = loop[(i + 1) % m];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.round(len / period));
      const p = len / n;
      return { a, b, len, n, p, half: (p * dashRatio) / 2, ux: (b.x - a.x) / len, uy: (b.y - a.y) / len };
    });
    const at = (e: (typeof edges)[number], t: number): Point => ({ x: e.a.x + e.ux * t, y: e.a.y + e.uy * t });
    edges.forEach((e, i) => {
      for (let k = 1; k < e.n; k++) out.push([at(e, k * e.p - e.half), at(e, k * e.p + e.half)]);
      // Corner dash at this edge's END vertex, continuing onto the next edge.
      const next = edges[(i + 1) % m];
      out.push([at(e, e.len - e.half), e.b, at(next, next.half)]);
    });
  }
  return out;
}

/** Lengthens a dash polyline by `by` at both ends along its end segments -
 * the black frame under a yellow dash, so the dash gets black end caps. */
export function extendDash(dash: Point[], by: number): Point[] {
  const ext = (from: Point, to: Point): Point => {
    const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: to.x + ((to.x - from.x) / len) * by, y: to.y + ((to.y - from.y) / len) * by };
  };
  return [ext(dash[1], dash[0]), ...dash.slice(1, -1), ext(dash[dash.length - 2], dash[dash.length - 1])];
}

/** Where a sector's label sits: its stored position, else the center of
 * its best-fitting rect. Null for a sector with nothing painted yet. */
export function sectorLabelPoint(sector: MapSector): Point | null {
  if (sector.labelX !== undefined && sector.labelY !== undefined) {
    return { x: sector.labelX, y: sector.labelY };
  }
  // Largest area, but tall-and-thin rects are penalized by their aspect
  // ratio: the label is a wide horizontal word, so centering it on a
  // one-cell-wide column (often the largest rect of an L-shape) pushes most
  // of the text outside the sector - and off the map edge for a column
  // along the border (seen in browser verification).
  const score = (r: SectorRect) => r.w * r.h * Math.min(1, r.w / r.h);
  let best: SectorRect | null = null;
  for (const r of sector.rects) if (!best || score(r) > score(best)) best = r;
  return best ? { x: best.x + best.w / 2, y: best.y + best.h / 2 } : null;
}

/** First unused "<prefix> A".."<prefix> Z" (falls back to a numbered name
 * once all 26 are taken). */
export function nextSectorName(existing: MapSector[], prefix: string): string {
  const used = new Set(existing.map((s) => s.name.trim().toLowerCase()));
  for (let i = 0; i < 26; i++) {
    const name = `${prefix} ${String.fromCharCode(65 + i)}`;
    if (!used.has(name.toLowerCase())) return name;
  }
  return `${prefix} ${existing.length + 1}`;
}

/** Sectors with something painted - the only ones that render/list. */
export const nonEmptySectors = (sectors: MapSector[] | undefined): MapSector[] =>
  (sectors ?? []).filter((s) => s.rects.length > 0);

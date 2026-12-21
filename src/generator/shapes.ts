/**
 * Board-shape catalogue for the procedural map generator. A shape is a set
 * of tile positions (`gridX`, `gridY`, multiples of 0.5) normalised so the
 * bounding box starts at (0, 0). Tiles never overlap and the shape is
 * connected by edge adjacency (a half-cell overlap counts, as in wm-48).
 *
 * Internally everything is integer half cells (a tile occupies [X, X+2)).
 * Shapes are deduplicated as cell sets (translation only): every rotation /
 * mirror of an asymmetric shape is returned as its own option.
 *
 * `cols` / `rows` are the bounding box rounded up to whole cells (a brick
 * row of 2 tiles shifted by half a cell is 3 columns wide).
 */

export type ShapeFamily =
  | 'rectangle'
  | 'L'
  | 'T'
  | 'S'
  | 'plus'
  | 'U'
  | 'staircase'
  | 'half-diagonal'
  | 'brick'
  | 'official';

export interface ShapeCell {
  gridX: number;
  gridY: number;
}

export interface BoardShape {
  cells: ShapeCell[];
  cols: number;
  rows: number;
  tileCount: number;
  family: ShapeFamily;
  /** Library mission id when this exact shape occurs in an official mission. */
  source?: string;
}

export interface ShapeQuery {
  minCols: number;
  minRows: number;
  maxCols: number;
  maxRows: number;
  kind: 'rectangular' | 'irregular' | 'any';
}

type P = [number, number]; // half-cell units

/**
 * Non-rectangular boards found in the map-ready official library (each
 * separate board of a multi-board mission on its own). Verified against the
 * library by `shapes.test.ts`. The `plus` entry is the exception: its mission
 * is no longer in the library, the shape stays so seeded maps do not change.
 */
export const OFFICIAL_SHAPES: { source: string; cells: P[] }[] = [
  { source: 'plus', cells: [[2, 0], [0, 2], [2, 2], [4, 2], [2, 4]] }, // plus / cross
  { source: 'wm-30', cells: [[2, 0], [0, 2], [2, 2]] }, // L-tromino
  { source: 'wm-30', cells: [[0, 0], [2, 0], [2, 2]] }, // L-tromino (other orientation)
  { source: 'wm-48', cells: [[0, 0], [1, 2], [2, 4]] }, // half-offset diagonal
  { source: 'wm-17', cells: [[0, 2], [2, 0], [2, 2], [4, 2]] }, // T-tetromino (map-ready since the 4V fix)
  { source: 'wm-18', cells: [[0, 0], [0, 2], [0, 4], [2, 2], [2, 4]] }, // P-pentomino
  { source: 'wm-52', cells: [[0, 0], [0, 2], [2, 0], [2, 2], [4, 1]] }, // 2x2 block plus a half-offset tile on the right
];

const MAX_DIM = 8;

function normalize(cells: P[]): P[] {
  const mx = Math.min(...cells.map((c) => c[0]));
  const my = Math.min(...cells.map((c) => c[1]));
  return cells.map(([x, y]): P => [x - mx, y - my]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

const keyOf = (cells: P[]) => cells.map((c) => `${c[0]},${c[1]}`).join(';');

/** All 8 rotations / reflections (translation is normalised away afterwards). */
function orientations(cells: P[]): P[][] {
  const out: P[][] = [];
  for (const swap of [false, true]) {
    for (const sx of [1, -1]) {
      for (const sy of [1, -1]) {
        out.push(cells.map(([x, y]): P => (swap ? [sx * y, sy * x] : [sx * x, sy * y])));
      }
    }
  }
  return out;
}

export function isConnected(cells: P[]): boolean {
  if (cells.length === 0) return false;
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length) {
    const i = stack.pop()!;
    for (let j = 0; j < cells.length; j++) {
      if (seen.has(j)) continue;
      const dx = Math.abs(cells[i][0] - cells[j][0]);
      const dy = Math.abs(cells[i][1] - cells[j][1]);
      if ((dx === 2 && dy < 2) || (dy === 2 && dx < 2)) {
        seen.add(j);
        stack.push(j);
      }
    }
  }
  return seen.size === cells.length;
}

function hasOverlap(cells: P[]): boolean {
  for (let i = 0; i < cells.length; i++) {
    for (let j = i + 1; j < cells.length; j++) {
      if (Math.abs(cells[i][0] - cells[j][0]) < 2 && Math.abs(cells[i][1] - cells[j][1]) < 2) return true;
    }
  }
  return false;
}

function toShape(cells: P[], family: ShapeFamily, source?: string): BoardShape {
  const c = normalize(cells);
  const w = Math.max(...c.map((p) => p[0])) + 2;
  const h = Math.max(...c.map((p) => p[1])) + 2;
  return {
    cells: c.map(([x, y]) => ({ gridX: x / 2, gridY: y / 2 })),
    cols: Math.ceil(w / 2),
    rows: Math.ceil(h / 2),
    tileCount: c.length,
    family,
    ...(source ? { source } : {}),
  };
}

const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

/** Base (single-orientation) shapes of each generated family. */
function baseShapes(dim: number): { family: ShapeFamily; cells: P[] }[] {
  const out: { family: ShapeFamily; cells: P[] }[] = [];
  const add = (family: ShapeFamily, cells: P[]) => out.push({ family, cells: cells.map(([x, y]): P => [x * 2, y * 2]) });
  const D = range(1, dim);
  for (const c of D) {
    for (const r of D) {
      const cells: P[] = [];
      for (let y = 0; y < r; y++) for (let x = 0; x < c; x++) cells.push([x, y]);
      add('rectangle', cells);
    }
  }
  for (const c of range(2, dim)) {
    for (const r of range(2, dim)) {
      const cells: P[] = [];
      for (let x = 0; x < c; x++) cells.push([x, r - 1]);
      for (let y = 0; y < r - 1; y++) cells.push([0, y]);
      add('L', cells);
    }
  }
  for (const c of range(3, dim).filter((v) => v % 2 === 1)) {
    for (const r of range(2, dim)) {
      const cells: P[] = [];
      for (let x = 0; x < c; x++) cells.push([x, 0]);
      for (let y = 1; y < r; y++) cells.push([(c - 1) / 2, y]);
      add('T', cells);
    }
  }
  for (const c of range(3, dim)) {
    const cells: P[] = [];
    for (let x = 1; x < c; x++) cells.push([x, 0]);
    for (let x = 0; x < c - 1; x++) cells.push([x, 1]);
    add('S', cells);
  }
  for (let k = 1; 2 * k + 1 <= dim; k++) {
    const cells: P[] = [[k, k]];
    for (let i = 1; i <= k; i++) cells.push([k - i, k], [k + i, k], [k, k - i], [k, k + i]);
    add('plus', cells);
  }
  for (const c of range(3, dim)) {
    for (const r of range(2, dim)) {
      const cells: P[] = [];
      for (let x = 0; x < c; x++) cells.push([x, r - 1]);
      for (let y = 0; y < r - 1; y++) cells.push([0, y], [c - 1, y]);
      add('U', cells);
    }
  }
  // Whole-cell staircase: right, down, right, down ... paths.
  for (let m = 3; m <= 2 * dim; m++) {
    const cells: P[] = [[0, 0]];
    let x = 0;
    let y = 0;
    for (let i = 1; i < m; i++) {
      if (i % 2 === 1) x++;
      else y++;
      cells.push([x, y]);
    }
    add('staircase', cells);
  }
  // Half-offset diagonal (wm-48): one tile per row, drifting half a cell each row.
  for (let n = 2; n <= dim; n++) {
    out.push({ family: 'half-diagonal', cells: range(0, n - 1).map((i): P => [i, i * 2]) });
  }
  // Brick rows: alternate rows shifted by half a cell.
  for (const c of D) {
    for (const r of range(2, dim)) {
      const cells: P[] = [];
      for (let row = 0; row < r; row++) for (let i = 0; i < c; i++) cells.push([i * 2 + (row % 2), row * 2]);
      out.push({ family: 'brick', cells });
    }
  }
  return out;
}

const cache = new Map<number, BoardShape[]>();

/** Every distinct shape (all orientations) whose bounding box fits `dim` x `dim`. */
function allShapes(dim: number): BoardShape[] {
  const hit = cache.get(dim);
  if (hit) return hit;
  const seen = new Map<string, BoardShape>();
  const put = (cells: P[], family: ShapeFamily, source?: string) => {
    if (cells.length < 2 || hasOverlap(cells) || !isConnected(cells)) return;
    const k = keyOf(normalize(cells));
    const prev = seen.get(k);
    if (prev) {
      if (source && !prev.source) prev.source = source;
      return;
    }
    seen.set(k, toShape(cells, family, source));
  };
  for (const { family, cells } of baseShapes(dim)) {
    for (const o of orientations(cells)) put(o, family);
  }
  for (const s of OFFICIAL_SHAPES) {
    // Only the orientation actually published carries the source id.
    put(s.cells, 'official', s.source);
  }
  const list = [...seen.values()].filter((s) => s.cols <= dim && s.rows <= dim);
  cache.set(dim, list);
  return list;
}

export function isRectangular(s: BoardShape): boolean {
  return s.cells.every((c) => c.gridX % 1 === 0 && c.gridY % 1 === 0) && s.tileCount === s.cols * s.rows;
}

/** Distinct shapes whose bounding box lies in the given range (see file comment). */
export function shapesInRange(q: ShapeQuery): BoardShape[] {
  const dim = Math.min(MAX_DIM, Math.max(q.maxCols, q.maxRows));
  return allShapes(dim).filter(
    (s) =>
      s.cols >= q.minCols &&
      s.cols <= q.maxCols &&
      s.rows >= q.minRows &&
      s.rows <= q.maxRows &&
      (q.kind === 'any' || (q.kind === 'rectangular') === isRectangular(s)),
  );
}

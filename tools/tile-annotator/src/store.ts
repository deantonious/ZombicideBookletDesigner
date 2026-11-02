import { create } from 'zustand';
import type { Anchor, AnchorKind, FaceAnnotation, FaceReview, FaceStatus, ZoneKind } from '../../../src/data/tileAnnotations/types';
import { normalizeFace } from '../../../src/data/tileAnnotations/doorways';
import { TILE_CATALOG } from '../../../src/data/tileAnnotations/catalog';
import { emptyEdges } from '../../../src/data/tileAnnotations/types';
import { buildReview, workFromReview, type Work } from './review';

type DirHandle = FileSystemDirectoryHandle;
export type Tool = 'select' | 'zone' | 'doorway' | 'wall' | 'anchor' | 'corner';
export type Sel = { type: 'zone' | 'doorway' | 'wall' | 'anchor' | 'span' | 'corner'; id: string } | null;

// The repo's own proposals/reviews are bundled at dev time, so the tool works without picking anything.
const proposalFiles = import.meta.glob<FaceAnnotation>('../../../scripts/tiles/proposals/*.json', { eager: true, import: 'default' });
const nameOf = (p: string) => p.replace(/^.*\/(.+)\.json$/, '$1');

// All catalog faces in catalog order (2E first, then each game/expansion); unknown ingested ids go last.
const CATALOG_INDEX = new Map(TILE_CATALOG.map((f, i) => [f.id, i]));
const faceOrder = (a: string, b: string) => (CATALOG_INDEX.get(a) ?? 1e9) - (CATALOG_INDEX.get(b) ?? 1e9) || a.localeCompare(b);

/** What a face without a proposal starts as: nothing drawn yet. */
export function emptyProposal(face: string): FaceAnnotation {
  return {
    schemaVersion: 1,
    face,
    status: 'unannotated',
    revision: 0,
    confidence: 'low',
    notes: 'Not annotated yet: drawn from scratch in the annotator.',
    zones: [],
    doorways: [],
    walls: [],
    anchors: [],
    edges: emptyEdges(),
  };
}

export interface TileFilter {
  /** `all`, `2e` or a game id. */
  game: string;
  /** `all` or an expansion id of the game. */
  exp: string;
  status: FaceStatus | 'all';
}
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

const LS = 'tile-annotator/work/v1';
const LS_FILTER = 'tile-annotator/filter/v1';
const DEFAULT_FILTER: TileFilter = { game: 'all', exp: 'all', status: 'all' };
function loadFilter(): TileFilter {
  try {
    return { ...DEFAULT_FILTER, ...(JSON.parse(localStorage.getItem(LS_FILTER) ?? '{}') as Partial<TileFilter>) };
  } catch {
    return DEFAULT_FILTER;
  }
}
export function saveFilter(f: TileFilter) {
  try {
    localStorage.setItem(LS_FILTER, JSON.stringify(f));
  } catch {
    /* storage blocked: the filter just resets on reload */
  }
}
function loadSaved(): Record<string, Work> {
  try {
    // Local work saved before the exterior/interior doorway kinds used `street` / `room`: read them as the new values.
    const w = JSON.parse(localStorage.getItem(LS) ?? '{}') as Record<string, Work>;
    for (const k of Object.keys(w)) if (w[k]?.annotation) w[k] = { ...w[k], annotation: normalizeFace(w[k].annotation) };
    return w;
  } catch {
    return {};
  }
}
let saveTimer: number | undefined;
let toastClear: number | undefined;
function persist(work: Record<string, Work>) {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(LS, JSON.stringify(work));
    } catch {
      /* storage blocked or full: work stays in memory */
    }
  }, 400);
}

interface History {
  past: FaceAnnotation[];
  future: FaceAnnotation[];
}

interface State {
  proposals: Record<string, FaceAnnotation>;
  work: Record<string, Work>;
  faces: string[];
  /** Overview filters (kept when a face is open). */
  filter: TileFilter;
  /** The visible (filtered) list of the overview: the order Space / Ctrl+S walks. */
  order: string[];
  face: string | null;
  tool: Tool;
  zoneKind: ZoneKind;
  anchorKind: AnchorKind;
  sel: Sel;
  history: Record<string, History>;
  root: DirHandle | null;
  hiRes: Record<string, string>;
  useHiRes: boolean;
  toast: string;
  setToast(t: string): void;
  setFace(f: string | null): void;
  setTool(t: Tool): void;
  setSel(s: Sel): void;
  set(p: Partial<State>): void;
  /** Merge loaded proposals / reviews (reviews become work). */
  ingest(proposals: Record<string, FaceAnnotation>, reviews: Record<string, FaceReview>): void;
  /** Reviews found on disk (GET /api/reviews/tiles): they win over local work unless it has unsaved edits. */
  loadDisk(reviews: Record<string, FaceReview>): void;
  markSaved(face: string, savedAt: string): void;
  /** Record the art's aspect ratio without counting it as an edit. */
  setSize(face: string, size: { w: number; h: number }): void;
  ensureWork(face: string): Work;
  /** Snapshot for undo (call once at the start of a gesture). */
  snapshot(): void;
  /** Mutate the current annotation without a snapshot (during a drag). */
  live(fn: (a: FaceAnnotation) => void): void;
  /** Snapshot + mutate. */
  edit(fn: (a: FaceAnnotation) => void): void;
  undo(): void;
  redo(): void;
  patchWork(p: Partial<Work>): void;
  setItemComment(id: string, text: string): void;
  toggleAccepted(id: string): void;
  setStatus(s: FaceStatus): void;
  /** Back to the proposal, dropping the local work (the caller deletes the review file on disk). */
  resetFace(): void;
  /** Forget ALL local work of this tool (not the disk): back to the proposals. `prefs` also drops the saved overview filter. */
  resetAll(prefs: boolean): void;
  /** Count of faces with local work worth mentioning (edited, unsaved, or saved). */
  localWorkCount(): number;
  review(face: string): FaceReview | null;
  addAnchor(kind: AnchorKind, at: [number, number], zone: string): void;
}

function freshWork(p: FaceAnnotation): Work {
  return { annotation: clone(p), baseRevision: p.revision, comment: '', itemComments: {}, accepted: [], touched: false };
}

function initial() {
  const proposals: Record<string, FaceAnnotation> = {};
  for (const [p, v] of Object.entries(proposalFiles)) proposals[nameOf(p)] = normalizeFace(v);
  for (const f of TILE_CATALOG) if (!proposals[f.id]) proposals[f.id] = emptyProposal(f.id);
  const work = loadSaved();
  for (const f of Object.keys(work)) {
    // The AI revised the proposal after this work started (or it vanished): start over from the new revision.
    if (!proposals[f] || proposals[f].revision > work[f].baseRevision) delete work[f];
  }
  return { proposals, work };
}

/** Unused id across all item kinds. */
export function freshId(a: FaceAnnotation, prefix: string): string {
  const ids = new Set([...a.zones, ...a.doorways, ...a.walls, ...a.anchors, ...(a.corners ?? [])].map((x) => x.id));
  let n = 1;
  while (ids.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

export const useStore = create<State>((set, get) => {
  const { proposals, work } = initial();
  const cur = (): { w: Work; face: string } | null => {
    const face = get().face;
    return face && get().work[face] ? { w: get().work[face], face } : null;
  };
  const commitWork = (face: string, w: Work, dirty = true) => {
    const next = { ...get().work, [face]: { ...w, dirty } };
    set({ work: next });
    persist(next);
  };
  return {
    proposals,
    work,
    faces: Object.keys(proposals).sort(faceOrder),
    filter: loadFilter(),
    order: [],
    face: null,
    tool: 'select',
    zoneKind: 'room',
    anchorKind: 'objective',
    sel: null,
    history: {},
    root: null,
    hiRes: {},
    useHiRes: true,
    toast: '',
    setToast: (toast) => {
      set({ toast });
      window.clearTimeout(toastClear);
      if (toast) toastClear = window.setTimeout(() => set({ toast: '' }), 4500);
    },
    set: (p) => set(p),
    setFace: (face) => {
      if (face) get().ensureWork(face);
      set({ face, sel: null, tool: 'select' });
    },
    setTool: (tool) => set({ tool, sel: tool === 'select' ? get().sel : null }),
    setSel: (sel) => set({ sel }),
    ingest: (np, nr) => {
      const proposalsNext = { ...get().proposals, ...Object.fromEntries(Object.entries(np).map(([k, v]) => [k, normalizeFace(v)])) };
      const workNext = { ...get().work };
      for (const f of Object.keys(np)) {
        if (workNext[f] && np[f].revision > workNext[f].baseRevision) delete workNext[f];
      }
      for (const [f, r] of Object.entries(nr)) workNext[f] = { ...workFromReview(r), dirty: true };
      set({ proposals: proposalsNext, work: workNext, faces: Object.keys(proposalsNext).sort(faceOrder) });
      persist(workNext);
    },
    loadDisk: (reviews) => {
      const workNext = { ...get().work };
      for (const [f, r] of Object.entries(reviews)) {
        const p = get().proposals[f];
        if (!p || p.revision > r.proposalRevision) continue; // answered by a newer proposal
        const local = workNext[f];
        // Only unsaved local edits win: a saved local copy is a mirror of the disk, and the disk may have been edited
        // since (e.g. an agent approved the face without changing `reviewedAt`).
        if (local?.dirty) continue;
        workNext[f] = { ...workFromReview(r), saved: r.reviewedAt, dirty: false };
      }
      set({ work: workNext });
      persist(workNext);
    },
    markSaved: (face, savedAt) => {
      const w = get().work[face];
      if (!w) return;
      const next = { ...get().work, [face]: { ...w, saved: savedAt, dirty: false, touched: true } };
      set({ work: next });
      persist(next);
    },
    setSize: (face, size) => {
      const w = get().work[face];
      if (!w || w.annotation.size) return;
      const next = { ...get().work, [face]: { ...w, annotation: { ...w.annotation, size } } };
      set({ work: next });
      persist(next);
    },
    ensureWork: (face) => {
      const w = get().work[face];
      if (w) return w;
      const nw = freshWork(get().proposals[face]);
      commitWork(face, nw, false);
      return nw;
    },
    snapshot: () => {
      const c = cur();
      if (!c) return;
      const h = get().history[c.face] ?? { past: [], future: [] };
      set({ history: { ...get().history, [c.face]: { past: [...h.past.slice(-80), clone(c.w.annotation)], future: [] } } });
    },
    live: (fn) => {
      const c = cur();
      if (!c) return;
      const a = clone(c.w.annotation);
      fn(a);
      commitWork(c.face, { ...c.w, annotation: a, touched: true });
    },
    edit: (fn) => {
      get().snapshot();
      get().live(fn);
    },
    undo: () => {
      const c = cur();
      if (!c) return;
      const h = get().history[c.face];
      if (!h || h.past.length === 0) return;
      const prev = h.past[h.past.length - 1];
      set({ history: { ...get().history, [c.face]: { past: h.past.slice(0, -1), future: [...h.future, clone(c.w.annotation)] } } });
      commitWork(c.face, { ...c.w, annotation: prev });
    },
    redo: () => {
      const c = cur();
      if (!c) return;
      const h = get().history[c.face];
      if (!h || h.future.length === 0) return;
      const next = h.future[h.future.length - 1];
      set({ history: { ...get().history, [c.face]: { past: [...h.past, clone(c.w.annotation)], future: h.future.slice(0, -1) } } });
      commitWork(c.face, { ...c.w, annotation: next });
    },
    patchWork: (p) => {
      const c = cur();
      if (c) commitWork(c.face, { ...c.w, ...p, touched: true });
    },
    setItemComment: (id, text) => {
      const c = cur();
      if (!c) return;
      const ic = { ...c.w.itemComments };
      if (text) ic[id] = text;
      else delete ic[id];
      commitWork(c.face, { ...c.w, itemComments: ic, touched: true });
    },
    toggleAccepted: (id) => {
      const c = cur();
      if (!c) return;
      const acc = c.w.accepted.includes(id) ? c.w.accepted.filter((x) => x !== id) : [...c.w.accepted, id];
      commitWork(c.face, { ...c.w, accepted: acc, touched: true });
    },
    setStatus: (s) => {
      get().live((a) => {
        a.status = s;
      });
    },
    resetFace: () => {
      const c = cur();
      if (!c) return;
      get().snapshot();
      commitWork(c.face, freshWork(get().proposals[c.face]), false);
    },
    resetAll: (prefs) => {
      window.clearTimeout(saveTimer);
      try {
        localStorage.removeItem(LS);
        if (prefs) localStorage.removeItem(LS_FILTER);
      } catch {
        /* storage blocked: nothing was persisted anyway */
      }
      set({ work: {}, history: {}, face: null, sel: null, tool: 'select', filter: prefs ? DEFAULT_FILTER : get().filter });
    },
    localWorkCount: () => Object.values(get().work).filter((w) => w.touched || w.dirty || w.saved).length,
    review: (face) => {
      const w = get().work[face];
      return w ? buildReview(get().proposals[face], w) : null;
    },
    addAnchor: (kind, at, zone) => {
      get().edit((a) => {
        const id = freshId(a, kind);
        const an: Anchor = { id, kind, at, zone };
        a.anchors.push(an);
      });
    },
  };
});

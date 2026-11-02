import { create } from 'zustand';
import { buildMissionReview, workFromMissionReview, type MissionWork } from '../../../src/data/missionReview/review';
import type { MissionAnnotation, MissionReview, MissionStatus, MissionToken, MissionTile } from '../../../src/data/missionReview/types';

type DirHandle = FileSystemDirectoryHandle;
export type MissionSel = { type: 'tile' | 'token'; id: string } | null;
export type OverlayMode = 'off' | 'overlay' | 'blink';

// The repo's own proposals/reviews are bundled at dev time, so the tool works without picking anything.
const proposalFiles = import.meta.glob<MissionAnnotation>('../../../scripts/missions/review/proposals/*.json', { eager: true, import: 'default' });
const nameOf = (p: string) => p.replace(/^.*\/(.+)\.json$/, '$1');

const idOrder = (a: string, b: string) => {
  const key = (s: string) => {
    const m = /^([a-z]+)-?(\d*)([a-z]?)$/.exec(s);
    return m ? [['wm', 'kvm', 'kvmgn', 'dd'].indexOf(m[1]), Number(m[2] || 0), m[3]] : [9, 0, s];
  };
  const x = key(a);
  const y = key(b);
  return (x[0] as number) - (y[0] as number) || (x[1] as number) - (y[1] as number) || String(x[2]).localeCompare(String(y[2]));
};
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

const LS = 'mission-annotator/work/v1';
const LS_FILTER = 'mission-annotator/filter/v1';
export type MissionFilter = MissionStatus | 'all' | 'not-ready';
function loadFilter(): MissionFilter {
  try {
    return (localStorage.getItem(LS_FILTER) as MissionFilter | null) ?? 'all';
  } catch {
    return 'all';
  }
}
export function saveFilter(f: MissionFilter) {
  try {
    localStorage.setItem(LS_FILTER, f);
  } catch {
    /* storage blocked: the filter just resets on reload */
  }
}
function loadSaved(): Record<string, MissionWork> {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? '{}') as Record<string, MissionWork>;
  } catch {
    return {};
  }
}
let saveTimer: number | undefined;
let toastClear: number | undefined;
function persist(work: Record<string, MissionWork>) {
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
  past: MissionAnnotation[];
  future: MissionAnnotation[];
}

interface State {
  proposals: Record<string, MissionAnnotation>;
  work: Record<string, MissionWork>;
  ids: string[];
  /** Overview filter (kept so coming back from a mission shows the same list). */
  filter: MissionStatus | 'all' | 'not-ready';
  /** The visible (filtered) list of the overview: the order Space / Ctrl+S walks. */
  order: string[];
  id: string | null;
  sel: MissionSel;
  history: Record<string, History>;
  root: DirHandle | null;
  /** `<missionId>/<file>` -> object URL for map pictures picked via the folder picker. */
  mapUrls: Record<string, string>;
  overlay: OverlayMode;
  overlayOpacity: number;
  tilesOpacity: number;
  toast: string;
  setToast(t: string): void;
  setId(id: string | null): void;
  setSel(s: MissionSel): void;
  set(p: Partial<State>): void;
  ingest(proposals: Record<string, MissionAnnotation>, reviews: Record<string, MissionReview>): void;
  /** Reviews found on disk (GET /api/reviews/missions): they win over local work unless it has unsaved edits. */
  loadDisk(reviews: Record<string, MissionReview>): void;
  markSaved(id: string, savedAt: string): void;
  ensureWork(id: string): MissionWork;
  snapshot(): void;
  live(fn: (a: MissionAnnotation) => void): void;
  edit(fn: (a: MissionAnnotation) => void): void;
  undo(): void;
  redo(): void;
  patchWork(p: Partial<MissionWork>): void;
  setItemComment(id: string, text: string): void;
  toggleAccepted(id: string): void;
  setStatus(s: MissionStatus): void;
  resetMission(): void;
  /** Forget ALL local work of the mission mode (not the disk): back to the proposals. `prefs` also drops the saved filter. */
  resetAll(prefs: boolean): void;
  localWorkCount(): number;
  review(id: string): MissionReview | null;
}

function freshWork(p: MissionAnnotation): MissionWork {
  return { annotation: clone(p), baseRevision: p.revision, comment: '', itemComments: {}, accepted: [], touched: false };
}

function initial() {
  const proposals: Record<string, MissionAnnotation> = {};
  for (const [p, v] of Object.entries(proposalFiles)) proposals[nameOf(p)] = v;
  const work = loadSaved();
  for (const id of Object.keys(work)) {
    // The AI revised the proposal after this work started (or it vanished): start over from the new revision.
    if (!proposals[id] || proposals[id].revision > work[id].baseRevision) delete work[id];
  }
  return { proposals, work };
}

/** Unused `<prefix>-N` id across tiles and tokens. */
export function freshId(a: MissionAnnotation, prefix: 'tile' | 'token'): string {
  const ids = new Set([...a.tiles, ...a.tokens].map((x) => x.id));
  let n = 1;
  while (ids.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

export const itemOf = (a: MissionAnnotation, sel: MissionSel): MissionTile | MissionToken | undefined =>
  !sel ? undefined : sel.type === 'tile' ? a.tiles.find((t) => t.id === sel.id) : a.tokens.find((t) => t.id === sel.id);

export const useMissionStore = create<State>((set, get) => {
  const { proposals, work } = initial();
  const cur = (): { w: MissionWork; id: string } | null => {
    const id = get().id;
    return id && get().work[id] ? { w: get().work[id], id } : null;
  };
  const commitWork = (id: string, w: MissionWork, dirty = true) => {
    const next = { ...get().work, [id]: { ...w, dirty } };
    set({ work: next });
    persist(next);
  };
  return {
    proposals,
    work,
    ids: Object.keys(proposals).sort(idOrder),
    filter: loadFilter(),
    order: [],
    id: null,
    sel: null,
    history: {},
    root: null,
    mapUrls: {},
    overlay: 'off',
    overlayOpacity: 0.5,
    tilesOpacity: 1,
    toast: '',
    setToast: (toast) => {
      set({ toast });
      window.clearTimeout(toastClear);
      if (toast) toastClear = window.setTimeout(() => set({ toast: '' }), 4500);
    },
    set: (p) => set(p),
    setId: (id) => {
      if (id) get().ensureWork(id);
      set({ id, sel: null });
    },
    setSel: (sel) => set({ sel }),
    ingest: (np, nr) => {
      const proposalsNext = { ...get().proposals, ...np };
      const workNext = { ...get().work };
      for (const id of Object.keys(np)) {
        if (workNext[id] && np[id].revision > workNext[id].baseRevision) delete workNext[id];
      }
      for (const [id, r] of Object.entries(nr)) workNext[id] = { ...workFromMissionReview(r), dirty: true };
      set({ proposals: proposalsNext, work: workNext, ids: Object.keys(proposalsNext).sort(idOrder) });
      persist(workNext);
    },
    loadDisk: (reviews) => {
      const workNext = { ...get().work };
      for (const [id, r] of Object.entries(reviews)) {
        const p = get().proposals[id];
        if (!p || p.revision > r.proposalRevision) continue; // answered by a newer proposal
        const local = workNext[id];
        // Only unsaved local edits win: a saved local copy mirrors the disk, which may have been edited since.
        if (local?.dirty) continue;
        workNext[id] = { ...workFromMissionReview(r), saved: r.reviewedAt, dirty: false };
      }
      set({ work: workNext });
      persist(workNext);
    },
    markSaved: (id, savedAt) => {
      const w = get().work[id];
      if (!w) return;
      const next = { ...get().work, [id]: { ...w, saved: savedAt, dirty: false, touched: true } };
      set({ work: next });
      persist(next);
    },
    ensureWork: (id) => {
      const w = get().work[id];
      if (w) return w;
      const nw = freshWork(get().proposals[id]);
      commitWork(id, nw, false);
      return nw;
    },
    snapshot: () => {
      const c = cur();
      if (!c) return;
      const h = get().history[c.id] ?? { past: [], future: [] };
      set({ history: { ...get().history, [c.id]: { past: [...h.past.slice(-80), clone(c.w.annotation)], future: [] } } });
    },
    live: (fn) => {
      const c = cur();
      if (!c) return;
      const a = clone(c.w.annotation);
      fn(a);
      commitWork(c.id, { ...c.w, annotation: a, touched: true });
    },
    edit: (fn) => {
      get().snapshot();
      get().live(fn);
    },
    undo: () => {
      const c = cur();
      if (!c) return;
      const h = get().history[c.id];
      if (!h || h.past.length === 0) return;
      const prev = h.past[h.past.length - 1];
      set({ history: { ...get().history, [c.id]: { past: h.past.slice(0, -1), future: [...h.future, clone(c.w.annotation)] } } });
      commitWork(c.id, { ...c.w, annotation: prev });
    },
    redo: () => {
      const c = cur();
      if (!c) return;
      const h = get().history[c.id];
      if (!h || h.future.length === 0) return;
      const next = h.future[h.future.length - 1];
      set({ history: { ...get().history, [c.id]: { past: [...h.past, clone(c.w.annotation)], future: h.future.slice(0, -1) } } });
      commitWork(c.id, { ...c.w, annotation: next });
    },
    patchWork: (p) => {
      const c = cur();
      if (c) commitWork(c.id, { ...c.w, ...p, touched: true });
    },
    setItemComment: (id, text) => {
      const c = cur();
      if (!c) return;
      const ic = { ...c.w.itemComments };
      if (text) ic[id] = text;
      else delete ic[id];
      commitWork(c.id, { ...c.w, itemComments: ic, touched: true });
    },
    toggleAccepted: (id) => {
      const c = cur();
      if (!c) return;
      const acc = c.w.accepted.includes(id) ? c.w.accepted.filter((x) => x !== id) : [...c.w.accepted, id];
      commitWork(c.id, { ...c.w, accepted: acc, touched: true });
    },
    setStatus: (s) => {
      get().live((a) => {
        a.status = s;
      });
    },
    resetMission: () => {
      const c = cur();
      if (!c) return;
      get().snapshot();
      commitWork(c.id, freshWork(get().proposals[c.id]), false);
    },
    resetAll: (prefs) => {
      window.clearTimeout(saveTimer);
      try {
        localStorage.removeItem(LS);
        if (prefs) localStorage.removeItem(LS_FILTER);
      } catch {
        /* storage blocked: nothing was persisted anyway */
      }
      set({ work: {}, history: {}, id: null, sel: null, filter: prefs ? 'all' : get().filter });
    },
    localWorkCount: () => Object.values(get().work).filter((w) => w.touched || w.dirty || w.saved).length,
    review: (id) => {
      const w = get().work[id];
      return w ? buildMissionReview(get().proposals[id], w) : null;
    },
  };
});

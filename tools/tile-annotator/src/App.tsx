import { useCallback, useEffect, useRef, useState } from 'react';
import { tileImageUrl } from '../../../src/data/assetManifest';
import { ANCHOR_KINDS, ZONE_KINDS } from '../../../src/data/tileAnnotations/types';
import type { AnchorKind, ZoneKind } from '../../../src/data/tileAnnotations/types';
import { Pane, type View } from './Canvas';
import { fetchReviews, postReview } from './api';
import { hasFsAccess, hiResFromFiles, loadDirectory, loadFileList, loadHiRes, pickDirectory, saveReview } from './io';
import { MissionApp } from './MissionApp';
import { Overview } from './Overview';
import { Panel } from './Panel';
import { ResetAllDialog } from './ResetAllDialog';
import { useStore, type Tool } from './store';
import type { FaceReview } from '../../../src/data/tileAnnotations/types';
import { ANCHOR_COLOR, cancelDraft, CORNER_COLOR, DOOR_COLOR, DOOR_INTERIOR_COLOR, finishDraft, KIND_COLOR, removeItem, useUi } from './ui';

const TOOLS: { id: Tool; key: string; label: string }[] = [
  { id: 'select', key: 'V', label: 'Select / edit' },
  { id: 'zone', key: 'Z', label: 'Zone' },
  { id: 'doorway', key: 'D', label: 'Doorway' },
  { id: 'wall', key: 'W', label: 'Wall' },
  { id: 'anchor', key: 'A', label: 'Anchor' },
  { id: 'corner', key: 'C', label: 'Corner' },
];

const typing = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;

/** Load the art once and record its aspect ratio in the annotation (square tiles stay without a size). */
function ensureSize(face: string): Promise<void> {
  const w = useStore.getState().work[face];
  if (!w || w.annotation.size) return Promise.resolve();
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalHeight > 0 && Math.abs(img.naturalWidth / img.naturalHeight - 1) > 0.01) {
        useStore.getState().setSize(face, { w: img.naturalWidth, h: img.naturalHeight });
      }
      resolve();
    };
    img.onerror = () => resolve();
    img.src = tileImageUrl(face);
  });
}

let saving = false;

export function App() {
  const [mode, setMode] = useState<'tiles' | 'missions'>(() => (window.location.hash === '#missions' ? 'missions' : 'tiles'));
  const switchMode = () => {
    const next = mode === 'tiles' ? 'missions' : 'tiles';
    window.location.hash = next === 'missions' ? 'missions' : '';
    setMode(next);
  };
  return mode === 'missions' ? <MissionApp onSwitchMode={switchMode} /> : <TileApp onSwitchMode={switchMode} />;
}

function TileApp({ onSwitchMode }: { onSwitchMode(): void }) {
  const face = useStore((s) => s.face);
  const faces = useStore((s) => s.faces);
  const tool = useStore((s) => s.tool);
  const zoneKind = useStore((s) => s.zoneKind);
  const anchorKind = useStore((s) => s.anchorKind);
  const hiRes = useStore((s) => s.hiRes);
  const useHiRes = useStore((s) => s.useHiRes);
  const root = useStore((s) => s.root);
  const toast = useStore((s) => s.toast);
  const dirty = useStore((s) => (s.face ? s.work[s.face]?.dirty : false));
  const ui = useUi();
  const [view, setView] = useState<View>({ cx: 0.5, cy: 0.5, k: 1 });
  const [showReset, setShowReset] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const hiInput = useRef<HTMLInputElement>(null);
  const st = useStore.getState;

  const say = useCallback((t: string) => {
    st().setToast(t); // the store clears it after a few seconds
  }, [st]);

  // Reviews already saved on disk (by the API) win over older local work.
  useEffect(() => {
    fetchReviews<FaceReview>('tiles').then((r) => st().loadDisk(r)).catch(() => say('Review API not available: saving falls back to the Export menu'));
  }, [st, say]);

  useEffect(() => {
    if (face) void ensureSize(face);
  }, [face]);

  const ingestLoaded = useCallback(
    (l: Awaited<ReturnType<typeof loadFileList>>) => {
      st().ingest(l.proposals, l.reviews);
      say(`Loaded ${Object.keys(l.proposals).length} proposal(s), ${Object.keys(l.reviews).length} review(s)${l.errors.length ? `; problems: ${l.errors.join('; ')}` : ''}`);
    },
    [st, say],
  );

  const openFace = (f: string | null) => {
    cancelDraft();
    st().setFace(f);
    setView({ cx: 0.5, cy: 0.5, k: 1 });
  };
  const step = (d: number) => {
    const list = st().order.length ? st().order : faces;
    const i = list.indexOf(face ?? '');
    if (i >= 0) openFace(list[(i + d + list.length) % list.length]);
  };

  /** Save the open face straight into scripts/tiles/reviews and open the next one of the visible list. */
  const saveAndNext = async () => {
    const s = st();
    const f = s.face;
    if (!f || !s.work[f] || saving) return;
    saving = true;
    try {
      await ensureSize(f);
      const list = s.order.length ? s.order : s.faces;
      const next = list[list.indexOf(f) + 1];
      const a = st().work[f].annotation;
      // Pressing Space through faces = accepting them as they are.
      if (a.status === 'proposed' || (a.status === 'unannotated' && a.zones.length > 0)) st().setStatus('reviewed');
      const r = st().review(f)!;
      try {
        const where = await postReview('tiles', f, r);
        st().markSaved(f, r.reviewedAt);
        if (next) {
          say(`Saved ${f} -> ${where}`);
          openFace(next);
        } else say(`All done: ${f} saved -> ${where} (last of the list)`);
      } catch (e) {
        say(`Save failed (${String(e)}). Use More > Export review as a fallback.`);
      }
    } finally {
      saving = false;
    }
  };

  const exportFace = async () => {
    if (!face) return;
    const r = st().review(face);
    if (r) say(await saveReview(root, r));
  };
  const exportAll = async () => {
    const touched = Object.entries(st().work).filter(([, w]) => w.touched);
    let n = 0;
    for (const [f] of touched) {
      const r = st().review(f);
      if (r) {
        await saveReview(root, r);
        n++;
      }
    }
    say(`Exported ${n} review(s)${root ? ' into reviews/' : ' as downloads'}`);
  };

  const pickFolder = async () => {
    const dir = await pickDirectory('readwrite');
    if (!dir) return;
    const { loaded, root: r } = await loadDirectory(dir);
    st().set({ root: r });
    ingestLoaded(loaded);
    if (!r) say('Picked a folder without proposals/ and reviews/ subfolders: exports will be downloads');
  };
  const pickHiRes = async () => {
    if (hasFsAccess()) {
      const dir = await pickDirectory('read');
      if (!dir) return;
      const m = await loadHiRes(dir);
      st().set({ hiRes: m, useHiRes: true });
      say(`${Object.keys(m).length} hi-res tile(s) loaded`);
    } else hiInput.current?.click();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 's') {
        e.preventDefault();
        if (!e.repeat) void saveAndNext();
        return;
      }
      if (typing(e.target)) return;
      const s = st();
      if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
        if (!e.repeat && s.face && !useUi.getState().showHelp) void saveAndNext();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === 'y') {
        e.preventDefault();
        s.redo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || !s.face) return;
      const tools: Record<string, Tool> = { v: 'select', z: 'zone', d: 'doorway', w: 'wall', a: 'anchor', c: 'corner' };
      if (tools[k]) {
        cancelDraft();
        s.setTool(tools[k]);
      } else if (k === 'q') {
        if (s.tool === 'anchor') s.set({ anchorKind: ANCHOR_KINDS[(ANCHOR_KINDS.indexOf(s.anchorKind) + 1) % ANCHOR_KINDS.length] });
        else s.set({ zoneKind: ZONE_KINDS[(ZONE_KINDS.indexOf(s.zoneKind) + 1) % ZONE_KINDS.length] });
      } else if (k === 'delete' || k === 'backspace') {
        if (s.sel && s.sel.type !== 'span') {
          const id = s.sel.id;
          s.edit((a) => removeItem(a, id));
          s.setSel(null);
        }
      } else if (k === 'escape') {
        if (useUi.getState().draft.length) cancelDraft();
        else if (s.tool !== 'select') s.setTool('select');
        else if (s.sel) s.setSel(null);
        else openFace(null);
      } else if (k === 'enter') finishDraft();
      else if (k === 'y' && s.sel) s.toggleAccepted(s.sel.id);
      else if (k === ']' || k === 'n') step(1);
      else if (k === '[' || k === 'p') step(-1);
      else if (k === 'f') setView({ cx: 0.5, cy: 0.5, k: 1 });
      else if (k === 'l') useUi.getState().set({ layers: { ...useUi.getState().layers, labels: !useUi.getState().layers.labels } });
      else if (k === 'g') useUi.getState().set({ snap: !useUi.getState().snap });
      else if (k === '?') useUi.getState().set({ showHelp: !useUi.getState().showHelp });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    ingestLoaded(await loadFileList([...e.dataTransfer.files]));
  };

  const art = face ? (useHiRes && hiRes[face] ? hiRes[face] : tileImageUrl(face)) : '';
  const L = ui.layers;
  const toggle = (k: keyof typeof L) => ui.set({ layers: { ...L, [k]: !L[k] } });

  return (
    <div className="app" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <header className="bar">
        <button className="on">Tiles</button>
        <button onClick={onSwitchMode} title="Review the library missions: official map vs. editable reconstruction">Missions</button>
        <span className="sep" />
        <button onClick={() => openFace(null)} className={!face ? 'on' : ''}>Overview</button>
        {face && (
          <>
            <button onClick={() => step(-1)} title="[ or P">‹</button>
            <strong className="facename">{face}</strong>
            {dirty && <span className="unsaved" title="unsaved changes" />}
            <button onClick={() => step(1)} title="] or N">›</button>
            <span className="sep" />
            {TOOLS.map((t) => (
              <button key={t.id} className={tool === t.id ? 'on' : ''} onClick={() => { cancelDraft(); st().setTool(t.id); }} title={`${t.id === 'corner' ? 'Round corner' : t.label} (${t.key})`}>
                {t.label} <kbd>{t.key}</kbd>
              </button>
            ))}
            {tool === 'zone' && (
              <select value={zoneKind} onChange={(e) => st().set({ zoneKind: e.target.value as ZoneKind })} title="Q cycles">
                {ZONE_KINDS.map((k) => <option key={k}>{k}</option>)}
              </select>
            )}
            {tool === 'anchor' && (
              <select value={anchorKind} onChange={(e) => st().set({ anchorKind: e.target.value as AnchorKind })} title="Q cycles">
                {ANCHOR_KINDS.map((k) => <option key={k}>{k}</option>)}
              </select>
            )}
            <button onClick={() => st().undo()} title="Ctrl+Z">Undo</button>
            <button onClick={() => st().redo()} title="Ctrl+Shift+Z">Redo</button>
            <span className="sep" />
            <label className="chk"><input type="checkbox" checked={ui.snap} onChange={() => ui.set({ snap: !ui.snap })} />snap (G)</label>
            <label className="chk"><input type="checkbox" checked={ui.link} onChange={() => ui.set({ link: !ui.link })} />link shared vertices</label>
            <label className="chk"><input type="checkbox" checked={ui.sideBySide} onChange={() => ui.set({ sideBySide: !ui.sideBySide })} />side by side</label>
            <button onClick={() => setView({ cx: 0.5, cy: 0.5, k: 1 })} title="F">Fit</button>
          </>
        )}
        <span className="grow" />
        {Object.keys(hiRes).length > 0 && <label className="chk"><input type="checkbox" checked={useHiRes} onChange={() => st().set({ useHiRes: !useHiRes })} />hi-res</label>}
        {face && <button className="primary" onClick={() => void saveAndNext()} title="Space or Ctrl+S: save to scripts/tiles/reviews/ and open the next face">Save &amp; next <kbd>Space</kbd></button>}
        <details className="menu">
          <summary title="Manual import / export, for use without the dev server">More</summary>
          <div className="menu-items" onClick={(e) => (e.currentTarget.parentElement as HTMLDetailsElement).removeAttribute('open')}>
            {face && <button onClick={exportFace}>Export this review (download / folder)</button>}
            <button onClick={exportAll}>Export all edited</button>
            {hasFsAccess() ? <button onClick={pickFolder} title="Pick scripts/tiles: reads proposals/ + reviews/ and saves reviews there">Open scripts/tiles...</button> : null}
            <button onClick={() => fileInput.current?.click()}>Load files...</button>
            <button onClick={pickHiRes}>Hi-res art (2E)...</button>
            <button className="danger" title="Deletes every saved review file and all local work of the tile annotator" onClick={() => setShowReset(true)}>Reset all to defaults...</button>
          </div>
        </details>
        <button onClick={() => ui.set({ showHelp: !ui.showHelp })}>?</button>
        <input ref={fileInput} type="file" accept=".json" multiple hidden onChange={async (e) => { ingestLoaded(await loadFileList([...(e.target.files ?? [])])); e.target.value = ''; }} />
        <input ref={hiInput} type="file" accept="image/*" multiple hidden onChange={(e) => { const m = hiResFromFiles([...(e.target.files ?? [])]); st().set({ hiRes: m }); say(`${Object.keys(m).length} hi-res tile(s) loaded`); }} />
      </header>

      {!face && <Overview />}
      {face && st().work[face] && (
        <div className="main">
          <div className="canvases">
            <div className="canvas-wrap">
              <Pane face={face} art={art} view={view} setView={setView} interactive />
              <div className="layers">
                {(['zones', 'walls', 'doors', 'anchors', 'corners', 'edges', 'labels'] as const).map((k) => (
                  <label key={k} className="chk"><input type="checkbox" checked={L[k]} onChange={() => toggle(k)} />{k}</label>
                ))}
                <label className="chk">fill <input type="range" min={0} max={0.7} step={0.02} value={ui.opacity} onChange={(e) => ui.set({ opacity: Number(e.target.value) })} /></label>
              </div>
              <div className="legend">
                {ZONE_KINDS.map((k) => <span key={k}><i style={{ background: KIND_COLOR[k] }} />{k}</span>)}
                <span title="Building door to the outside: closed by default, open only with an Open-door token"><i style={{ background: DOOR_COLOR }} />exterior door (closed)</span>
                <span title="Doorway between two building zones: open by default, closed only with a Closed-door token"><i className="dash" style={{ background: `repeating-linear-gradient(90deg, ${DOOR_INTERIOR_COLOR} 0 4px, #063 4px 8px)` }} />interior doorway (open; also every tile-border doorway)</span>
                <span title="The kind of this doorway was set by hand and differs from the one derived from its zones (tile-border doorways only)"><i className="dash" style={{ background: 'repeating-linear-gradient(90deg, #fff 0 1px, transparent 1px 6px)' }} />kind overridden</span>
                <span><i className="dash" />wall</span>
                <span><i style={{ background: CORNER_COLOR }} />round corner</span>
                {ANCHOR_KINDS.map((k) => <span key={k}><i className="dot" style={{ background: ANCHOR_COLOR[k] }} />{k}</span>)}
              </div>
            </div>
            {ui.sideBySide && (
              <div className="canvas-wrap">
                <Pane face={face} art={art} view={view} setView={setView} interactive={false} />
                <div className="tag">plain art{useHiRes && hiRes[face] ? ' (hi-res)' : ''}</div>
              </div>
            )}
          </div>
          <Panel face={face} />
        </div>
      )}
      {ui.showHelp && (
        <div className="help" onClick={() => ui.set({ showHelp: false })}>
          <h3>Shortcuts</h3>
          <table>
            <tbody>
              {[
                ['V / Z / D / W / A / C', 'Select, Zone, Doorway, Wall, Anchor, Round corner tools'],
                ['C (Round corner)', 'Click a tile corner: creates a closed round street corner there (kerb arc, radius 0.21) in the street zone covering it, or selects the existing one. Drag the pink handle on the arc to change the radius.'],
                ['Select: drag an edge handle', 'Black square on a zone edge: drag it to curve the edge into an arc (snaps to a quarter circle and back to straight); click it without moving to insert a vertex. Shared edges of linked zones follow. Double-click a vertex deletes it (merging its edges straight).'],
                ['Q', 'Cycle zone / anchor kind'],
                ['Click', 'Zone / wall: add point (click the first point, Enter or double-click to finish). Doorway: click both ends. Anchor: click.'],
                ['Doorway kind', 'Derived from the two zones (interior = both sides indoor, exterior = building/outside). A doorway on the tile border from a room/corridor is interior (it leads into the neighbouring tile building). Override it with the Kind picker in the inspector; a border doorway you override shows a white dotted marker and a warning (an internal one is an error). "Use derived kind" undoes it.'],
                ['Select: drag', 'Move vertex / item (a zone vertex keeps its curved edges).'],
                ['Wheel / Shift+drag / middle-drag', 'Zoom at cursor / pan (Space no longer pans: it saves)'],
                ['F', 'Fit the tile'],
                ['Del', 'Delete selected item'],
                ['Y', 'Accept selected item as proposed'],
                ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'],
                ['G / L', 'Toggle snapping / zone labels'],
                ['[ ] or P N', 'Previous / next face'],
                ['Space / Ctrl+S', 'Save this face to scripts/tiles/reviews/<face>.json and open the next one of the overview list (an untouched proposed face is saved as reviewed). Space is ignored while typing.'],
                ['Esc', 'Cancel drawing, then tool, then selection, then back to the overview'],
              ].map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}
            </tbody>
          </table>
          <p>Reviews are saved in <code>scripts/tiles/reviews/</code> (tiles) and <code>scripts/missions/review/reviews/</code> (missions) - tell the agent "the reviews are in scripts/tiles/reviews". Nothing to export. More &gt; Reset all to defaults (red) deletes every saved review of this mode plus the local work and restores the proposals; a face's own "Reset face to proposal" also deletes that face's review file.</p>
          <p className="dim">Drop proposal / review .json files anywhere to load them (More menu = manual export). Click to close.</p>
        </div>
      )}
      {showReset && (
        <ResetAllDialog
          kind="tiles"
          noun="faces"
          folder="scripts/tiles/reviews"
          localCount={st().localWorkCount()}
          onClose={() => setShowReset(false)}
          onDone={(r) => {
            const local = st().localWorkCount();
            st().resetAll(r.clearedPrefs);
            setShowReset(false);
            say(`Reset: ${r.disk} review file(s) deleted, local work of ${local} face(s) cleared${r.clearedPrefs ? ', preferences forgotten' : ''}. All faces show their proposal.`);
          }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { tileImageUrl } from '../../../src/data/assetManifest';
import { MISSION_LIBRARY } from '../../../src/data/missionLibrary.generated';
import { verdicts } from '../../../src/data/missionReview/review';
import { MISSION_STATUSES } from '../../../src/data/missionReview/types';
import type { MissionReview, MissionRotation } from '../../../src/data/missionReview/types';
import { validateMission } from '../../../src/data/missionReview/validate';
import { TILE_NAMES } from '../../../src/data/assetManifest';
import { fetchReviews, postReview } from './api';
import { hasFsAccess, pickDirectory } from './io';
import { MissionCanvas, bboxOf, fitView, type MView } from './MissionCanvas';
import { MissionPanel } from './MissionPanel';
import { ResetAllDialog } from './ResetAllDialog';
import { loadMissionDirectory, loadMissionFiles, loadWorkImages, saveMissionReview, workImagesFromFiles } from './missionIo';
import { saveFilter, useMissionStore } from './missionStore';
import { STATUS_COLOR } from './Panel';

const typing = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;
const LIB = new Map(MISSION_LIBRARY.map((m) => [m.id, m]));
const TILE_SET = new Set(TILE_NAMES);
const st = useMissionStore.getState;

let saving = false;

function Overview({ onOpen }: { onOpen(id: string): void }) {
  const ids = useMissionStore((s) => s.ids);
  const proposals = useMissionStore((s) => s.proposals);
  const work = useMissionStore((s) => s.work);
  const filter = useMissionStore((s) => s.filter);
  const setFilter = (f: typeof filter) => {
    saveFilter(f);
    st().set({ filter: f });
  };
  const rows = useMemo(
    () =>
      ids.map((id) => {
        const w = work[id];
        const a = w?.annotation ?? proposals[id];
        const v = verdicts(proposals[id], a, w ?? { accepted: [], itemComments: {} });
        return {
          id,
          a,
          lib: LIB.get(id),
          errors: validateMission(a, { tileNames: TILE_SET }).filter((i) => i.severity === 'error').length,
          edits: v.filter((i) => i.verdict === 'modified' || i.verdict === 'added' || i.verdict === 'deleted').length,
          comments: Object.keys(w?.itemComments ?? {}).length + (w?.comment ? 1 : 0),
        };
      }),
    [ids, proposals, work],
  );
  const counts = Object.fromEntries(MISSION_STATUSES.map((s) => [s, rows.filter((r) => r.a.status === s).length]));
  const shown = rows.filter((r) => filter === 'all' || (filter === 'not-ready' ? r.lib && !r.lib.mapReady : r.a.status === filter));
  // The order Space / Ctrl+S walks: exactly what is on screen.
  const orderKey = shown.map((r) => r.id).join('|');
  useEffect(() => {
    st().set({ order: orderKey ? orderKey.split('|') : [] });
  }, [orderKey]);
  return (
    <div className="overview">
      <div className="overview-head">
        <strong>{rows.length} missions</strong>
        <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>all</button>
        {MISSION_STATUSES.map((s) => (
          <button key={s} className={filter === s ? 'on' : ''} style={{ borderColor: STATUS_COLOR[s] }} onClick={() => setFilter(s)}>
            {s} <b>{counts[s]}</b>
          </button>
        ))}
        <button className={filter === 'not-ready' ? 'on' : ''} onClick={() => setFilter('not-ready')}>not map-ready in library <b>{rows.filter((r) => r.lib && !r.lib.mapReady).length}</b></button>
      </div>
      <div className="grid missions-grid">
        {shown.map((r) => {
          const xs = r.a.tiles.map((t) => t.gridX);
          const ys = r.a.tiles.map((t) => t.gridY);
          const x0 = Math.min(0, ...xs);
          const y0 = Math.min(0, ...ys);
          const w = xs.length ? Math.max(...xs) - x0 + 1 : 1;
          const h = ys.length ? Math.max(...ys) - y0 + 1 : 1;
          return (
            <button key={r.id} className="card" style={{ borderColor: STATUS_COLOR[r.a.status] }} onClick={() => onOpen(r.id)}>
              <svg viewBox={`0 0 ${w} ${h}`} className="mosaic">
                {r.a.tiles.map((t) => (
                  <g key={t.id} transform={`translate(${t.gridX - x0 + 0.5} ${t.gridY - y0 + 0.5}) rotate(${t.rotation})`}>
                    <image href={tileImageUrl(t.tileName)} x={-0.5} y={-0.5} width={1} height={1} />
                  </g>
                ))}
              </svg>
              <div className="card-meta">
                <b>{r.id}</b>
                <span className="badge" style={{ background: STATUS_COLOR[r.a.status] }}>{r.a.status}</span>
                {work[r.id]?.dirty && <span className="unsaved" title="unsaved changes" />}
                {work[r.id]?.saved && !work[r.id]?.dirty && <span className="good" title="saved to disk">saved</span>}
                {r.lib && !r.lib.mapReady && <span className="badge" style={{ background: '#a33' }}>text-only</span>}
              </div>
              <div className="card-meta dim" title={r.a.title}>{r.a.title}</div>
              <div className="card-meta dim">
                <span>{r.a.tiles.length}t / {r.a.tokens.length}k</span>
                {r.errors > 0 && <span className="bad">{r.errors} err</span>}
                {r.edits > 0 && <span>{r.edits} edited</span>}
                {r.comments > 0 && <span>{r.comments} 💬</span>}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function MissionApp({ onSwitchMode }: { onSwitchMode(): void }) {
  const id = useMissionStore((s) => s.id);
  const ids = useMissionStore((s) => s.ids);
  const root = useMissionStore((s) => s.root);
  const toast = useMissionStore((s) => s.toast);
  const overlay = useMissionStore((s) => s.overlay);
  const overlayOpacity = useMissionStore((s) => s.overlayOpacity);
  const tilesOpacity = useMissionStore((s) => s.tilesOpacity);
  const work = useMissionStore((s) => (id ? s.work[id] : undefined));
  const [view, setView] = useState<MView>({ cx: 0, cy: 0, z: 1 });
  const [showHelp, setShowHelp] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const workInput = useRef<HTMLInputElement>(null);

  const say = useCallback((t: string) => {
    st().setToast(t); // the store clears it after a few seconds
  }, []);

  // Reviews already saved on disk (by the API) win over older local work.
  useEffect(() => {
    fetchReviews<MissionReview>('missions').then((r) => st().loadDisk(r)).catch(() => say('Review API not available: saving falls back to the Export menu'));
  }, [say]);

  // fit box of the mission being edited; only recomputed when another mission opens (dragging must not rescale the view)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const bbox = useMemo(() => (work ? bboxOf(work.annotation) : { x0: 0, y0: 0, x1: 256, y1: 256 }), [id]);

  const open = (next: string | null) => {
    st().setId(next);
    if (next) setView(fitView(bboxOf(st().work[next].annotation)));
  };
  const step = (d: number) => {
    const list = st().order.length ? st().order : ids;
    const i = list.indexOf(id ?? '');
    if (i >= 0) open(list[(i + d + list.length) % list.length]);
  };

  /** Save the open mission straight into scripts/missions/review/reviews and open the next one of the visible list. */
  const saveAndNext = async () => {
    const s = st();
    const cur = s.id;
    if (!cur || !s.work[cur] || saving) return;
    saving = true;
    try {
      const list = s.order.length ? s.order : s.ids;
      const next = list[list.indexOf(cur) + 1];
      // Pressing Space through missions = accepting them as they are.
      if (s.work[cur].annotation.status === 'proposed') st().setStatus('reviewed');
      const r = st().review(cur)!;
      try {
        const where = await postReview('missions', cur, r);
        st().markSaved(cur, r.reviewedAt);
        if (next) {
          say(`Saved ${cur} -> ${where}`);
          open(next);
        } else say(`All done: ${cur} saved -> ${where} (last of the list)`);
      } catch (e) {
        say(`Save failed (${String(e)}). Use More > Export review as a fallback.`);
      }
    } finally {
      saving = false;
    }
  };

  const exportOne = async () => {
    if (!id) return;
    const r = st().review(id);
    if (r) say(await saveMissionReview(root, r));
  };
  const exportAll = async () => {
    let n = 0;
    for (const [mid, w] of Object.entries(st().work)) {
      if (!w.touched) continue;
      const r = st().review(mid);
      if (r) {
        await saveMissionReview(root, r);
        n++;
      }
    }
    say(`Exported ${n} review(s)${root ? ' into reviews/' : ' as downloads'}`);
  };
  const ingest = (l: Awaited<ReturnType<typeof loadMissionFiles>>) => {
    st().ingest(l.proposals, l.reviews);
    say(`Loaded ${Object.keys(l.proposals).length} proposal(s), ${Object.keys(l.reviews).length} review(s)${l.errors.length ? `; problems: ${l.errors.join('; ')}` : ''}`);
  };
  const pickFolder = async () => {
    const dir = await pickDirectory('readwrite');
    if (!dir) return;
    const { loaded, root: r } = await loadMissionDirectory(dir);
    st().set({ root: r });
    ingest(loaded);
    if (!r) say('Picked a folder without proposals/ and reviews/ subfolders: exports will be downloads');
  };
  const pickWork = async () => {
    if (hasFsAccess()) {
      const dir = await pickDirectory('read');
      if (!dir) return;
      const m = await loadWorkImages(dir);
      st().set({ mapUrls: { ...st().mapUrls, ...m } });
      say(`${Object.keys(m).length} map picture(s) loaded`);
    } else workInput.current?.click();
  };

  const centre = () => ({ x: view.cx, y: view.cy });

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
        if (!e.repeat && s.id && !showHelp) void saveAndNext();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); s.redo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || !s.id) return;
      const sel = s.sel;
      const rotate = (dir: number, tileStep: number, tokenStep: number) => {
        if (!sel) return;
        s.edit((m) => {
          if (sel.type === 'tile') {
            const t = m.tiles.find((x) => x.id === sel.id);
            if (t) t.rotation = ((((t.rotation + dir * tileStep) % 360) + 360) % 360) as MissionRotation;
          } else {
            const t = m.tokens.find((x) => x.id === sel.id);
            if (t) t.rotation = (((t.rotation + dir * tokenStep) % 360) + 360) % 360;
          }
        });
      };
      if (k === 'r') rotate(e.shiftKey ? -1 : 1, 90, 90);
      else if (k === 't') rotate(e.shiftKey ? -1 : 1, 90, 15);
      else if ((k === 'delete' || k === 'backspace') && sel) {
        s.edit((m) => { m.tiles = m.tiles.filter((t) => t.id !== sel.id); m.tokens = m.tokens.filter((t) => t.id !== sel.id); });
        s.setSel(null);
      } else if (k === 'y' && sel) s.toggleAccepted(sel.id);
      else if (k === 'b') s.set({ overlay: s.overlay === 'blink' ? 'off' : 'blink' });
      else if (k === 'o') s.set({ overlay: s.overlay === 'overlay' ? 'off' : 'overlay' });
      else if (k === 'f') setView(fitView(bboxOf(s.work[s.id].annotation)));
      else if (k === ']' || k === 'n') step(1);
      else if (k === '[' || k === 'p') step(-1);
      else if (k === 'escape') { if (sel) s.setSel(null); else open(null); }
      else if (k === '?') setShowHelp((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="app" onDragOver={(e) => e.preventDefault()} onDrop={async (e) => { e.preventDefault(); ingest(await loadMissionFiles([...e.dataTransfer.files])); }}>
      <header className="bar">
        <button onClick={onSwitchMode} title="Back to the tile face annotator">Tiles</button>
        <button className="on">Missions</button>
        <span className="sep" />
        <button onClick={() => open(null)} className={!id ? 'on' : ''}>Overview</button>
        {id && work && (
          <>
            <button onClick={() => step(-1)} title="[ or P">‹</button>
            <strong className="facename">{id}</strong>
            {work.dirty && <span className="unsaved" title="unsaved changes" />}
            <button onClick={() => step(1)} title="] or N">›</button>
            <span className="sep" />
            <button onClick={() => st().undo()} title="Ctrl+Z">Undo</button>
            <button onClick={() => st().redo()} title="Ctrl+Shift+Z">Redo</button>
            <span className="sep" />
            <label className="chk">compare
              <select value={overlay} onChange={(e) => st().set({ overlay: e.target.value as 'off' | 'overlay' | 'blink' })} title="O overlay, B blink">
                <option value="off">side by side</option>
                <option value="overlay">overlay the official map</option>
                <option value="blink">blink (B)</option>
              </select>
            </label>
            <label className="chk">map <input type="range" min={0} max={1} step={0.05} value={overlayOpacity} onChange={(e) => st().set({ overlayOpacity: Number(e.target.value) })} /></label>
            <label className="chk">tiles <input type="range" min={0.1} max={1} step={0.05} value={tilesOpacity} onChange={(e) => st().set({ tilesOpacity: Number(e.target.value) })} /></label>
            <button onClick={() => setView(fitView(bboxOf(work.annotation)))} title="F">Fit</button>
          </>
        )}
        <span className="grow" />
        {id && <button className="primary" onClick={() => void saveAndNext()} title="Space or Ctrl+S: save to scripts/missions/review/reviews/ and open the next mission">Save &amp; next <kbd>Space</kbd></button>}
        <details className="menu">
          <summary title="Manual import / export, for use without the dev server">More</summary>
          <div className="menu-items" onClick={(e) => (e.currentTarget.parentElement as HTMLDetailsElement).removeAttribute('open')}>
            {id && <button onClick={exportOne}>Export this review (download / folder)</button>}
            <button onClick={exportAll}>Export all edited</button>
            {hasFsAccess() ? <button onClick={pickFolder} title="Pick scripts/missions/review: reads proposals/ + reviews/ and saves reviews there">Open scripts/missions/review...</button> : null}
            <button onClick={() => fileInput.current?.click()}>Load files...</button>
            <button onClick={pickWork} title="Pick scripts/missions/work (only needed when the dev server does not serve it)">Map images...</button>
            <button className="danger" title="Deletes every saved review file and all local work of the mission annotator" onClick={() => setShowReset(true)}>Reset all to defaults...</button>
          </div>
        </details>
        <button onClick={() => setShowHelp((v) => !v)}>?</button>
        <input ref={fileInput} type="file" accept=".json" multiple hidden onChange={async (e) => { ingest(await loadMissionFiles([...(e.target.files ?? [])])); e.target.value = ''; }} />
        <input ref={workInput} type="file" accept="image/*" multiple hidden {...({ webkitdirectory: '' } as object)} onChange={(e) => { const m = workImagesFromFiles([...(e.target.files ?? [])]); st().set({ mapUrls: { ...st().mapUrls, ...m } }); say(`${Object.keys(m).length} map picture(s) loaded`); }} />
      </header>

      {!id && <Overview onOpen={open} />}
      {id && work && (
        <div className="main">
          <div className="canvases">
            {overlay === 'off' && (
              <div className="canvas-wrap">
                <MissionCanvas id={id} kind="official" view={view} setView={setView} bbox={bbox} />
                <div className="tag">official map (read only)</div>
              </div>
            )}
            <div className="canvas-wrap">
              <MissionCanvas id={id} kind="recon" view={view} setView={setView} bbox={bbox} />
              <div className="tag">{overlay === 'off' ? 'reconstruction (editable)' : overlay === 'blink' ? 'reconstruction / official map (blinking)' : 'reconstruction + official map overlay'}</div>
            </div>
          </div>
          <MissionPanel id={id} getCentre={centre} />
        </div>
      )}
      {showHelp && (
        <div className="help" onClick={() => setShowHelp(false)}>
          <h3>Mission mode shortcuts</h3>
          <table>
            <tbody>
              {[
                ['Drag a tile / token', 'Move it (tiles snap to half cells). Click empty space and drag to pan, wheel zooms.'],
                ['R / Shift+R', 'Rotate the selected item 90 degrees clockwise / counter-clockwise'],
                ['T / Shift+T', 'Rotate a token by 15 degrees (tiles: 90)'],
                ['Del', 'Delete the selected item'],
                ['Y', 'Accept the selected item as proposed'],
                ['O / B', 'Overlay the official map on the reconstruction / blink between them'],
                ['F', 'Fit'],
                ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'],
                ['[ ] or P N', 'Previous / next mission'],
                ['Space / Ctrl+S', 'Save this mission to scripts/missions/review/reviews/<id>.json and open the next one of the overview list (an untouched proposed mission is saved as reviewed). Space is ignored while typing.'],
                ['Esc', 'Deselect, then back to the overview'],
              ].map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}
            </tbody>
          </table>
          <p>Reviews are saved in <code>scripts/missions/review/reviews/</code> (missions) and <code>scripts/tiles/reviews/</code> (tiles) - tell the agent "the reviews are in scripts/missions/review/reviews". Nothing to export. More &gt; Reset all to defaults (red) deletes every saved review of this mode plus the local work and restores the proposals; a mission's own "Reset to proposal" also deletes that mission's review file.</p>
          <p className="dim">Drop proposal / review .json files anywhere to load them (More menu = manual export). Click to close.</p>
        </div>
      )}
      {showReset && (
        <ResetAllDialog
          kind="missions"
          noun="missions"
          folder="scripts/missions/review/reviews"
          localCount={st().localWorkCount()}
          onClose={() => setShowReset(false)}
          onDone={(r) => {
            const local = st().localWorkCount();
            st().resetAll(r.clearedPrefs);
            setShowReset(false);
            say(`Reset: ${r.disk} review file(s) deleted, local work of ${local} mission(s) cleared${r.clearedPrefs ? ', preferences forgotten' : ''}. All missions show their proposal.`);
          }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

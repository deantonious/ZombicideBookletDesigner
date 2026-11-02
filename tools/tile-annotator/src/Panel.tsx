import { useDeferredValue, useMemo } from 'react';
import { hasCurves } from '../../../src/data/tileAnnotations/arc';
import { maxCornerRadius, setCornerRadius, shapeCorner } from '../../../src/data/tileAnnotations/corners';
import { ANCHOR_KINDS, CORNER_KINDS, EDGE_NAMES, FACE_STATUSES, ZONE_KINDS } from '../../../src/data/tileAnnotations/types';
import type { AnchorKind, CornerKind, DoorwayKind, FaceStatus, ZoneKind } from '../../../src/data/tileAnnotations/types';
import { validateFace } from '../../../src/data/tileAnnotations/validate';
import { deleteReview } from './api';
import { verdicts } from './review';
import { useStore } from './store';
import { ANCHOR_COLOR, CORNER_COLOR, derivedDoorKind, deriveEdgeSpans, isDoorKindOverridden, KIND_COLOR, removeItem } from './ui';

export const STATUS_COLOR: Record<FaceStatus, string> = {
  unannotated: '#5b6270',
  proposed: '#8892a6',
  reviewed: '#4f8bff',
  'changes-requested': '#ff9f3a',
  approved: '#3fc95a',
};

async function resetFaceToProposal() {
  const id = useStore.getState().face;
  if (!id) return;
  if (!confirm(`Discard all edits and comments of ${id}, delete its saved review file (if any) and restart from the proposal?`)) return;
  let note = '';
  try {
    const n = await deleteReview('tiles', id);
    note = n ? ' (saved review file deleted)' : '';
  } catch (e) {
    note = ` (could not delete the review file: ${String(e)})`;
  }
  useStore.getState().resetFace();
  useStore.getState().setToast(`${id} reset to the proposal${note}`);
}

export function Panel({ face }: { face: string }) {
  const work = useStore((s) => s.work[face]);
  const base = useStore((s) => s.proposals[face]);
  const sel = useStore((s) => s.sel);
  const setSel = useStore((s) => s.setSel);
  const a = work.annotation;
  const deferred = useDeferredValue(a);
  const blank = deferred.status === 'unannotated' && deferred.zones.length === 0;
  const val = useMemo(() => (blank ? { errors: [], warnings: [], uncovered: 1, overlap: 0 } : validateFace(deferred)), [deferred, blank]);
  const items = useMemo(() => verdicts(base, a, work), [base, a, work]);
  const st = useStore.getState;
  const edit = st().edit;
  const selId = sel?.type === 'span' ? sel.id : sel?.id;
  const selItem = items.find((i) => i.id === selId);
  const issuesFor = (id: string) => [...val.errors, ...val.warnings].filter((i) => i.item === id);

  const zone = sel?.type === 'zone' ? a.zones.find((z) => z.id === sel.id) : undefined;
  const door = sel?.type === 'doorway' ? a.doorways.find((z) => z.id === sel.id) : undefined;
  const derived = door ? derivedDoorKind(a, door) : null;
  const overridden = door ? isDoorKindOverridden(a, door) : false;
  const anchor = sel?.type === 'anchor' ? a.anchors.find((z) => z.id === sel.id) : undefined;
  const corner = sel?.type === 'corner' ? a.corners?.find((z) => z.id === sel.id) : undefined;

  const del = () => {
    if (!sel || sel.type === 'span') return;
    edit((an) => removeItem(an, sel.id));
    setSel(null);
  };

  return (
    <aside className="panel">
      <div className="panel-sec">
        <div className="row">
          <strong>Face {face}</strong>
          <span className="badge" style={{ background: STATUS_COLOR[a.status] }}>{a.status}</span>
          <span className="dim">rev {base.revision} / conf {a.confidence}</span>
        </div>
        <div className="statusbtns">
          {FACE_STATUSES.map((s) => (
            <button key={s} className={a.status === s ? 'on' : ''} style={{ borderColor: STATUS_COLOR[s] }} onClick={() => st().setStatus(s)}>
              {s}
            </button>
          ))}
        </div>
        <label className="lbl">Face comment (sent to the agent)</label>
        <textarea value={work.comment} onChange={(e) => st().patchWork({ comment: e.target.value })} rows={3} placeholder="What is wrong / what to look at again..." />
        <details>
          <summary>Agent notes (provenance, confidence)</summary>
          <p className="notes">{base.notes}</p>
        </details>
      </div>

      <div className="panel-sec">
        <div className="row">
          <strong>Validation</strong>
          <span className={val.errors.length ? 'bad' : 'good'}>{val.errors.length} errors</span>
          <span className="dim">{val.warnings.length} warnings</span>
          <span className="dim">gap {(val.uncovered * 100).toFixed(1)}% overlap {(val.overlap * 100).toFixed(1)}%</span>
        </div>
        <ul className="issues">
          {[...val.errors, ...val.warnings].map((i, n) => (
            <li
              key={n}
              className={i.severity}
              onClick={() => {
                const it = items.find((x) => x.id === i.item);
                if (it) setSel({ type: it.type, id: it.id });
              }}
            >
              {i.item ? <b>{i.item}: </b> : null}
              {i.message}
            </li>
          ))}
        </ul>
      </div>

      <div className="panel-sec">
        <strong>Selected</strong>
        {!sel && <p className="dim">Nothing selected. Click an item on the map or in the list below.</p>}
        {sel && (
          <div className="inspector">
            <div className="row">
              <code>{sel.id}</code>
              <span className={`verdict v-${selItem?.verdict}`}>{selItem?.verdict}</span>
            </div>
            {zone && (
              <>
                <label className="lbl">Kind</label>
                <select value={zone.kind} onChange={(e) => edit((an) => { an.zones.find((z) => z.id === zone.id)!.kind = e.target.value as ZoneKind; })}>
                  {ZONE_KINDS.map((k) => <option key={k}>{k}</option>)}
                </select>
                {hasCurves(zone) && (
                  <div className="row">
                    <span className="dim">{zone.bulge!.filter((b) => !!b).length} curved edge(s) (drag an edge handle to curve it, click it to add a vertex)</span>
                    <button onClick={() => edit((an) => { delete an.zones.find((z) => z.id === zone.id)!.bulge; })}>Straighten all</button>
                  </div>
                )}
                {zone.kind === 'room' && (
                  <>
                    <label className="lbl">Building id</label>
                    <input value={zone.building ?? ''} onChange={(e) => edit((an) => { an.zones.find((z) => z.id === zone.id)!.building = e.target.value; })} />
                  </>
                )}
              </>
            )}
            {corner && (
              <>
                <div className="dim">zone {corner.zone}, connects {corner.edges.join(' + ')}</div>
                <label className="lbl">Kind (closed-round = street bends inside the kerb and stops, the pavement outside it is another street zone; open = plain square corner)</label>
                <select value={corner.kind} onChange={(e) => edit((an) => { an.corners!.find((z) => z.id === corner.id)!.kind = e.target.value as CornerKind; })}>
                  {CORNER_KINDS.map((k) => <option key={k}>{k}</option>)}
                </select>
                <label className="lbl">Radius (tile fraction, to the outer edge of the kerb stones; drag the pink handle on the map)</label>
                <input type="number" step={0.005} min={0.03} max={0.6} value={corner.radius} onChange={(e) => edit((an) => { const c = an.corners!.find((z) => z.id === corner.id)!; setCornerRadius(an, c, Math.max(0.03, Math.min(maxCornerRadius(an, c), Number(e.target.value) || c.radius))); })} />
                <div className="row">
                  <button onClick={() => { let msg = ''; edit((an) => { const r = shapeCorner(an, an.corners!.find((z) => z.id === corner.id)!); if (!r.ok) msg = r.message ?? ''; }); if (msg) st().setToast(msg); }} title="Turn the street zone into the quarter disc (no-op when it already is)">Shape street zone</button>
                </div>
              </>
            )}
            {door && (
              <>
                <div className="dim">zones: {door.zones[0]} | {door.zones[1] ?? 'tile border'}</div>
                <label className="lbl">Kind (derived from the two zones; you can override it on a tile-border doorway)</label>
                <select value={door.kind} onChange={(e) => edit((an) => { an.doorways.find((z) => z.id === door.id)!.kind = e.target.value as DoorwayKind; })}>
                  <option value="exterior">exterior (building / outside)</option>
                  <option value="interior">interior (building / building)</option>
                </select>
                <div className={door.kind === 'interior' ? 'ok' : 'warn'} style={{ fontWeight: 600 }}>
                  {door.kind === 'interior' ? 'Open by default (closed only with a Closed-door token)' : 'Closed by default (open only with an Open-door token)'}
                </div>
                {derived && (
                  <div className="dim">Derived from the zones: <b>{derived}</b>.</div>
                )}
                {overridden && (
                  <div className="warn" style={{ fontWeight: 600 }}>
                    Overridden: the kind differs from the derived one ({derived}).{' '}
                    {door.zones[1] === null ? 'Allowed on the tile border (warning only), but the generator treats a seam doorway as interior.' : 'An internal doorway must follow its zones: this is an error.'}{' '}
                    <button onClick={() => edit((an) => { an.doorways.find((z) => z.id === door.id)!.kind = derived!; })}>Use derived kind</button>
                  </div>
                )}
                {door.zones[1] === null && <div className="dim">On the tile border ({door.zones[0]}|next tile): a building side on a tile edge only ever faces another building, so a seam doorway is interior by default.</div>}
              </>
            )}
            {anchor && (
              <>
                <label className="lbl">Kind</label>
                <select value={anchor.kind} onChange={(e) => edit((an) => { an.anchors.find((z) => z.id === anchor.id)!.kind = e.target.value as AnchorKind; })}>
                  {ANCHOR_KINDS.map((k) => <option key={k}>{k}</option>)}
                </select>
                <div className="dim">zone {anchor.zone}</div>
                {anchor.kind === 'car' && (
                  <>
                    <label className="lbl">Car rotation (0 = N-S street, 90 = E-W)</label>
                    <select value={anchor.rotation ?? 0} onChange={(e) => edit((an) => { an.anchors.find((z) => z.id === anchor.id)!.rotation = Number(e.target.value); })}>
                      <option value={0}>0</option>
                      <option value={90}>90</option>
                    </select>
                  </>
                )}
              </>
            )}
            {sel.type === 'span' && <EdgeEditor edge={sel.id.slice(5) as (typeof EDGE_NAMES)[number]} />}
            <label className="lbl">Comment on this item (sent to the agent)</label>
            <textarea rows={2} value={work.itemComments[sel.id] ?? ''} onChange={(e) => st().setItemComment(sel.id, e.target.value)} />
            <div className="row">
              {selItem?.verdict !== 'modified' && selItem?.verdict !== 'added' && (
                <button onClick={() => st().toggleAccepted(sel.id)}>{work.accepted.includes(sel.id) ? 'Un-accept' : 'Accept (Y)'}</button>
              )}
              {sel.type !== 'span' && <button className="danger" onClick={del}>Delete (Del)</button>}
            </div>
            {issuesFor(sel.id).map((i, n) => <div key={n} className={`issue ${i.severity}`}>{i.message}</div>)}
          </div>
        )}
      </div>

      <div className="panel-sec">
        <strong>Edge connectors</strong>
        <p className="dim">Spans along each tile edge (top/bottom: x, left/right: y). Click an edge to edit it.</p>
        <div className="edges">
          {EDGE_NAMES.map((e) => (
            <button key={e} className={sel?.id === `edge:${e}` ? 'on' : ''} onClick={() => setSel({ type: 'span', id: `edge:${e}` })}>
              {e}
              <span className="spanbar">
                {a.edges[e].map((s, i) => <i key={i} style={{ left: `${s.from * 100}%`, width: `${(s.to - s.from) * 100}%`, background: KIND_COLOR[s.kind] }} />)}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="panel-sec">
        <strong>Items</strong>
        <ul className="items">
          {items.map((i) => (
            <li key={i.id} className={`${selId === i.id ? 'sel' : ''}`} onClick={() => i.verdict !== 'deleted' && setSel({ type: i.type, id: i.id })}>
              <span className={`verdict v-${i.verdict}`}>{i.verdict}</span>
              <span className="itype">{i.type}</span>
              <code>{i.id}</code>
              {i.type === 'anchor' && <i className="dot" style={{ background: ANCHOR_COLOR[((i.after ?? i.before) as { kind: string } | undefined)?.kind ?? ''] }} />}
              {i.type === 'corner' && <i className="dot" style={{ background: CORNER_COLOR }} />}
              {work.itemComments[i.id] && <span title={work.itemComments[i.id]}>💬</span>}
            </li>
          ))}
        </ul>
        <button className="danger" title="Discards the edits and comments AND deletes the saved review file of this face (if any)" onClick={() => void resetFaceToProposal()}>Reset face to proposal</button>
      </div>
    </aside>
  );
}

function EdgeEditor({ edge }: { edge: (typeof EDGE_NAMES)[number] }) {
  const spans = useStore((s) => s.work[s.face!].annotation.edges[edge]);
  const edit = useStore.getState().edit;
  const set = (fn: (sp: typeof spans) => void) => edit((an) => fn(an.edges[edge]));
  return (
    <div className="spans">
      <div className="dim">{edge} edge spans (must cover 0..1)</div>
      {spans.map((s, i) => (
        <div key={i} className="spanrow">
          <input type="number" step={0.005} min={0} max={1} value={s.from} onChange={(e) => set((sp) => { sp[i].from = Number(e.target.value); })} />
          <input type="number" step={0.005} min={0} max={1} value={s.to} onChange={(e) => set((sp) => { sp[i].to = Number(e.target.value); })} />
          <select value={s.kind} onChange={(e) => set((sp) => { sp[i].kind = e.target.value as ZoneKind; })}>
            {ZONE_KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
          <button onClick={() => set((sp) => { sp.splice(i, 1); })}>x</button>
        </div>
      ))}
      <div className="row">
        <button
          onClick={() =>
            set((sp) => {
              const last = sp[sp.length - 1];
              if (!last) sp.push({ from: 0, to: 1, kind: 'street' });
              else {
                const mid = (last.from + last.to) / 2;
                sp.splice(sp.length - 1, 1, { from: last.from, to: mid, kind: last.kind }, { from: mid, to: last.to, kind: last.kind });
              }
            })
          }
        >
          Split last span
        </button>
        <button onClick={() => set((sp) => { sp.splice(0, sp.length, { from: 0, to: 1, kind: 'street' }); })}>Whole edge street</button>
        <button onClick={() => edit((an) => { an.edges[edge] = deriveEdgeSpans(an, edge); })} title="Sample the zones along this edge">Derive from zones</button>
      </div>
    </div>
  );
}

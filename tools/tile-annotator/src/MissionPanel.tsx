import { useMemo, useState } from 'react';
import { TILE_NAMES, TOKEN_CATEGORIES, TOKEN_NAMES } from '../../../src/data/assetManifest';
import { verdicts } from '../../../src/data/missionReview/review';
import { MISSION_STATUSES } from '../../../src/data/missionReview/types';
import type { MissionRotation, MissionToken, MissionTile } from '../../../src/data/missionReview/types';
import { GRID, validateMission } from '../../../src/data/missionReview/validate';
import { deleteReview } from './api';
import { itemOf, freshId, useMissionStore } from './missionStore';
import { STATUS_COLOR } from './Panel';

const TILE_SET = new Set(TILE_NAMES);
const TOKEN_SET = new Set(TOKEN_NAMES);
const st = useMissionStore.getState;

const num = (v: string, fallback: number) => (Number.isFinite(Number(v)) && v.trim() !== '' ? Number(v) : fallback);

async function resetToProposal() {
  const id = useMissionStore.getState().id;
  if (!id) return;
  if (!confirm(`Discard all edits and comments of ${id}, delete its saved review file (if any) and restart from the proposal?`)) return;
  let note = '';
  try {
    const n = await deleteReview('missions', id);
    note = n ? ' (saved review file deleted)' : '';
  } catch (e) {
    note = ` (could not delete the review file: ${String(e)})`;
  }
  useMissionStore.getState().resetMission();
  useMissionStore.getState().setToast(`${id} reset to the proposal${note}`);
}

export function MissionPanel({ id, getCentre }: { id: string; getCentre(): { x: number; y: number } }) {
  const work = useMissionStore((s) => s.work[id]);
  const base = useMissionStore((s) => s.proposals[id]);
  const sel = useMissionStore((s) => s.sel);
  const a = work.annotation;
  const [newTile, setNewTile] = useState('1R');
  const [newToken, setNewToken] = useState('Objective-Red');
  const issues = useMemo(() => validateMission(a, { tileNames: TILE_SET, tokenNames: TOKEN_SET }), [a]);
  const vs = useMemo(() => verdicts(base, a, work), [base, a, work]);
  const item = itemOf(a, sel);

  const addTile = () => {
    const c = getCentre();
    st().edit((m) => {
      const taken = (x: number, y: number) => m.tiles.some((t) => Math.abs(t.gridX - x) < 1 && Math.abs(t.gridY - y) < 1);
      let gx = Math.round(c.x / GRID - 0.5);
      let gy = Math.round(c.y / GRID - 0.5);
      for (let r = 0; r < 12 && taken(gx, gy); r++) {
        const ring: [number, number][] = [];
        for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) ring.push([dx, dy]);
        const free = ring.find(([dx, dy]) => !taken(gx + dx, gy + dy));
        if (free) {
          gx += free[0];
          gy += free[1];
          break;
        }
      }
      m.tiles.push({ id: freshId(m, 'tile'), tileName: newTile, gridX: gx, gridY: gy, rotation: 0 });
    });
    const m = st().work[id].annotation;
    st().setSel({ type: 'tile', id: m.tiles[m.tiles.length - 1].id });
  };
  const addToken = () => {
    const c = getCentre();
    st().edit((m) => {
      m.tokens.push({ id: freshId(m, 'token'), tokenName: newToken, x: Math.round(c.x), y: Math.round(c.y), rotation: 0 });
    });
    const m = st().work[id].annotation;
    st().setSel({ type: 'token', id: m.tokens[m.tokens.length - 1].id });
  };
  const patchTile = (fn: (t: MissionTile) => void) => st().edit((m) => { const t = m.tiles.find((x) => x.id === sel?.id); if (t) fn(t); });
  const patchToken = (fn: (t: MissionToken) => void) => st().edit((m) => { const t = m.tokens.find((x) => x.id === sel?.id); if (t) fn(t); });

  return (
    <div className="panel">
      <div className="panel-sec">
        <div className="row">
          <strong>{id}</strong>
          <span className="badge" style={{ background: STATUS_COLOR[a.status] }}>{a.status}</span>
          <span className="dim">rev {base.revision} / conf {a.confidence}</span>
        </div>
        <div className="dim">{a.title}</div>
        <div className="statusbtns">
          {MISSION_STATUSES.map((s) => (
            <button key={s} className={a.status === s ? 'on' : ''} style={{ borderColor: STATUS_COLOR[s] }} onClick={() => st().setStatus(s)}>
              {s}
            </button>
          ))}
        </div>
        <label className="lbl">Mission comment (sent to the agent)</label>
        <textarea value={work.comment} onChange={(e) => st().patchWork({ comment: e.target.value })} rows={3} placeholder="What is wrong / what to look at again..." />
        <details>
          <summary>Agent notes (provenance, confidence)</summary>
          <div className="notes" style={{ whiteSpace: 'pre-wrap' }}>{a.notes}</div>
          {a.missingTiles?.length ? <div className="notes">Tiles not in the catalog: {a.missingTiles.join(', ')}</div> : null}
        </details>
        <div className="row">
          <button onClick={() => void resetToProposal()} className="danger" title="Discards the edits and comments AND deletes the saved review file of this mission (if any)">Reset to proposal</button>
        </div>
      </div>

      <div className="panel-sec">
        <div className="row">
          <select value={newTile} onChange={(e) => setNewTile(e.target.value)}>{TILE_NAMES.map((n) => <option key={n}>{n}</option>)}</select>
          <button onClick={addTile}>Add tile</button>
        </div>
        <div className="row">
          <select value={newToken} onChange={(e) => setNewToken(e.target.value)} style={{ maxWidth: 190 }}>
            {TOKEN_CATEGORIES.map((c) => <optgroup key={c.id} label={c.id}>{c.names.map((n) => <option key={n}>{n}</option>)}</optgroup>)}
          </select>
          <button onClick={addToken}>Add token</button>
        </div>
        <div className="dim">Placed at the centre of the view. Drag to move (tiles snap to half cells), R rotates, Del deletes.</div>
      </div>

      {item && sel && (
        <div className="panel-sec">
          <div className="row"><strong>{sel.type === 'tile' ? 'Tile' : 'Token'} {sel.id}</strong></div>
          {sel.type === 'tile' ? (
            (() => {
              const t = item as MissionTile;
              return (
                <>
                  <div className="row">
                    <label>name <select value={t.tileName} onChange={(e) => patchTile((x) => { x.tileName = e.target.value; })}>{TILE_NAMES.map((n) => <option key={n}>{n}</option>)}</select></label>
                    <label>rot <select value={t.rotation} onChange={(e) => patchTile((x) => { x.rotation = Number(e.target.value) as MissionRotation; })}>{[0, 90, 180, 270].map((n) => <option key={n}>{n}</option>)}</select></label>
                  </div>
                  <div className="row">
                    <label>x <input type="number" step={0.5} value={t.gridX} style={{ width: 70 }} onChange={(e) => patchTile((x) => { x.gridX = num(e.target.value, x.gridX); })} /></label>
                    <label>y <input type="number" step={0.5} value={t.gridY} style={{ width: 70 }} onChange={(e) => patchTile((x) => { x.gridY = num(e.target.value, x.gridY); })} /></label>
                    <button onClick={() => patchTile((x) => { x.rotation = ((x.rotation + 90) % 360) as MissionRotation; })}>Rotate (R)</button>
                  </div>
                </>
              );
            })()
          ) : (
            (() => {
              const k = item as MissionToken;
              return (
                <>
                  <div className="row">
                    <label>name <select value={k.tokenName} onChange={(e) => patchToken((x) => { x.tokenName = e.target.value; })} style={{ maxWidth: 190 }}>
                      {TOKEN_CATEGORIES.map((c) => <optgroup key={c.id} label={c.id}>{c.names.map((n) => <option key={n}>{n}</option>)}</optgroup>)}
                    </select></label>
                  </div>
                  <div className="row">
                    <label>x <input type="number" step={1} value={k.x} style={{ width: 70 }} onChange={(e) => patchToken((x) => { x.x = num(e.target.value, x.x); })} /></label>
                    <label>y <input type="number" step={1} value={k.y} style={{ width: 70 }} onChange={(e) => patchToken((x) => { x.y = num(e.target.value, x.y); })} /></label>
                  </div>
                  <div className="row">
                    <label>rot <input type="number" step={15} value={k.rotation} style={{ width: 70 }} onChange={(e) => patchToken((x) => { x.rotation = num(e.target.value, x.rotation); })} /></label>
                    <label>scale <input type="number" step={0.05} value={k.scale ?? ''} placeholder="auto" style={{ width: 70 }} onChange={(e) => patchToken((x) => { if (e.target.value.trim() === '') delete x.scale; else x.scale = num(e.target.value, x.scale ?? 1); })} /></label>
                    <button onClick={() => patchToken((x) => { x.rotation = (x.rotation + 90) % 360; })}>Rotate (R)</button>
                  </div>
                  {k.confidence != null && <div className="dim">detector score {k.confidence}</div>}
                </>
              );
            })()
          )}
          <label className="lbl">Comment on this item</label>
          <textarea rows={2} value={work.itemComments[sel.id] ?? ''} onChange={(e) => st().setItemComment(sel.id, e.target.value)} />
          <div className="row">
            <button onClick={() => st().toggleAccepted(sel.id)}>{work.accepted.includes(sel.id) ? 'Accepted (Y)' : 'Accept as is (Y)'}</button>
            <button className="danger" onClick={() => { st().edit((m) => { m.tiles = m.tiles.filter((t) => t.id !== sel.id); m.tokens = m.tokens.filter((t) => t.id !== sel.id); }); st().setSel(null); }}>Delete (Del)</button>
          </div>
        </div>
      )}

      <div className="panel-sec">
        <strong>Checks</strong>
        {issues.length === 0 ? <div className="good">no issues</div> : issues.map((i, n) => (
          <div key={n} className={`issue ${i.severity}`} onClick={() => { const f = [...a.tiles, ...a.tokens].find((x) => x.id === i.item); if (f) st().setSel({ type: a.tiles.some((t) => t.id === f.id) ? 'tile' : 'token', id: f.id }); }}>
            {i.severity}: {i.item ? `[${i.item}] ` : ''}{i.message}
          </div>
        ))}
      </div>

      <div className="panel-sec">
        <strong>Items ({a.tiles.length} tiles, {a.tokens.length} tokens)</strong>
        <ul className="items">
          {vs.map((v) => {
            const cur = [...a.tiles, ...a.tokens].find((x) => x.id === v.id);
            const label = cur ? ('tileName' in cur ? cur.tileName : cur.tokenName) : String((v.before as { tileName?: string; tokenName?: string })?.tileName ?? (v.before as { tokenName?: string })?.tokenName ?? v.id);
            return (
              <li key={v.id} className={sel?.id === v.id ? 'sel' : ''} onClick={() => cur && st().setSel({ type: v.type, id: v.id })}>
                <span className="itype">{v.type}</span>
                <span>{label}</span>
                <span className="grow" />
                {v.comment && <span title={v.comment}>💬</span>}
                {v.verdict !== 'unreviewed' && <span className={`verdict v-${v.verdict}`}>{v.verdict}</span>}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="panel-sec">
        <details>
          <summary>Map picture placement ({a.images.length})</summary>
          <div className="dim">Library world px (128 per tile). Adjust if the picture does not line up with the dashed tile outlines.</div>
          {a.images.map((im, i) => (
            <div key={im.file} className="row">
              <span>{im.file}</span>
              {(['x', 'y', 'w', 'h'] as const).map((k) => (
                <label key={k}>{k} <input type="number" step={1} style={{ width: 66 }} value={im[k]} onChange={(e) => st().edit((m) => { m.images[i][k] = num(e.target.value, im[k]); })} /></label>
              ))}
            </div>
          ))}
        </details>
      </div>
    </div>
  );
}

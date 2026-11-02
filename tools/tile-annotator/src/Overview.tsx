import { useEffect, useMemo } from 'react';
import { tileImageUrl } from '../../../src/data/assetManifest';
import { GAMES } from '../../../src/data/gameManifest.generated';
import { aspectOf } from '../../../src/data/tileAnnotations/geometry';
import { TILE_CATALOG, TWO_E } from '../../../src/data/tileAnnotations/catalog';
import { FACE_STATUSES } from '../../../src/data/tileAnnotations/types';
import { validateFace } from '../../../src/data/tileAnnotations/validate';
import en from '../../../src/locales/en.json';
import { STATUS_COLOR } from './Panel';
import { verdicts } from './review';
import { saveFilter, useStore } from './store';

const GAME_LABEL: Record<string, string> = { [TWO_E]: 'Zombicide 2nd Edition' };
const EXP_LABEL: Record<string, Record<string, string>> = {
  [TWO_E]: { base: 'Base game (1-9)', zc: 'Washington Z.C. (10-15)', fh: 'Fort Hendrix (16-21)', rio: 'Rio Z Janeiro (22-28)', pariz: 'Pariz (29-35)', cbe2: 'Comic Book Extras Vol.2 (1S-4S)' },
};
const games = (en as unknown as { games: Record<string, { label: string; expansions: Record<string, string> }> }).games;
for (const g of GAMES) {
  GAME_LABEL[g.id] = games[g.id]?.label ?? g.id;
  EXP_LABEL[g.id] = games[g.id]?.expansions ?? {};
}
const GAME_IDS = [TWO_E, ...GAMES.map((g) => g.id)];
const BY_ID = new Map(TILE_CATALOG.map((f) => [f.id, f]));

export function Overview() {
  const faces = useStore((s) => s.faces);
  const proposals = useStore((s) => s.proposals);
  const work = useStore((s) => s.work);
  const hiRes = useStore((s) => s.hiRes);
  const useHi = useStore((s) => s.useHiRes);
  const setFace = useStore((s) => s.setFace);
  const filter = useStore((s) => s.filter);
  const setFilter = (p: Partial<typeof filter>) => {
    const next = { ...filter, ...p };
    saveFilter(next);
    useStore.getState().set({ filter: next });
  };

  const rows = useMemo(
    () =>
      faces.map((f) => {
        const w = work[f];
        const a = w?.annotation ?? proposals[f];
        const blank = a.status === 'unannotated' && a.zones.length === 0;
        const v = verdicts(proposals[f], a, w ?? { accepted: [], itemComments: {} });
        const cat = BY_ID.get(f);
        return {
          face: f,
          game: cat?.game ?? TWO_E,
          exp: cat?.expansion ?? 'base',
          status: a.status,
          aspect: aspectOf(a),
          saved: !!w?.saved,
          dirty: !!w?.dirty,
          errors: blank ? 0 : validateFace(a).errors.length,
          edits: v.filter((i) => i.verdict === 'modified' || i.verdict === 'added' || i.verdict === 'deleted').length,
          accepted: v.filter((i) => i.verdict === 'accepted').length,
          comments: Object.keys(w?.itemComments ?? {}).length + (w?.comment ? 1 : 0),
          conf: a.confidence,
        };
      }),
    [faces, proposals, work],
  );

  const inGame = rows.filter((r) => filter.game === 'all' || r.game === filter.game);
  const inExp = inGame.filter((r) => filter.exp === 'all' || r.exp === filter.exp);
  const shown = inExp.filter((r) => filter.status === 'all' || r.status === filter.status);
  const expIds = [...new Set(inGame.map((r) => r.exp))];

  // The order Space / Ctrl+S walks: exactly what is on screen.
  const orderKey = shown.map((r) => r.face).join('|');
  useEffect(() => {
    useStore.getState().set({ order: orderKey ? orderKey.split('|') : [] });
  }, [orderKey]);

  const stat = (list: typeof rows) => `${list.length}${list.some((r) => r.saved) ? ` (${list.filter((r) => r.saved).length} saved)` : ''}`;

  return (
    <div className="overview">
      <div className="overview-head">
        <strong>Game</strong>
        <button className={filter.game === 'all' ? 'on' : ''} onClick={() => setFilter({ game: 'all', exp: 'all' })}>all <b>{stat(rows)}</b></button>
        {GAME_IDS.map((g) => (
          <button key={g} className={filter.game === g ? 'on' : ''} onClick={() => setFilter({ game: g, exp: 'all' })}>
            {GAME_LABEL[g]} <b>{stat(rows.filter((r) => r.game === g))}</b>
          </button>
        ))}
      </div>
      {filter.game !== 'all' && (
        <div className="overview-head">
          <strong>Expansion</strong>
          <button className={filter.exp === 'all' ? 'on' : ''} onClick={() => setFilter({ exp: 'all' })}>all <b>{stat(inGame)}</b></button>
          {expIds.map((x) => (
            <button key={x} className={filter.exp === x ? 'on' : ''} onClick={() => setFilter({ exp: x })}>
              {EXP_LABEL[filter.game]?.[x] ?? x} <b>{stat(inGame.filter((r) => r.exp === x))}</b>
            </button>
          ))}
        </div>
      )}
      <div className="overview-head">
        <strong>{shown.length} faces</strong>
        <button className={filter.status === 'all' ? 'on' : ''} onClick={() => setFilter({ status: 'all' })}>all</button>
        {FACE_STATUSES.map((s) => (
          <button key={s} className={filter.status === s ? 'on' : ''} style={{ borderColor: STATUS_COLOR[s] }} onClick={() => setFilter({ status: s })}>
            {s} <b>{inExp.filter((r) => r.status === s).length}</b>
          </button>
        ))}
        <span className="dim">Space / Ctrl+S inside a face saves it and opens the next one of this list.</span>
      </div>
      <div className="grid">
        {shown.map((r) => (
          <button key={r.face} className="card" style={{ borderColor: STATUS_COLOR[r.status] }} onClick={() => setFace(r.face)}>
            <img src={useHi && hiRes[r.face] ? hiRes[r.face] : tileImageUrl(r.face)} alt={r.face} loading="lazy" />
            <div className="card-meta">
              <b>{r.face}</b>
              <span className="badge" style={{ background: STATUS_COLOR[r.status] }}>{r.status}</span>
              {r.dirty && <span className="unsaved" title="unsaved changes" />}
              {r.saved && !r.dirty && <span className="good" title="saved to disk">saved</span>}
              {Math.abs(r.aspect - 1) > 0.01 && <span className="dim">{r.aspect.toFixed(2)}:1</span>}
            </div>
            <div className="card-meta dim">
              {r.errors > 0 && <span className="bad">{r.errors} err</span>}
              {r.edits > 0 && <span>{r.edits} edited</span>}
              {r.accepted > 0 && <span>{r.accepted} ok</span>}
              {r.comments > 0 && <span>{r.comments} comments</span>}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import type { LibraryMission, LibrarySource } from '../../data/missionLibrary/types';
import { loadMissionLibrary } from '../../data/missionLibrary/loadLibrary';
import { libraryMissionToMission, OFFERED_SOURCES } from '../../generator/librarySelector';
import { MapThumbnail } from '../generator/MapThumbnail';

const THUMB_SIZE = 150;
const LIGHTBOX_SIZE = 560;
const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;

/** True once the element has been near the viewport (sticky); renders immediately without IntersectionObserver. */
function useNearViewport(rootMargin = '200px') {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !ref.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen, rootMargin]);
  return [ref, seen] as const;
}

function range(min: number, max: number) {
  return min === max ? `${min}` : `${min}-${max}`;
}

interface CardProps {
  lm: LibraryMission;
  includeTokens: boolean;
  inCampaign: boolean;
  added: boolean;
  onAdd: (lm: LibraryMission) => void;
  onZoom: (lm: LibraryMission) => void;
}

const MissionCard = memo(function MissionCard({ lm, includeTokens, inCampaign, added, onAdd, onZoom }: CardProps) {
  const { t } = useTranslation();
  const [ref, seen] = useNearViewport();
  const map = useMemo(
    () => (seen ? libraryMissionToMission(lm, undefined, { includeTokens }).map : null),
    [seen, lm, includeTokens],
  );
  const survivors = lm.survivors
    ? t('library.survivors', { range: range(lm.survivors.min, lm.survivors.max) })
    : t('library.survivorsAny');
  const intro = lm.intro.length > 200 ? `${lm.intro.slice(0, 200).trimEnd()}…` : lm.intro;

  return (
    <li className="library-card">
      <div ref={ref} className="library-card-thumb">
        {map && (
          <button
            type="button"
            className="gen-thumb-btn library-thumb-btn"
            onClick={() => onZoom(lm)}
            aria-label={t('library.enlarge')}
            disabled={lm.tiles.length === 0}
          >
            <MapThumbnail
              map={map}
              size={THUMB_SIZE}
              label={t('generator.preview.thumbLabel', { title: lm.title })}
              placeholder={t('generator.preview.noMap')}
            />
          </button>
        )}
      </div>
      <div className="library-card-main">
        <div className="library-card-badges">
          <span className="gen-badge">{lm.code}</span>
          {inCampaign && <span className="gen-badge is-random">{t('library.inCampaign')}</span>}
          {!lm.mapReady && (
            <span className="gen-badge is-warn" title={t('generator.preview.mapReviewTitle')}>
              {t('generator.preview.mapReview')}
            </span>
          )}
        </div>
        <div className="library-card-title">{lm.title}</div>
        <div className="library-card-meta">
          {t(`generator.difficulty.${lm.difficulty}`)} · {survivors} · {t('library.minutes', { range: range(lm.durationMin, lm.durationMax) })}
        </div>
        <p className="library-card-intro">{intro}</p>
        <button type="button" className="btn library-add" onClick={() => onAdd(lm)}>
          {added ? t('library.added') : t('library.add')}
        </button>
      </div>
    </li>
  );
});

/**
 * Browse every library mission the wizard offers and add single ones to the
 * current campaign (see docs/architecture/mission-generator.md).
 */
export function MissionLibraryModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const missions = useCampaignStore((s) => s.campaign.missions);
  const appendMissions = useCampaignStore((s) => s.appendMissions);

  const [lib, setLib] = useState<LibraryMission[] | null>(null);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<'all' | LibrarySource>('all');
  const [difficulty, setDifficulty] = useState<'all' | (typeof DIFFICULTIES)[number]>('all');
  const [includeTokens, setIncludeTokens] = useState(true);
  const [zoom, setZoom] = useState<LibraryMission | null>(null);
  const [addedIds, setAddedIds] = useState<Record<string, true>>({});
  const timers = useRef<Record<string, number>>({});
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  useEffect(() => {
    let cancelled = false;
    loadMissionLibrary().then((l) => {
      if (!cancelled) setLib(l);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timerMap = timers.current;
    return () => Object.values(timerMap).forEach((id) => window.clearTimeout(id));
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (zoomRef.current) setZoom(null);
      else onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const offered = useMemo(() => (lib ?? []).filter((m) => OFFERED_SOURCES.includes(m.source)), [lib]);
  const sourceCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const m of offered) c[m.source] = (c[m.source] ?? 0) + 1;
    return c;
  }, [offered]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return offered.filter(
      (m) =>
        (source === 'all' || m.source === source) &&
        (difficulty === 'all' || m.difficulty === difficulty) &&
        (!q || m.title.toLowerCase().includes(q) || m.code.toLowerCase().includes(q) || m.tags.some((tag) => tag.toLowerCase().includes(q))),
    );
  }, [offered, query, source, difficulty]);

  const campaignLibraryIds = useMemo(() => {
    const s = new Set<string>();
    for (const m of missions) if (m.source?.libraryId) s.add(m.source.libraryId);
    return s;
  }, [missions]);

  // Stable callback (cards are memoized): reads the latest counts/options via refs.
  const missionCountRef = useRef(missions.length);
  missionCountRef.current = missions.length;
  const includeTokensRef = useRef(includeTokens);
  includeTokensRef.current = includeTokens;
  const onAdd = useRef((lm: LibraryMission) => {
    const mission = libraryMissionToMission(lm, undefined, { includeTokens: includeTokensRef.current });
    appendMissions([{ ...mission, name: `M${missionCountRef.current + 1} - ${lm.title}` }]);
    setAddedIds((prev) => ({ ...prev, [lm.id]: true }));
    window.clearTimeout(timers.current[lm.id]);
    timers.current[lm.id] = window.setTimeout(() => {
      setAddedIds((prev) => {
        const next = { ...prev };
        delete next[lm.id];
        return next;
      });
    }, 1500);
  }).current;
  const zoomMap = useMemo(
    () => (zoom ? libraryMissionToMission(zoom, undefined, { includeTokens }).map : null),
    [zoom, includeTokens],
  );

  return (
    <div className="modal-overlay no-print" onClick={onClose}>
      <div className="modal-panel library-panel" role="dialog" aria-label={t('library.title')} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="title">{t('library.title')}</span>
        </div>
        <div className="library-controls">
          <input
            type="search"
            className="library-search"
            value={query}
            placeholder={t('library.search')}
            aria-label={t('library.search')}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select value={source} aria-label={t('generator.style.sources')} onChange={(e) => setSource(e.target.value as 'all' | LibrarySource)}>
            <option value="all">
              {t('library.allSources')} ({offered.length})
            </option>
            {OFFERED_SOURCES.map((src) => (
              <option key={src} value={src}>
                {t(`generator.source.${src}`)} ({sourceCounts[src] ?? 0})
              </option>
            ))}
          </select>
          <select
            value={difficulty}
            aria-label={t('library.allDifficulties')}
            onChange={(e) => setDifficulty(e.target.value as 'all' | (typeof DIFFICULTIES)[number])}
          >
            <option value="all">{t('library.allDifficulties')}</option>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {t(`generator.difficulty.${d}`)}
              </option>
            ))}
          </select>
          <label className="toggle-switch library-tokens">
            <input type="checkbox" checked={includeTokens} onChange={(e) => setIncludeTokens(e.target.checked)} />
            <span className="toggle-switch-track" />
            {t('library.tokens')}
          </label>
          <span className="library-count">{t('library.count', { count: filtered.length })}</span>
          <button type="button" className="btn library-close" onClick={onClose}>
            {t('library.close')}
          </button>
        </div>
        <div className="modal-body">
          {lib === null ? (
            <p>{t('library.loading')}</p>
          ) : filtered.length === 0 ? (
            <p>{t('library.empty')}</p>
          ) : (
            <ul className="library-grid">
              {filtered.map((lm) => (
                <MissionCard
                  key={lm.id}
                  lm={lm}
                  includeTokens={includeTokens}
                  inCampaign={campaignLibraryIds.has(lm.id)}
                  added={!!addedIds[lm.id]}
                  onAdd={onAdd}
                  onZoom={setZoom}
                />
              ))}
            </ul>
          )}
        </div>
        {zoom && zoomMap && zoomMap.tiles.length > 0 && (
          <div
            className="gen-lightbox"
            onClick={(e) => {
              e.stopPropagation();
              setZoom(null);
            }}
          >
            <div className="gen-lightbox-body" role="dialog" aria-label={zoom.title}>
              <MapThumbnail
                map={zoomMap}
                size={LIGHTBOX_SIZE}
                label={t('generator.preview.thumbLabel', { title: zoom.title })}
                placeholder={t('generator.preview.noMap')}
              />
              <div className="gen-lightbox-caption">
                {zoom.code} - {zoom.title}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

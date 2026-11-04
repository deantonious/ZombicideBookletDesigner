import type { LibraryMission } from '../../data/missionLibrary/types';
import { useTranslation } from '../../i18n/LocaleContext';
import { groupSizeDistance } from '../../generator/campaignGenerator';

interface Props {
  candidates: LibraryMission[];
  query: string;
  onQuery: (q: string) => void;
  showAll: boolean;
  onShowAll: (v: boolean) => void;
  /** Library missions already used by other slots (not selectable: a mission appears once). */
  usedIds: Set<string>;
  currentId?: string;
  survivors: number;
  diffLabel: (d: string) => string;
  onPick: (id: string) => void;
  onClose: () => void;
}

/** Searchable list of library missions for the wizard's per-slot "Pick". */
export function PickDialog({ candidates, query, onQuery, showAll, onShowAll, usedIds, currentId, survivors, diffLabel, onPick, onClose }: Props) {
  const { t } = useTranslation();
  return (
    <div className="gen-lightbox" onClick={onClose}>
      <div className="gen-pick" role="dialog" aria-label={t('generator.pick.title')} onClick={(e) => e.stopPropagation()}>
        <div className="gen-pick-head">
          <strong>{t('generator.pick.title')}</strong>
          <input
            type="search"
            autoFocus
            value={query}
            placeholder={t('generator.pick.search')}
            aria-label={t('generator.pick.search')}
            onChange={(e) => onQuery(e.target.value)}
          />
          <label className="toggle-switch">
            <input type="checkbox" checked={showAll} onChange={(e) => onShowAll(e.target.checked)} />
            <span className="toggle-switch-track" />
            {t('generator.pick.showAll')}
          </label>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
        </div>
        <ul className="gen-pick-list">
          {candidates.length === 0 && <li className="gen-help">{t('generator.pick.none')}</li>}
          {candidates.map((m) => {
            const used = usedIds.has(m.id);
            const current = m.id === currentId;
            const size = m.survivors ? (m.survivors.min === m.survivors.max ? `${m.survivors.min}` : `${m.survivors.min}-${m.survivors.max}`) : t('generator.pick.anySize');
            return (
              <li key={m.id}>
                <button type="button" className="gen-pick-row" disabled={used || current} onClick={() => onPick(m.id)}>
                  <span className="gen-badge">{m.code}</span>
                  <span className="gen-pick-title">{m.title}</span>
                  <span className="gen-pick-meta">
                    {diffLabel(m.difficulty)} · {t('generator.preview.minutes', { count: Math.round((m.durationMin + m.durationMax) / 2) })} ·{' '}
                    <span className={groupSizeDistance(m, survivors) > 0 ? 'gen-over-max' : undefined}>{t('generator.pick.survivors', { size })}</span>
                    {!m.mapReady && (
                      <span className="gen-badge is-warn" style={{ marginLeft: '0.5em' }} title={t('generator.preview.mapReviewTitle')}>
                        {t('generator.preview.mapReview')}
                      </span>
                    )}
                    {current && <span className="gen-badge is-random" style={{ marginLeft: '0.5em' }}>{t('generator.pick.current')}</span>}
                    {used && <span className="gen-badge is-random" style={{ marginLeft: '0.5em' }}>{t('generator.pick.inUse')}</span>}
                  </span>
                  {m.tags.length > 0 && <span className="gen-pick-tags">{m.tags.join(', ')}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

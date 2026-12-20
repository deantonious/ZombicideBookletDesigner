import { useTranslation } from '../../i18n/LocaleContext';
import { MISSION_COUNTS, MISSION_DESIGNERS } from '../../data/missionCredits.generated';

interface CreditSource {
  /** `license.credits.<id>` (name) and `license.credits.<id>Note` (who/what) i18n keys. */
  id: 'wm' | 'kvm' | 'kvmgn' | 'dd' | 'udo' | 'classic';
  url?: string;
  /** Show the designers derived from the library's `author` fields. */
  designers: boolean;
}

// Order = the wizard's source order. Designers/counts come from
// missionCredits.generated.ts (scripts/missions/build-credits.mjs).
const CREDIT_SOURCES: CreditSource[] = [
  { id: 'wm', designers: true },
  { id: 'kvm', designers: true },
  { id: 'kvmgn', designers: true },
  { id: 'dd', designers: true },
  { id: 'udo', designers: false, url: 'https://udos3dworld.com/ZombicideMissionGenerator/HallOfFame/' },
  { id: 'classic', designers: true, url: 'https://boardgamecompendium.com/' },
];

export function LicenseModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();

  return (
    <div className="modal-overlay no-print" onClick={onClose}>
      <div className="modal-panel license-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="title">{t('license.title')}</span>
        </div>
        <div className="modal-body">
          <p>{t('license.intro')}</p>
          <p>{t('license.purpose')}</p>
          <p>{t('license.rights')}</p>
          <p>{t('license.affiliation')}</p>
          <p>{t('license.removal')}</p>
          <p className="kofi-support">
            {t('license.support')}{' '}
            <a href="https://ko-fi.com/deantonious" target="_blank" rel="noopener noreferrer">
              &#9749; {t('sidebar.kofi')}
            </a>
          </p>

          <h3 className="credits-heading">{t('license.credits.title')}</h3>
          <p>{t('license.credits.intro')}</p>
          <div className="credits-list" tabIndex={0} aria-label={t('license.credits.title')}>
            {CREDIT_SOURCES.map((s) => {
              const designers = s.designers ? (MISSION_DESIGNERS[s.id] ?? []) : [];
              return (
                <section key={s.id} className="credits-source">
                  <h4>
                    {t(`license.credits.${s.id}`)}
                    <span className="credits-count"> ({MISSION_COUNTS[s.id] ?? 0})</span>
                  </h4>
                  <p>{t(`license.credits.${s.id}Note`)}</p>
                  {designers.length > 0 && (
                    <p className="credits-designers">
                      <strong>{t('license.credits.designers')}</strong> {designers.join(', ')}
                    </p>
                  )}
                  {s.url && (
                    <p>
                      <a href={s.url} target="_blank" rel="noopener noreferrer">
                        {s.url.replace(/^https:\/\//, '')}
                      </a>
                    </p>
                  )}
                </section>
              );
            })}
          </div>

          <h3 className="credits-heading">{t('license.cardCredits.title')}</h3>
          <p>{t('license.cardCredits.intro')}</p>
          <div className="credits-list">
            <section className="credits-source">
              <h4>{t('license.cardCredits.officialTitle')}</h4>
              <p>{t('license.cardCredits.officialNote')}</p>
            </section>
            <section className="credits-source">
              <h4>{t('license.cardCredits.subblastTitle')}</h4>
              <p>{t('license.cardCredits.subblastNote')}</p>
            </section>
            <section className="credits-source">
              <h4>{t('license.cardCredits.bogeybeepTitle')}</h4>
              <p>{t('license.cardCredits.bogeybeepNote')}</p>
            </section>
            <section className="credits-source">
              <h4>{t('license.cardCredits.oswaldTitle')}</h4>
              <p>{t('license.cardCredits.oswaldNote')}</p>
            </section>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            {t('common.done')}
          </button>
        </div>
      </div>
    </div>
  );
}


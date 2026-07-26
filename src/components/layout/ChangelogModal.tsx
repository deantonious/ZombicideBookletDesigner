import { CHANGELOG } from '../../data/changelog';
import { useTranslation } from '../../i18n/LocaleContext';

export function ChangelogModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();

  return (
    <div className="modal-overlay no-print" onClick={onClose}>
      <div className="modal-panel changelog-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="title">{t('changelog.title')}</span>
        </div>
        <div className="modal-body">
          {CHANGELOG.map((entry) => (
            <div className="changelog-entry" key={entry.version}>
              <div className="changelog-entry-heading">
                <span className="changelog-version">v{entry.version}</span>
                <span className="changelog-date">{entry.date}</span>
              </div>
              <ul>
                {entry.changes.map((change, i) => (
                  <li key={i}>{change}</li>
                ))}
              </ul>
            </div>
          ))}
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

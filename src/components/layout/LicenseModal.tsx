import { useTranslation } from '../../i18n/LocaleContext';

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

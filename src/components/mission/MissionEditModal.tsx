import { MissionEditor } from './MissionEditor';
import { useTranslation } from '../../i18n/LocaleContext';

export function MissionEditModal({ missionId, onClose }: { missionId: string; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="modal-overlay no-print" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="title">{t('missionModal.title')}</span>
        </div>
        <div className="modal-body">
          <MissionEditor missionId={missionId} />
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

import { useRef } from 'react';
import { MapEditor, type MapEditorHandle } from '../map/MapEditor';
import { useTranslation } from '../../i18n/LocaleContext';
import { LegendEnabledToggle } from './LegendEnabledToggle';
import { ResetLayoutButton } from './ResetLayoutButton';
import { AutosizeLegendButton } from './AutosizeLegendButton';
import { LegendColumnGapToggle } from './LegendColumnGapToggle';
import { DiagramEnabledToggle } from './DiagramEnabledToggle';

export function MapEditModal({ missionId, onClose }: { missionId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const mapEditorRef = useRef<MapEditorHandle>(null);

  return (
    <div className="modal-overlay no-print" onClick={onClose}>
      <div className="modal-panel map-edit-modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="title">{t('mapModal.title')}</span>
        </div>
        <div className="modal-body map-edit-modal-body">
          <MapEditor ref={mapEditorRef} missionId={missionId} />
        </div>
        <div className="modal-footer">
          <div className="modal-footer-start">
            <button type="button" className="btn" onClick={() => mapEditorRef.current?.clear()}>
              {t('mapModal.clear')}
            </button>
            <div className="input-row map-footer-legend-controls">
              <ResetLayoutButton missionId={missionId} />
              <AutosizeLegendButton missionId={missionId} />
              <div className="input-group reset-layout-group">
                <LegendEnabledToggle missionId={missionId} />
              </div>
              <div className="input-group reset-layout-group">
                <LegendColumnGapToggle missionId={missionId} />
              </div>
              <div className="input-group reset-layout-group">
                <DiagramEnabledToggle missionId={missionId} />
              </div>
            </div>
          </div>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.done')}
          </button>
        </div>
      </div>
    </div>
  );
}

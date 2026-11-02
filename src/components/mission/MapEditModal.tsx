import { useRef, useState } from 'react';
import { MapEditor, type MapEditorHandle } from '../map/MapEditor';
import { useDialogStore } from '../../store/dialogStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { LegendEnabledToggle } from './LegendEnabledToggle';
import { ResetLayoutButton } from './ResetLayoutButton';
import { AutosizeLegendButton } from './AutosizeLegendButton';
import { DiagramEnabledToggle } from './DiagramEnabledToggle';
import { MapOwnPageSelect } from './MapOwnPageSelect';
import { MapTabs } from './MapTabs';
import { useCampaignStore } from '../../store/campaignStore';
import { missionExtraMaps } from '../../data/extraMaps';

export function MapEditModal({
  missionId,
  initialMapId = null,
  onClose,
}: {
  missionId: string;
  /** Extra map to open on (null = main map) - see extra-maps.md. */
  initialMapId?: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const mapEditorRef = useRef<MapEditorHandle>(null);
  // Sector editing is a mode of the same canvas (see MapEditor), toggled
  // from the footer rather than a tab strip above the canvas.
  const [sectorMode, setSectorMode] = useState(false);
  // Which map the canvas edits (null = the mission's main map). A map
  // deleted from elsewhere falls back to the main map.
  const [selectedMapId, setSelectedMapId] = useState<string | null>(initialMapId);
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const mapId = mission && missionExtraMaps(mission).some((f) => f.id === selectedMapId) ? selectedMapId : null;

  return (
    <div className="modal-overlay no-print" onClick={onClose}>
      <div className="modal-panel map-edit-modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="title">{t('mapModal.title')}</span>
        </div>
        <MapTabs missionId={missionId} activeMapId={mapId} onSelect={setSelectedMapId} />
        <div className="modal-body map-edit-modal-body">
          {/* Keyed by map so each map gets a fresh Fabric canvas and
              picker/sector state instead of reconciling one into the other. */}
          <MapEditor key={mapId ?? 'main'} ref={mapEditorRef} missionId={missionId} sectorMode={sectorMode} mapId={mapId} />
        </div>
        <div className="modal-footer">
          <div className="modal-footer-start">
            <button
              type="button"
              className={sectorMode ? 'btn sector-mode-btn active' : 'btn sector-mode-btn'}
              aria-pressed={sectorMode}
              onClick={() => setSectorMode((on) => !on)}
            >
              {sectorMode ? t('sectors.closeEditor') : t('sectors.openEditor')}
            </button>
            <div className="input-row map-footer-legend-controls">
              <ResetLayoutButton missionId={missionId} mapId={mapId} />
              <AutosizeLegendButton missionId={missionId} mapId={mapId} />
              <div className="input-group reset-layout-group">
                <LegendEnabledToggle missionId={missionId} />
              </div>
              {mapId == null && (
                <>
                  <div className="input-group reset-layout-group">
                    <DiagramEnabledToggle missionId={missionId} />
                  </div>
                  <MapOwnPageSelect missionId={missionId} />
                </>
              )}
            </div>
          </div>
          {/* Next to Done rather than with the editing actions on the left,
             and behind a confirm: it wipes every tile, token and sector of
             the mission in one click, with no undo. ConfirmModal renders
             after this modal in AppShell, so it stacks on top of it. */}
          <button
            type="button"
            className="btn btn-danger"
            onClick={async () => {
              const confirmed = await useDialogStore.getState().confirm({
                title: t('mapModal.confirmClearTitle'),
                message: t('mapModal.confirmClear'),
                confirmLabel: t('mapModal.clear'),
                danger: true,
              });
              if (confirmed) mapEditorRef.current?.clear();
            }}
          >
            {t('mapModal.clear')}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.done')}
          </button>
        </div>
      </div>
    </div>
  );
}

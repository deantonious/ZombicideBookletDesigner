import { useRef } from 'react';
import { MapEditor, type MapEditorHandle } from '../map/MapEditor';

export function MapEditModal({ missionId, onClose }: { missionId: string; onClose: () => void }) {
  const mapEditorRef = useRef<MapEditorHandle>(null);

  return (
    <div className="modal-overlay no-print" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="title">Edit Map</span>
        </div>
        <div className="modal-body">
          <MapEditor ref={mapEditorRef} missionId={missionId} />
        </div>
        <div className="modal-footer">
          <div className="modal-footer-start">
            <button type="button" className="btn" onClick={() => mapEditorRef.current?.clear()}>
              Clear
            </button>
            <button type="button" className="btn" onClick={() => mapEditorRef.current?.deleteSelected()}>
              Delete Selected
            </button>
          </div>
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

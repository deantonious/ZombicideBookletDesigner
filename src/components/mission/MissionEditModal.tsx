import { MissionEditor } from './MissionEditor';

export function MissionEditModal({ missionId, onClose }: { missionId: string; onClose: () => void }) {
  return (
    <div className="modal-overlay no-print" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="title">Edit Mission</span>
        </div>
        <div className="modal-body">
          <MissionEditor missionId={missionId} />
        </div>
        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

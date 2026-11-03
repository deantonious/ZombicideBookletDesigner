import { useState } from 'react';
import { CollapsibleSection } from '../layout/CollapsibleSection';
import { useCampaignStore } from '../../store/campaignStore';
import { useDialogStore } from '../../store/dialogStore';
import { useTranslation } from '../../i18n/LocaleContext';

export function MissionList({
  onEditMission,
}: {
  onEditMission: (missionId: string) => void;
}) {
  const { t } = useTranslation();
  const missions = useCampaignStore((s) => s.campaign.missions);
  const activeMissionId = useCampaignStore((s) => s.activeMissionId);
  const addMission = useCampaignStore((s) => s.addMission);
  const removeMission = useCampaignStore((s) => s.removeMission);
  const moveMission = useCampaignStore((s) => s.moveMission);
  // Local view state only (same pattern as RepeatableListEditor's drag-reorder).
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  const endDrag = () => {
    setDragIndex(null);
    setOverIndex(null);
  };

  return (
    <CollapsibleSection
      id="missions"
      title={t('missionList.title')}
      actions={
        <button
          type="button"
          className="btn btn-compact"
          onClick={() => {
            const id = addMission();
            onEditMission(id);
          }}
        >
          {t('missionList.addMission')}
        </button>
      }
    >

      <ul className="mission-list">
        {missions.map((mission, index) => {
          const showOver = dragIndex !== null && overIndex === index && dragIndex !== index;
          // Indicator line sits on the side the dragged row will land on.
          const overClass = showOver
            ? dragIndex < index
              ? ' drag-over-after'
              : ' drag-over-before'
            : '';
          return (
            <li
              key={mission.id}
              className={`${mission.id === activeMissionId ? 'active' : ''}${dragIndex === index ? ' dragging' : ''}${overClass}`}
              onClick={() => onEditMission(mission.id)}
              onDragOver={(e) => {
                if (dragIndex !== null) {
                  e.preventDefault();
                  setOverIndex(index);
                }
              }}
              onDragLeave={() => {
                setOverIndex((current) => (current === index ? null : current));
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null) moveMission(dragIndex, index);
                endDrag();
              }}
            >
              <button
                type="button"
                className="drag-handle"
                title={t('common.reorder')}
                draggable
                onClick={(e) => e.stopPropagation()}
                onDragStart={(e) => {
                  setDragIndex(index);
                  e.dataTransfer.effectAllowed = 'move';
                  // Firefox refuses to start a drag with no payload.
                  e.dataTransfer.setData('text/plain', String(index));
                  const row = e.currentTarget.closest('li');
                  if (row) e.dataTransfer.setDragImage(row, 0, 0);
                }}
                onDragEnd={endDrag}
                onKeyDown={(e) => {
                  // Keyboard parity with the mouse (plain or Alt+Arrow).
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    moveMission(index, index - 1);
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    moveMission(index, index + 1);
                  }
                }}
              >
                ⠿
              </button>
              <span className="mission-name">{mission.name || t('missionList.untitled')}</span>
              <button
                type="button"
                className="icon-btn icon-btn-danger"
                title={t('missionList.deleteMission')}
                onClick={async (e) => {
                  // Stop propagation first, synchronously - the row's own
                  // onClick (open the mission edit modal) must not fire, and
                  // that has to happen before the await below yields control,
                  // not after.
                  e.stopPropagation();
                  const confirmed = await useDialogStore.getState().confirm({
                    title: t('missionList.confirmDeleteTitle'),
                    message: t('missionList.confirmDelete', { name: mission.name }),
                    confirmLabel: t('common.delete'),
                    danger: true,
                  });
                  if (confirmed) removeMission(mission.id);
                }}
              >
                ✕
              </button>
            </li>
          );
        })}
      </ul>
    </CollapsibleSection>
  );
}

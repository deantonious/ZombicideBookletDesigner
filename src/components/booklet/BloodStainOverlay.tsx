import type { PointerEvent as ReactPointerEvent } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { scaleOf } from './previewScale';
import type { BloodStain } from '../../data/types';

/**
 * A draggable blood-stain glyph rendered directly on the printed page.
 * Dragging only ever matters on-screen (in the booklet preview); during
 * print/PDF capture there is no pointer input, so these handlers are
 * simply inert there.
 */
export function BloodStainOverlay({
  missionId,
  stain,
  selected,
  onSelect,
}: {
  missionId: string;
  stain: BloodStain;
  selected: boolean;
  onSelect: () => void;
}) {
  const updateBloodStain = useCampaignStore((s) => s.updateBloodStain);

  function handlePointerDown(e: ReactPointerEvent<HTMLSpanElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startOffsetX = stain.offsetX;
    const startOffsetY = stain.offsetY;
    const s = scaleOf(target);

    function handleMove(moveEvent: PointerEvent) {
      updateBloodStain(missionId, stain.id, {
        offsetX: startOffsetX + (moveEvent.clientX - startClientX) / s,
        offsetY: startOffsetY + (moveEvent.clientY - startClientY) / s,
      });
    }

    function handleUp() {
      target.removeEventListener('pointermove', handleMove);
      target.removeEventListener('pointerup', handleUp);
      target.releasePointerCapture(e.pointerId);
    }

    target.addEventListener('pointermove', handleMove);
    target.addEventListener('pointerup', handleUp);
  }

  return (
    <span
      className={`stain background-stain${selected ? ' selected' : ''}`}
      style={{
        fontSize: stain.size,
        left: stain.offsetX,
        top: stain.offsetY,
        transform: `translate(-50%, -50%) rotate(${stain.rotation}deg)`,
      }}
      onPointerDown={handlePointerDown}
      onClick={(e) => e.stopPropagation()}
    >
      {stain.type}
    </span>
  );
}

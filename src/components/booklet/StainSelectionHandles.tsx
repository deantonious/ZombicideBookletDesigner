import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { scaleOf } from './previewScale';
import type { BloodStain } from '../../data/types';

const MIN_SIZE = 16;
const MAX_SIZE = 220;

/**
 * Rotate + resize handles for the currently-selected blood stain, drawn as a
 * dashed bounding box around the glyph. Positioned with the same
 * translate(-50%,-50%)-then-rotate transform as BloodStainOverlay itself
 * (see that component) so the box always exactly frames the glyph.
 *
 * Each handle's onClick stops propagation in addition to its pointerdown -
 * preventDefault() on pointerdown does NOT reliably suppress the browser's
 * own follow-up click event for mouse-type pointers (only for touch), so
 * without this a rotate/resize drag's pointerup is followed by a click that
 * bubbles to the page's click-to-add/deselect handler and immediately
 * clears the very selection you just finished dragging.
 */
export function StainSelectionHandles({
  missionId,
  stain,
  pageRef,
}: {
  missionId: string;
  stain: BloodStain;
  pageRef: RefObject<HTMLDivElement | null>;
}) {
  const updateBloodStain = useCampaignStore((s) => s.updateBloodStain);

  function getCenter() {
    const page = pageRef.current;
    if (!page) return { x: 0, y: 0 };
    const rect = page.getBoundingClientRect();
    const s = scaleOf(page);
    return { x: rect.left + stain.offsetX * s, y: rect.top + stain.offsetY * s };
  }

  function handleRotatePointerDown(e: ReactPointerEvent<HTMLSpanElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const center = getCenter();

    function handleMove(moveEvent: PointerEvent) {
      const angle = (Math.atan2(moveEvent.clientY - center.y, moveEvent.clientX - center.x) * 180) / Math.PI;
      const rotation = Math.round(((angle + 90) % 360 + 360) % 360);
      updateBloodStain(missionId, stain.id, { rotation });
    }
    function handleUp() {
      target.removeEventListener('pointermove', handleMove);
      target.removeEventListener('pointerup', handleUp);
      target.releasePointerCapture(e.pointerId);
    }
    target.addEventListener('pointermove', handleMove);
    target.addEventListener('pointerup', handleUp);
  }

  function handleResizePointerDown(e: ReactPointerEvent<HTMLSpanElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const center = getCenter();
    const startDist = Math.hypot(e.clientX - center.x, e.clientY - center.y) || 1;
    const startSize = stain.size;

    function handleMove(moveEvent: PointerEvent) {
      const dist = Math.hypot(moveEvent.clientX - center.x, moveEvent.clientY - center.y);
      const nextSize = Math.round(Math.min(MAX_SIZE, Math.max(MIN_SIZE, startSize * (dist / startDist))));
      updateBloodStain(missionId, stain.id, { size: nextSize });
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
    <div
      className="stain-handles no-print"
      style={{
        left: stain.offsetX,
        top: stain.offsetY,
        width: stain.size,
        height: stain.size,
        transform: `translate(-50%, -50%) rotate(${stain.rotation}deg)`,
      }}
    >
      <span
        className="stain-handle stain-handle-rotate"
        onPointerDown={handleRotatePointerDown}
        onClick={(e) => e.stopPropagation()}
      />
      <span
        className="stain-handle stain-handle-resize"
        onPointerDown={handleResizePointerDown}
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}

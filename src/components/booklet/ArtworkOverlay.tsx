import type { PointerEvent as ReactPointerEvent } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { scaleOf } from './previewScale';
import type { PlacedArtwork } from '../../data/types';

/**
 * A draggable item illustration rendered directly on the printed page - the
 * artwork equivalent of BloodStainOverlay (same drag mechanics, see that
 * component). Dragging only ever matters on-screen; during print/PDF
 * capture there is no pointer input, so these handlers are simply inert
 * there.
 */
export function ArtworkOverlay({
  missionId,
  artwork,
  selected,
  onSelect,
  onAspectRatio,
}: {
  missionId: string;
  artwork: PlacedArtwork;
  selected: boolean;
  onSelect: () => void;
  onAspectRatio: (ratio: number) => void;
}) {
  const updateArtwork = useCampaignStore((s) => s.updateArtwork);

  function handlePointerDown(e: ReactPointerEvent<HTMLImageElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startOffsetX = artwork.offsetX;
    const startOffsetY = artwork.offsetY;
    const s = scaleOf(target);

    function handleMove(moveEvent: PointerEvent) {
      updateArtwork(missionId, artwork.id, {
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
    <img
      className={`placed-artwork${selected ? ' selected' : ''}`}
      src={artwork.source}
      alt=""
      draggable={false}
      style={{
        width: artwork.size,
        height: 'auto',
        left: artwork.offsetX,
        top: artwork.offsetY,
        transform: `translate(-50%, -50%) rotate(${artwork.rotation}deg)`,
      }}
      onLoad={(e) => onAspectRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight || 1)}
      onPointerDown={handlePointerDown}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

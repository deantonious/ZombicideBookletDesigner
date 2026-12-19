import { useState, type MouseEvent, type RefObject } from 'react';
import { BloodStainOverlay } from './BloodStainOverlay';
import { StainSelectionHandles } from './StainSelectionHandles';
import { ArtworkOverlay } from './ArtworkOverlay';
import { ArtworkSelectionHandles } from './ArtworkSelectionHandles';
import { useCampaignStore } from '../../store/campaignStore';
import { FIRST_PAGE, resolveDecorationPage } from '../../data/decorationPages';
import { scaleOf } from './previewScale';
import type { Mission } from '../../data/types';

/**
 * Click handler for one booklet page: places the armed stain/artwork on THAT
 * page (storing `pageKey`, undefined for the first page), else deselects.
 * Coordinates are relative to the clicked page element.
 */
export function usePageDecorationClick(missionId: string, pageKey: string) {
  return usePageDecorationClickFor(missionId)(pageKey);
}

/** Same, for a component that hosts several pages: call the result with each page's key. */
export function usePageDecorationClickFor(missionId: string) {
  const addMode = useCampaignStore((s) => s.addMode);
  const setAddMode = useCampaignStore((s) => s.setAddMode);
  const stainType = useCampaignStore((s) => s.stainType);
  const artworkSource = useCampaignStore((s) => s.artworkSource);
  const addBloodStain = useCampaignStore((s) => s.addBloodStain);
  const addArtwork = useCampaignStore((s) => s.addArtwork);
  const clearSelection = useCampaignStore((s) => s.clearSelection);

  return (pageKey: string) => (e: MouseEvent<HTMLDivElement>) => {
    const page = pageKey === FIRST_PAGE ? undefined : pageKey;
    if (addMode !== 'stain' && addMode !== 'artwork') {
      clearSelection();
      return;
    }
    const s = scaleOf(e.currentTarget);
    const rect = e.currentTarget.getBoundingClientRect();
    const offsetX = Math.round((e.clientX - rect.left) / s);
    const offsetY = Math.round((e.clientY - rect.top) / s);
    if (addMode === 'stain') {
      addBloodStain(missionId, { type: stainType, offsetX, offsetY, ...(page ? { page } : {}) });
    } else {
      addArtwork(missionId, { source: artworkSource, offsetX, offsetY, ...(page ? { page } : {}) });
    }
    // One pick = one placement.
    setAddMode(null);
  };
}

/**
 * The stains + artwork (and the selected item's handles) that belong on one
 * booklet page. `existingPages` is the set of page keys that currently exist
 * for the mission (decorationPages.ts): items whose page no longer exists are
 * drawn on the first page instead of vanishing. `pageRef` is this page's own
 * element (the handles measure against the page the item is ON).
 */
export function PageDecorations({
  mission,
  pageKey,
  existingPages,
  pageRef,
}: {
  mission: Mission;
  pageKey: string;
  existingPages: ReadonlySet<string>;
  pageRef: RefObject<HTMLDivElement | null>;
}) {
  const missionId = mission.id;
  const selectedStain = useCampaignStore((s) => s.selectedStain);
  const selectedArtwork = useCampaignStore((s) => s.selectedArtwork);
  const selectStain = useCampaignStore((s) => s.selectStain);
  const selectArtwork = useCampaignStore((s) => s.selectArtwork);
  const setStainType = useCampaignStore((s) => s.setStainType);
  const setArtworkSource = useCampaignStore((s) => s.setArtworkSource);
  const [artworkAspects, setArtworkAspects] = useState<Record<string, number>>({});

  const stains = mission.bloodStains.filter((s) => resolveDecorationPage(s.page, existingPages) === pageKey);
  const artworks = (mission.artworks ?? []).filter((a) => resolveDecorationPage(a.page, existingPages) === pageKey);
  const activeStain =
    selectedStain?.missionId === missionId ? (stains.find((s) => s.id === selectedStain.stainId) ?? null) : null;
  const activeArtwork =
    selectedArtwork?.missionId === missionId
      ? (artworks.find((a) => a.id === selectedArtwork.artworkId) ?? null)
      : null;

  return (
    <>
      {stains.map((stain) => (
        <BloodStainOverlay
          key={stain.id}
          missionId={missionId}
          stain={stain}
          selected={activeStain?.id === stain.id}
          onSelect={() => {
            selectStain(missionId, stain.id);
            setStainType(stain.type);
          }}
        />
      ))}

      {activeStain && <StainSelectionHandles missionId={missionId} stain={activeStain} pageRef={pageRef} />}

      {artworks.map((artwork) => (
        <ArtworkOverlay
          key={artwork.id}
          missionId={missionId}
          artwork={artwork}
          selected={activeArtwork?.id === artwork.id}
          onSelect={() => {
            selectArtwork(missionId, artwork.id);
            setArtworkSource(artwork.source);
          }}
          onAspectRatio={(ratio) => setArtworkAspects((prev) => ({ ...prev, [artwork.id]: ratio }))}
        />
      ))}

      {activeArtwork && (
        <ArtworkSelectionHandles
          missionId={missionId}
          artwork={activeArtwork}
          aspectRatio={artworkAspects[activeArtwork.id] ?? 1}
          pageRef={pageRef}
        />
      )}
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { CollapsibleSection } from './CollapsibleSection';
import { StainTypePicker } from '../mission/StainTypePicker';
import { ArtworkPicker } from '../mission/ArtworkPicker';
import { BLOOD_STAIN_GLYPHS } from '../../data/assetManifest';
import { readFileAsDataUrl } from '../../utils/readFileAsDataUrl';
import { scaleOf, unscaledRect } from '../booklet/previewScale';
import { useTranslation } from '../../i18n/LocaleContext';

const STAIN_EDGE_MARGIN = 40;

/*
 * Sidebar sections for placing Artwork items and Blood Stains (they replaced
 * the old floating panels - see docs/architecture/floating-toolbars.md).
 * Randomize acts on `activeMissionId`, the mission scrolled into view;
 * selection/delete act on whichever mission the selected item belongs to.
 * Placing a new item happens in MissionPage's own click handler (only the
 * page knows the click's page-relative coordinates).
 */

function AppliesTo() {
  const { t } = useTranslation();
  const activeMissionId = useCampaignStore((s) => s.activeMissionId);
  const missions = useCampaignStore((s) => s.campaign.missions);
  const index = missions.findIndex((m) => m.id === activeMissionId);
  const name = index < 0 ? null : missions[index].name || t('missionList.untitled');
  return <p className="decoration-target">{name ? t('decorations.appliesTo', { name }) : t('decorations.noMission')}</p>;
}

/** Delete key removes the selected item; Escape disarms add mode. */
export function useDecorationKeys() {
  const addMode = useCampaignStore((s) => s.addMode);
  const setAddMode = useCampaignStore((s) => s.setAddMode);
  const selectedStain = useCampaignStore((s) => s.selectedStain);
  const selectedArtwork = useCampaignStore((s) => s.selectedArtwork);
  const removeBloodStain = useCampaignStore((s) => s.removeBloodStain);
  const removeArtwork = useCampaignStore((s) => s.removeArtwork);

  useEffect(() => {
    if (!selectedStain && !selectedArtwork && !addMode) return;

    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'Escape' && addMode) {
        setAddMode(null);
        return;
      }
      if (e.key !== 'Delete') return;
      if (selectedStain) removeBloodStain(selectedStain.missionId, selectedStain.stainId);
      else if (selectedArtwork) removeArtwork(selectedArtwork.missionId, selectedArtwork.artworkId);
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [addMode, setAddMode, selectedStain, selectedArtwork, removeBloodStain, removeArtwork]);
}

export function ArtworkSection() {
  const { t } = useTranslation();
  const storedCustomArtworks = useCampaignStore((s) => s.campaign.customArtworks);
  // customArtworks was added after the initial release - older campaigns lack it.
  const customArtworks = storedCustomArtworks ?? [];
  const addMode = useCampaignStore((s) => s.addMode);
  const setAddMode = useCampaignStore((s) => s.setAddMode);
  const artworkSource = useCampaignStore((s) => s.artworkSource);
  const setArtworkSource = useCampaignStore((s) => s.setArtworkSource);
  const selectedArtwork = useCampaignStore((s) => s.selectedArtwork);
  const removeArtwork = useCampaignStore((s) => s.removeArtwork);
  const updateArtwork = useCampaignStore((s) => s.updateArtwork);
  const addCustomArtwork = useCampaignStore((s) => s.addCustomArtwork);
  const removeCustomArtwork = useCampaignStore((s) => s.removeCustomArtwork);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // No explicit add-mode toggle: picking an item retypes the selected placed
  // artwork, or arms add mode so the next page click places one (clicking the
  // armed item again disarms).
  function handleArtworkSourceChange(source: string) {
    if (selectedArtwork) {
      setArtworkSource(source);
      updateArtwork(selectedArtwork.missionId, selectedArtwork.artworkId, { source });
      return;
    }
    if (addMode === 'artwork' && artworkSource === source) {
      setAddMode(null);
      return;
    }
    setArtworkSource(source);
    setAddMode('artwork');
  }

  function handleDeleteSelectedArtwork() {
    if (!selectedArtwork) return;
    removeArtwork(selectedArtwork.missionId, selectedArtwork.artworkId);
  }

  async function handleFileChange(file: File) {
    const dataUrl = await readFileAsDataUrl(file);
    addCustomArtwork(dataUrl);
    handleArtworkSourceChange(dataUrl);
  }

  // Highlight only while the value means something (armed, or matching the
  // selected placed item).
  const pickerValue = addMode === 'artwork' || selectedArtwork ? artworkSource : '';

  return (
    <CollapsibleSection id="artwork" title={t('decorations.artwork')}>
      <div className="decoration-section">
        <ArtworkPicker
          value={pickerValue}
          onChange={handleArtworkSourceChange}
          customArtworks={customArtworks}
          onRemoveCustom={removeCustomArtwork}
        />
        <div className="toolbar-actions-row">
          <button type="button" className="btn btn-compact" onClick={() => fileInputRef.current?.click()}>
            {t('decorations.upload')}
          </button>
          <button type="button" className="btn btn-compact" disabled={!selectedArtwork} onClick={handleDeleteSelectedArtwork}>
            {t('decorations.delete')}
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFileChange(file);
            e.target.value = '';
          }}
        />
      </div>
    </CollapsibleSection>
  );
}

export function StainsSection() {
  const { t } = useTranslation();
  const activeMissionId = useCampaignStore((s) => s.activeMissionId);
  const addMode = useCampaignStore((s) => s.addMode);
  const setAddMode = useCampaignStore((s) => s.setAddMode);
  const stainType = useCampaignStore((s) => s.stainType);
  const setStainType = useCampaignStore((s) => s.setStainType);
  const selectedStain = useCampaignStore((s) => s.selectedStain);
  const removeBloodStain = useCampaignStore((s) => s.removeBloodStain);
  const updateBloodStain = useCampaignStore((s) => s.updateBloodStain);
  const regenerateRandomBloodStains = useCampaignStore((s) => s.regenerateRandomBloodStains);
  const [stainCount, setStainCount] = useState(5);

  function handleStainTypeChange(type: string) {
    if (selectedStain) {
      setStainType(type);
      updateBloodStain(selectedStain.missionId, selectedStain.stainId, { type });
      return;
    }
    if (addMode === 'stain' && stainType === type) {
      setAddMode(null);
      return;
    }
    setStainType(type);
    setAddMode('stain');
  }

  function handleDeleteSelectedStain() {
    if (!selectedStain) return;
    removeBloodStain(selectedStain.missionId, selectedStain.stainId);
  }

  const pickerValue = addMode === 'stain' || selectedStain ? stainType : '';

  function handleRegenerate() {
    if (!activeMissionId) return;
    const pageEl = document.querySelector<HTMLElement>(`[data-mission-id="${activeMissionId}"] .page`);
    if (!pageEl) return;
    const s = scaleOf(pageEl);
    const mainEl = pageEl.querySelector('main');
    const contentRect = mainEl ? unscaledRect(mainEl, s) : null;
    const rect = unscaledRect(pageEl, s);
    const spanX = Math.max(0, rect.width - STAIN_EDGE_MARGIN * 2);
    const spanY = Math.max(0, rect.height - STAIN_EDGE_MARGIN * 2);

    function pickOffset(): { offsetX: number; offsetY: number } {
      let offsetX = 0;
      let offsetY = 0;
      for (let attempt = 0; attempt < 20; attempt++) {
        offsetX = Math.round(STAIN_EDGE_MARGIN + Math.random() * spanX);
        offsetY = Math.round(STAIN_EDGE_MARGIN + Math.random() * spanY);
        if (!contentRect) break;
        const pageX = rect.left + offsetX;
        const pageY = rect.top + offsetY;
        const insideContent =
          pageX >= contentRect.left &&
          pageX <= contentRect.right &&
          pageY >= contentRect.top &&
          pageY <= contentRect.bottom;
        if (!insideContent) break;
      }
      return { offsetX, offsetY };
    }

    const stains = Array.from({ length: stainCount }, () => ({
      type: BLOOD_STAIN_GLYPHS[Math.floor(Math.random() * BLOOD_STAIN_GLYPHS.length)],
      ...pickOffset(),
      rotation: Math.round(Math.random() * 24) * 15,
      size: 48 + Math.round(Math.random() * 32),
    }));
    regenerateRandomBloodStains(activeMissionId, stains);
  }

  return (
    <CollapsibleSection id="stains" title={t('decorations.stains')}>
      <div className="decoration-section">
        <AppliesTo />
        <StainTypePicker value={pickerValue} onChange={handleStainTypeChange} />
        <div className="toolbar-actions-row">
          <label className="stain-count-label">
            #
            <input
              type="number"
              min={1}
              max={50}
              value={stainCount}
              onChange={(e) => setStainCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
            />
          </label>
          <button type="button" className="btn btn-compact" disabled={!activeMissionId} onClick={handleRegenerate}>
            {t('decorations.randomize')}
          </button>
          <button type="button" className="btn btn-compact" disabled={!selectedStain} onClick={handleDeleteSelectedStain}>
            {t('decorations.delete')}
          </button>
        </div>
      </div>
    </CollapsibleSection>
  );
}

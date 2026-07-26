import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { StainTypePicker } from '../mission/StainTypePicker';
import { ArtworkPicker } from '../mission/ArtworkPicker';
import { BLOOD_STAIN_GLYPHS } from '../../data/assetManifest';
import { readFileAsDataUrl } from '../../utils/readFileAsDataUrl';
import { useTranslation } from '../../i18n/LocaleContext';
import type { PageSize } from '../../data/types';

const STAIN_EDGE_MARGIN = 40;
// Minimum on-screen distance kept between the two panels, both for their
// default stacked position and while either is being dragged (see
// useDraggablePanel's `keepMinGap` below) - the two numbers are the same
// requirement (never closer than this), so they share one constant.
const PANEL_GAP = 25;

/**
 * Makes a panel free-draggable within `.app-main` (the work panel to the
 * right of the sidebar), starting from wherever CSS (or, for the stains
 * panel, a sibling-height measurement - see FloatingToolbars' `artworkHeight`
 * state) placed it by default. Before the first drag, `pos` is null and the
 * panel renders at its own independent default `position: absolute` spot;
 * dragging switches it to `position: fixed` at an explicit left/top that's
 * then clamped to `.app-main`'s bounding rect on every move, so it can't be
 * dropped behind the sidebar or off the bottom of the viewport. Each panel's
 * *default* position is intentionally never derived from the other's
 * *current* drag state (no shared flex parent) - dragging one away must not
 * shift the other. Fixed positioning (not absolute) while dragging is
 * deliberate: it keeps the panel exactly where the user left it on screen as
 * `.app-main` scrolls, matching the "floating" behavior the sticky anchor
 * gave every panel before it had ever been dragged.
 *
 * `otherPanelRef` is the sibling panel currently NOT being dragged - on
 * every move, after clamping to `.app-main`, the candidate position is also
 * pushed out of a `PANEL_GAP`-px keep-out zone around the other panel's
 * *live* rect (wherever it currently is, default or itself dragged), so the
 * two panels can never be dragged into overlapping or closer than that gap.
 * The push-out resolves along whichever single axis needs the smallest
 * correction (standard AABB collision resolution), so a drag that grazes
 * the other panel deflects around it rather than snapping to a corner.
 */
function useDraggablePanel(
  panelRef: RefObject<HTMLDivElement | null>,
  otherPanelRef: RefObject<HTMLDivElement | null>,
) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  function onDragHandlePointerDown(e: ReactPointerEvent<HTMLElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    const grabOffsetX = e.clientX - rect.left;
    const grabOffsetY = e.clientY - rect.top;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);

    function clampToWorkArea(left: number, top: number) {
      const workRect = document.querySelector('.app-main')?.getBoundingClientRect();
      if (!workRect) return { left, top };
      const w = panel!.offsetWidth;
      const h = panel!.offsetHeight;
      return {
        left: Math.min(Math.max(left, workRect.left), Math.max(workRect.left, workRect.right - w)),
        top: Math.min(Math.max(top, workRect.top), Math.max(workRect.top, workRect.bottom - h)),
      };
    }

    function keepMinGap(left: number, top: number) {
      const other = otherPanelRef.current?.getBoundingClientRect();
      if (!other) return { left, top };
      const w = panel!.offsetWidth;
      const h = panel!.offsetHeight;
      const right = left + w;
      const bottom = top + h;
      const keepOutLeft = other.left - PANEL_GAP;
      const keepOutTop = other.top - PANEL_GAP;
      const keepOutRight = other.right + PANEL_GAP;
      const keepOutBottom = other.bottom + PANEL_GAP;

      const overlapsX = left < keepOutRight && right > keepOutLeft;
      const overlapsY = top < keepOutBottom && bottom > keepOutTop;
      if (!(overlapsX && overlapsY)) return { left, top };

      // How far to push in each of the four directions to clear the
      // keep-out zone; the smallest-magnitude option is the least
      // disruptive correction, so that's the one applied.
      const corrections = [
        { axis: 'x' as const, delta: keepOutLeft - right }, // push left (negative)
        { axis: 'x' as const, delta: keepOutRight - left }, // push right (positive)
        { axis: 'y' as const, delta: keepOutTop - bottom }, // push up (negative)
        { axis: 'y' as const, delta: keepOutBottom - top }, // push down (positive)
      ];
      const best = corrections.reduce((a, b) => (Math.abs(b.delta) < Math.abs(a.delta) ? b : a));

      return best.axis === 'x' ? { left: left + best.delta, top } : { left, top: top + best.delta };
    }

    function handleMove(moveEvent: PointerEvent) {
      const clamped = clampToWorkArea(moveEvent.clientX - grabOffsetX, moveEvent.clientY - grabOffsetY);
      const spaced = keepMinGap(clamped.left, clamped.top);
      // Re-clamp after the push-out in case it moved the panel back out of
      // .app-main's bounds (e.g. the other panel sits flush against an edge).
      setPos(clampToWorkArea(spaced.left, spaced.top));
    }
    function handleUp() {
      handle.removeEventListener('pointermove', handleMove);
      handle.removeEventListener('pointerup', handleUp);
      handle.releasePointerCapture(e.pointerId);
    }
    handle.addEventListener('pointermove', handleMove);
    handle.addEventListener('pointerup', handleUp);
  }

  const style = pos ? { left: pos.left, top: pos.top } : undefined;
  const className = pos ? 'dragging' : '';

  return { panelRef, style, className, onDragHandlePointerDown };
}

/**
 * A single floating Blood Stains / Artwork toolbar pair, rendered once for
 * the whole booklet preview (not per mission page - see the "Booklet page
 * layout" / "Artwork items" notes in CLAUDE.md for why). Every action here
 * targets `activeMissionId` - the mission currently scrolled into view
 * (see BookletPreview's scrollspy) - except selection/delete, which target
 * whichever mission the currently-selected stain/artwork actually belongs
 * to (a user can click an item on any visible page, not just the focused
 * one). Placing a *new* item still happens via each MissionPage's own
 * click handler (only the clicked page knows the click's page-relative
 * coordinates); this component only owns the shared add-mode/selection
 * state and the actions that don't need a click position (type/source
 * pickers, Regenerate, Delete Selected, the artwork upload library).
 */
export function FloatingToolbars({ pageSize }: { pageSize: PageSize }) {
  const { t } = useTranslation();
  const campaign = useCampaignStore((s) => s.campaign);
  const activeMissionId = useCampaignStore((s) => s.activeMissionId);
  const addMode = useCampaignStore((s) => s.addMode);
  const setAddMode = useCampaignStore((s) => s.setAddMode);
  const stainType = useCampaignStore((s) => s.stainType);
  const setStainType = useCampaignStore((s) => s.setStainType);
  const artworkSource = useCampaignStore((s) => s.artworkSource);
  const setArtworkSource = useCampaignStore((s) => s.setArtworkSource);
  const selectedStain = useCampaignStore((s) => s.selectedStain);
  const selectedArtwork = useCampaignStore((s) => s.selectedArtwork);
  const removeBloodStain = useCampaignStore((s) => s.removeBloodStain);
  const updateBloodStain = useCampaignStore((s) => s.updateBloodStain);
  const removeArtwork = useCampaignStore((s) => s.removeArtwork);
  const updateArtwork = useCampaignStore((s) => s.updateArtwork);
  const regenerateRandomBloodStains = useCampaignStore((s) => s.regenerateRandomBloodStains);
  const addCustomArtwork = useCampaignStore((s) => s.addCustomArtwork);
  const removeCustomArtwork = useCampaignStore((s) => s.removeCustomArtwork);

  const [stainCount, setStainCount] = useState(5);
  // Created outside the hook (rather than inside it) and cross-wired so
  // each panel's drag handler can read the other's live rect for the
  // minimum-gap check - see useDraggablePanel's otherPanelRef param.
  const artworkPanelRef = useRef<HTMLDivElement>(null);
  const stainPanelRef = useRef<HTMLDivElement>(null);
  const artworkPanel = useDraggablePanel(artworkPanelRef, stainPanelRef);
  const stainPanel = useDraggablePanel(stainPanelRef, artworkPanelRef);
  const artworkFileInputRef = useRef<HTMLInputElement>(null);

  // The stains panel's default (undragged) top offset is measured off the
  // artwork panel's actual rendered height, not assumed from a flex parent -
  // see the .floating-toolbars-left comment in editor.css for why a flex
  // column can't be used here. Re-observes whenever the panel element itself
  // changes (mission switch re-renders this component) and tracks live
  // height changes (e.g. the artwork library grid growing after an upload).
  const [artworkHeight, setArtworkHeight] = useState(0);
  useEffect(() => {
    const el = artworkPanel.panelRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      // Not entry.contentRect.height - that's always the content box
      // (excludes padding/border regardless of box-sizing), but the panel
      // is border-box (see .stain-toolbar in editor.css) and gets
      // positioned by its full rendered height - using contentRect here
      // silently ate ~20px (this panel's padding+border) off the gap below
      // it, e.g. turning an intended 25px PANEL_GAP into ~5px on screen.
      setArtworkHeight(el.getBoundingClientRect().height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeMissionId]);
  const stainsDefaultStyle = { left: 0, top: artworkHeight + PANEL_GAP };

  const activeMission = campaign.missions.find((m) => m.id === activeMissionId) ?? null;
  // customArtworks was added after the initial release - see Campaign's
  // comment in types.ts - a campaign loaded before this field existed
  // won't have it.
  const customArtworks = campaign.customArtworks ?? [];

  // There's no explicit "add mode" toggle anymore - clicking a picker item
  // either retypes the currently-selected placed item (if one is selected)
  // or arms `addMode` so the *next* page click places a fresh one, and
  // clicking the same already-armed item again disarms it (the only way to
  // back out of "armed" without placing something). MissionPage's
  // handlePageClick disarms addMode itself right after placing, so picking
  // one item places exactly one instance, not a continuous stream.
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

  function handleDeleteSelectedStain() {
    if (!selectedStain) return;
    removeBloodStain(selectedStain.missionId, selectedStain.stainId);
  }

  function handleDeleteSelectedArtwork() {
    if (!selectedArtwork) return;
    removeArtwork(selectedArtwork.missionId, selectedArtwork.artworkId);
  }

  function handleUploadArtwork(dataUrl: string) {
    addCustomArtwork(dataUrl);
    handleArtworkSourceChange(dataUrl);
  }

  async function handleArtworkFileChange(file: File) {
    const dataUrl = await readFileAsDataUrl(file);
    handleUploadArtwork(dataUrl);
  }

  // The picker's own highlighted swatch should only reflect
  // stainType/artworkSource while that value actually means something
  // (armed to place, or matching the currently-selected placed item) -
  // otherwise a value chosen for a previous placement/edit would stay
  // highlighted forever with nothing selected or armed.
  const stainPickerValue = addMode === 'stain' || selectedStain ? stainType : '';
  const artworkPickerValue = addMode === 'artwork' || selectedArtwork ? artworkSource : '';

  useEffect(() => {
    if (!selectedStain && !selectedArtwork) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Delete') return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (selectedStain) removeBloodStain(selectedStain.missionId, selectedStain.stainId);
      else if (selectedArtwork) removeArtwork(selectedArtwork.missionId, selectedArtwork.artworkId);
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedStain, selectedArtwork, removeBloodStain, removeArtwork]);

  function handleRegenerate() {
    if (!activeMission) return;
    const pageEl = document.querySelector<HTMLElement>(`[data-mission-id="${activeMission.id}"] .page`);
    if (!pageEl) return;
    const contentRect = pageEl.querySelector('main')?.getBoundingClientRect() ?? null;
    const rect = pageEl.getBoundingClientRect();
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
    regenerateRandomBloodStains(activeMission.id, stains);
  }

  if (!activeMission) return null;

  return (
    <div className="floating-toolbars-anchor no-print" data-page-size={pageSize}>
      <div className="floating-toolbars-left">
        <div
          ref={artworkPanel.panelRef}
          className={['stain-toolbar', 'artwork-toolbar', artworkPanel.className, 'no-print'].filter(Boolean).join(' ')}
          style={artworkPanel.style}
        >
          <span className="stain-toolbar-label" onPointerDown={artworkPanel.onDragHandlePointerDown}>
            <span className="drag-handle-icon" aria-hidden="true" />
            {t('floatingToolbars.artwork')}
          </span>
          <ArtworkPicker
            value={artworkPickerValue}
            onChange={handleArtworkSourceChange}
            customArtworks={customArtworks}
            onRemoveCustom={removeCustomArtwork}
          />
          <div className="toolbar-actions-row">
            <button type="button" className="btn btn-compact" onClick={() => artworkFileInputRef.current?.click()}>
              {t('floatingToolbars.upload')}
            </button>
            <button type="button" className="btn btn-compact" disabled={!selectedArtwork} onClick={handleDeleteSelectedArtwork}>
              {t('floatingToolbars.delete')}
            </button>
          </div>
          <input
            ref={artworkFileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleArtworkFileChange(file);
              e.target.value = '';
            }}
          />
        </div>

        <div
          ref={stainPanel.panelRef}
          className={['stain-toolbar', 'stains-toolbar', stainPanel.className, 'no-print'].filter(Boolean).join(' ')}
          style={stainPanel.style ?? stainsDefaultStyle}
        >
          <span className="stain-toolbar-label" onPointerDown={stainPanel.onDragHandlePointerDown}>
            <span className="drag-handle-icon" aria-hidden="true" />
            {t('floatingToolbars.stains')}
          </span>
          <StainTypePicker value={stainPickerValue} onChange={handleStainTypeChange} />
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
          <div className="toolbar-actions-row">
            <button type="button" className="btn btn-compact" onClick={handleRegenerate}>
              {t('floatingToolbars.randomize')}
            </button>
            <button type="button" className="btn btn-compact" disabled={!selectedStain} onClick={handleDeleteSelectedStain}>
              {t('floatingToolbars.delete')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

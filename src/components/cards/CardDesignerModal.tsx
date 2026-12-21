import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CardFace, type CardSide } from '../../cards/render/CardFace';
import { downloadPngBlob, rasterizeCardFaceOffscreen, rasterizeCardSvg } from '../../cards/render/rasterize';
import { clearCardImageId, collectCardImageIds } from '../../data/cards/imageRefs';
import { downloadCardJson } from '../../data/cards/importExport';
import { CARD_DIMENSIONS, type CardBloodStain, type ImageRef, type StudioCard } from '../../data/cards/types';
import { useCardLibraryStore } from '../../store/cardLibraryStore';
import { useCardModalStore } from '../../store/cardModalStore';
import { useDialogStore } from '../../store/dialogStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { CardDraftImageContext } from './CardDraftImageContext';
import { CharacterCardForm } from './CharacterCardForm';
import { ItemCardForm } from './ItemCardForm';
import { NoteCardForm } from './NoteCardForm';
import { ObjectiveCardForm } from './ObjectiveCardForm';
import { SpawnCardForm } from './SpawnCardForm';

function supportsStains(card: StudioCard): card is Extract<StudioCard, { type: 'note' | 'objective' }> {
  return card.type === 'note' || card.type === 'objective';
}

type ZoomMode = 'fit' | 1 | 1.5 | 2;
type PreviewMode = 'front' | 'back' | 'both';

function slug(s: string): string {
  return (s || 'card').trim().replace(/[^a-z0-9\-_]+/gi, '_').toLowerCase();
}

export function CardDesignerModal({
  initialCard,
  mode,
  onClose,
}: {
  initialCard: StudioCard;
  mode: 'create' | 'edit';
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const upsertCard = useCardLibraryStore((s) => s.upsertCard);
  const openPrintDialog = useCardModalStore((s) => s.openPrintDialog);
  const [draft, setDraft] = useState<StudioCard>(initialCard);
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() => JSON.stringify(initialCard));
  const [savedOnce, setSavedOnce] = useState(mode === 'edit');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('front');
  const [selectedStainId, setSelectedStainId] = useState<string | null>(
    supportsStains(initialCard) ? (initialCard.bloodStains?.[0]?.id ?? null) : null,
  );
  const [zoom, setZoom] = useState<ZoomMode>('fit');
  const [showGuides, setShowGuides] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [pngBleed, setPngBleed] = useState(true);
  const [pngDpi, setPngDpi] = useState<300 | 600>(300);
  const [exporting, setExporting] = useState(false);

  const frontSvgRef = useRef<SVGSVGElement>(null);
  const backSvgRef = useRef<SVGSVGElement>(null);
  const frontSlotRef = useRef<HTMLDivElement>(null);
  const backSlotRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    targetSide: CardSide;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    mmPerPx: number;
  } | null>(null);
  const stainDragRef = useRef<{
    stainId: string;
    mode: 'move' | 'resize' | 'rotate';
    svgRect: DOMRect;
    mmPerPx: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    centerX: number;
    centerY: number;
  } | null>(null);

  const isDirty = JSON.stringify(draft) !== savedSnapshot;
  const dim = CARD_DIMENSIONS[draft.type];

  const handleClose = useCallback(async () => {
    if (isDirty) {
      const ok = await useDialogStore.getState().confirm({
        title: t('cards.designer.unsavedTitle'),
        message: t('cards.designer.unsavedMessage'),
        confirmLabel: t('cards.designer.discard'),
        danger: true,
      });
      if (!ok) return;
    }
    onClose();
  }, [isDirty, onClose, t]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (useDialogStore.getState().pending) return;
        if (useCardModalStore.getState().printCards) return;
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
        if (supportsStains(draft) && selectedStainId && previewMode !== 'back') {
          e.preventDefault();
          setDraft((prev) => {
            if (!supportsStains(prev)) return prev;
            const next = (prev.bloodStains ?? []).filter((s) => s.id !== selectedStainId);
            return { ...prev, bloodStains: next.length > 0 ? next : undefined };
          });
          setSelectedStainId(null);
        }
        return;
      }
      if (e.key !== 'Escape') return;
      if (useDialogStore.getState().pending) return;
      if (useCardModalStore.getState().printCards) return;
      if (exportOpen) {
        setExportOpen(false);
        return;
      }
      e.preventDefault();
      handleClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [draft.type, exportOpen, handleClose, previewMode, selectedStainId]);

  function handleSave() {
    upsertCard(draft);
    setSavedSnapshot(JSON.stringify(draft));
    setSavedOnce(true);
  }

  function handleDone() {
    if (mode === 'create' || savedOnce || isDirty) {
      upsertCard(draft);
    }
    onClose();
  }

  // Active image ref controlled by drag-to-pan / wheel-to-zoom inside each preview face
  function getActiveImageRef(targetSide: CardSide): ImageRef | null {
    if (draft.type === 'character') {
      if (targetSide === 'front') return draft.portrait;
      if (draft.back.customImage?.imageId) return draft.back.customImage;
      if (draft.back.portrait) return draft.back.portrait;
      return draft.portrait;
    }
    if (draft.type === 'item' || draft.type === 'spawn') {
      if (targetSide === 'front') return draft.art;
      if (typeof draft.back === 'object') return draft.back.customImage;
      return null;
    }
    if (draft.type === 'note' && targetSide === 'front' && draft.frontBg?.imageId) {
      return draft.frontBg;
    }
    if (draft.type === 'objective') {
      return targetSide === 'front' ? draft.art : draft.backArt;
    }
    return null;
  }

  function patchActiveImageRef(targetSide: CardSide, patch: Partial<ImageRef>) {
    setDraft((prev) => {
      if (prev.type === 'character') {
        if (targetSide === 'front') return { ...prev, portrait: { ...prev.portrait, ...patch } };
        if (prev.back.customImage?.imageId) {
          return { ...prev, back: { ...prev.back, customImage: { ...prev.back.customImage, ...patch } } };
        }
        if (prev.back.portrait) {
          return { ...prev, back: { ...prev.back, portrait: { ...prev.back.portrait, ...patch } } };
        }
        return { ...prev, portrait: { ...prev.portrait, ...patch } };
      }
      if (prev.type === 'item' || prev.type === 'spawn') {
        if (targetSide === 'front') return { ...prev, art: { ...prev.art, ...patch } };
        if (typeof prev.back === 'object') {
          return { ...prev, back: { customImage: { ...prev.back.customImage, ...patch } } };
        }
      }
      if (prev.type === 'note' && targetSide === 'front' && prev.frontBg?.imageId) {
        return { ...prev, frontBg: { ...prev.frontBg, ...patch } };
      }
      if (prev.type === 'objective') {
        return targetSide === 'front'
          ? { ...prev, art: { ...prev.art, ...patch } }
          : { ...prev, backArt: { ...prev.backArt, ...patch } };
      }
      return prev;
    });
  }

  function patchStain(stainId: string, patch: Partial<CardBloodStain>) {
    setDraft((prev) => {
      if (!supportsStains(prev)) return prev;
      const list = prev.bloodStains ?? [];
      return {
        ...prev,
        bloodStains: list.map((s) => (s.id === stainId ? { ...s, ...patch } : s)),
      };
    });
  }

  function handleStartDragStain(
    e: React.PointerEvent<SVGElement>,
    stainId: string,
    mode: 'move' | 'resize' | 'rotate',
  ) {
    if (!supportsStains(draft) || !frontSvgRef.current) return;
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    const stain = (draft.bloodStains ?? []).find((s) => s.id === stainId);
    if (!stain) return;
    const svgRect = frontSvgRef.current.getBoundingClientRect();
    const fullW = dim.trimWidthMm + 2 * dim.bleedMm;
    const mmPerPx = svgRect.width > 0 ? fullW / svgRect.width : 0.2;
    stainDragRef.current = {
      stainId,
      mode,
      svgRect,
      mmPerPx,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: stain.x,
      origY: stain.y,
      centerX: stain.x,
      centerY: stain.y,
    };
    setSelectedStainId(stainId);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  useEffect(() => {
    function onPointerMove(e: PointerEvent) {
      const sd = stainDragRef.current;
      if (!sd) return;
      if (sd.mode === 'move') {
        const nx = sd.origX + (e.clientX - sd.startClientX) * sd.mmPerPx;
        const ny = sd.origY + (e.clientY - sd.startClientY) * sd.mmPerPx;
        patchStain(sd.stainId, {
          x: Math.max(-10, Math.min(79, Math.round(nx * 10) / 10)),
          y: Math.max(-10, Math.min(104, Math.round(ny * 10) / 10)),
        });
      } else {
        const px = (e.clientX - sd.svgRect.left) * sd.mmPerPx;
        const py = (e.clientY - sd.svgRect.top) * sd.mmPerPx;
        const dx = px - sd.centerX;
        const dy = py - sd.centerY;
        if (sd.mode === 'resize') {
          const dist = Math.hypot(dx, dy);
          patchStain(sd.stainId, {
            size: Math.max(6, Math.min(120, Math.round(dist * 1.45))),
          });
        } else {
          const deg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI + 90);
          const wrapped = ((deg + 180) % 360 + 360) % 360 - 180;
          patchStain(sd.stainId, { rotation: wrapped });
        }
      }
    }
    function onPointerUp() {
      stainDragRef.current = null;
    }
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const stainEditorProps =
    supportsStains(draft)
      ? {
          selectedStainId,
          onSelectStain: setSelectedStainId,
          onStartDragStain: handleStartDragStain,
        }
      : undefined;

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>, targetSide: CardSide) {
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    if (supportsStains(draft) && targetSide === 'front') {
      setSelectedStainId(null);
    }
    const ref = getActiveImageRef(targetSide);
    const svgEl = targetSide === 'front' ? frontSvgRef.current : backSvgRef.current;
    if (!ref?.imageId || !svgEl) return;
    const rect = svgEl.getBoundingClientRect();
    const fullW = dim.trimWidthMm + 2 * dim.bleedMm;
    const mmPerPx = rect.width > 0 ? fullW / rect.width : 0.2;
    dragRef.current = { targetSide, startX: e.clientX, startY: e.clientY, origX: ref.x, origY: ref.y, mmPerPx };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d) return;
    const dxMm = (e.clientX - d.startX) * d.mmPerPx;
    const dyMm = (e.clientY - d.startY) * d.mmPerPx;
    patchActiveImageRef(d.targetSide, {
      x: Math.round((d.origX + dxMm) * 10) / 10,
      y: Math.round((d.origY + dyMm) * 10) / 10,
    });
  }

  function handlePointerUp() {
    dragRef.current = null;
  }

  const handleWheelRef = useRef<(e: WheelEvent, targetSide: CardSide) => void>(() => {});
  handleWheelRef.current = (e: WheelEvent, targetSide: CardSide) => {
    const ref = getActiveImageRef(targetSide);
    if (!ref?.imageId) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.06 : 1 / 1.06;
    const nextScale = Math.max(0.2, Math.min(5, Math.round(ref.scale * factor * 100) / 100));
    patchActiveImageRef(targetSide, { scale: nextScale });
  };

  // Attach native non-passive wheel listeners so preventDefault blocks page/stage scroll
  useEffect(() => {
    const frontEl = frontSlotRef.current;
    const backEl = backSlotRef.current;
    const onFront = (e: WheelEvent) => handleWheelRef.current(e, 'front');
    const onBack = (e: WheelEvent) => handleWheelRef.current(e, 'back');
    if (frontEl) frontEl.addEventListener('wheel', onFront, { passive: false });
    if (backEl) backEl.addEventListener('wheel', onBack, { passive: false });
    return () => {
      if (frontEl) frontEl.removeEventListener('wheel', onFront);
      if (backEl) backEl.removeEventListener('wheel', onBack);
    };
  }, [previewMode]);

  async function handleExportPng(target: 'front' | 'back' | 'both') {
    setExporting(true);
    setExportOpen(false);
    try {
      const bleedMm = pngBleed ? dim.bleedMm : 0;
      const baseName = `${draft.type}-${slug(draft.name)}`;
      const sides: CardSide[] = target === 'both' ? ['front', 'back'] : [target];
      for (const s of sides) {
        const mountedSvg = s === 'front' ? frontSvgRef.current : backSvgRef.current;
        let blob: Blob;
        if (mountedSvg) {
          blob = await rasterizeCardSvg(mountedSvg, pngDpi, {
            trimWidthMm: dim.trimWidthMm,
            trimHeightMm: dim.trimHeightMm,
            fullBleedMm: dim.bleedMm,
            bleedMm,
            background: '#ffffff',
          });
        } else {
          blob = await rasterizeCardFaceOffscreen(draft, s, pngDpi, bleedMm);
        }
        await downloadPngBlob(blob, `${baseName}-${s}-${pngDpi}dpi${pngBleed ? '-bleed' : ''}.png`);
      }
    } catch (err) {
      await useDialogStore.getState().alert({
        title: t('cards.designer.exportFailed'),
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setExporting(false);
    }
  }

  const singlePreviewStyle =
    zoom === 'fit'
      ? { maxWidth: '100%', width: draft.type === 'character' ? '440px' : '310px' }
      : { width: `${Math.round((dim.trimWidthMm + 2 * dim.bleedMm) * 3.7795 * zoom)}px` };

  const bothPreviewStyle =
    zoom === 'fit'
      ? { maxWidth: '100%', width: draft.type === 'character' ? '330px' : '260px' }
      : { width: `${Math.round((dim.trimWidthMm + 2 * dim.bleedMm) * 3.7795 * zoom)}px` };

  const draftImageContext = useMemo(
    () => ({
      draftImageIds: new Set(collectCardImageIds([draft])),
      clearDraftImageId: (imageId: string) => setDraft((prev) => clearCardImageId(prev, imageId)),
    }),
    [draft],
  );

  return (
    <div className="modal-overlay no-print" onClick={handleClose}>
      <div
        className="modal-panel card-designer-panel"
        role="dialog"
        aria-label={t(`cards.types.${draft.type}`)}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <span className="title">
            {t('cards.designer.titlePrefix')} — {t(`cards.types.${draft.type}`)}
          </span>
          <span className="card-header-meta">
            {dim.trimWidthMm} × {dim.trimHeightMm} mm
          </span>
        </div>

        <div className="modal-body card-designer-body">
          <div className={`card-designer-layout${previewMode === 'both' ? ' is-both' : ''}`}>
            <div className="card-designer-form-pane">
              <CardDraftImageContext.Provider value={draftImageContext}>
                {draft.type === 'character' && (
                  <CharacterCardForm card={draft} onChange={setDraft} />
                )}
                {draft.type === 'item' && <ItemCardForm card={draft} onChange={setDraft} />}
                {draft.type === 'spawn' && <SpawnCardForm card={draft} onChange={setDraft} />}
                {draft.type === 'note' && (
                  <NoteCardForm
                    card={draft}
                    onChange={setDraft}
                    selectedStainId={selectedStainId}
                    onSelectStain={setSelectedStainId}
                  />
                )}
                {draft.type === 'objective' && (
                  <ObjectiveCardForm card={draft} onChange={setDraft} />
                )}
              </CardDraftImageContext.Provider>
            </div>

            <div className="card-designer-preview-pane">
              <div className="card-preview-toolbar">
                <div className="card-segmented">
                  <button
                    type="button"
                    className={previewMode === 'front' ? 'is-active' : undefined}
                    onClick={() => setPreviewMode('front')}
                  >
                    {t('cards.common.front')}
                  </button>
                  <button
                    type="button"
                    className={previewMode === 'back' ? 'is-active' : undefined}
                    onClick={() => setPreviewMode('back')}
                  >
                    {t('cards.common.back')}
                  </button>
                  <button
                    type="button"
                    className={previewMode === 'both' ? 'is-active' : undefined}
                    onClick={() => setPreviewMode('both')}
                  >
                    {t('cards.designer.bothSides')}
                  </button>
                </div>

                <select
                  aria-label={t('cards.designer.zoom')}
                  value={String(zoom)}
                  onChange={(e) =>
                    setZoom(e.target.value === 'fit' ? 'fit' : (Number(e.target.value) as 1 | 1.5 | 2))
                  }
                >
                  <option value="fit">{t('cards.designer.zoomFit')}</option>
                  <option value="1">100%</option>
                  <option value="1.5">150%</option>
                  <option value="2">200%</option>
                </select>

                <label className="toggle-switch card-inline-toggle">
                  <input
                    type="checkbox"
                    checked={showGuides}
                    onChange={(e) => setShowGuides(e.target.checked)}
                  />
                  <span className="toggle-switch-track" />
                  {t('cards.designer.guides')}
                </label>
              </div>

              <div className="card-preview-stage">
                {previewMode === 'both' ? (
                  <div className="card-preview-both">
                    <div
                      ref={frontSlotRef}
                      className="card-preview-slot"
                      onPointerDown={(e) => handlePointerDown(e, 'front')}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                    >
                      <span className="card-preview-slot-label">{t('cards.common.front')}</span>
                      <div className="card-preview-frame" style={bothPreviewStyle}>
                        <CardFace
                          ref={frontSvgRef}
                          card={draft}
                          side="front"
                          showGuides={showGuides}
                          stainEditor={stainEditorProps}
                        />
                      </div>
                    </div>
                    <div
                      ref={backSlotRef}
                      className="card-preview-slot"
                      onPointerDown={(e) => handlePointerDown(e, 'back')}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                    >
                      <span className="card-preview-slot-label">{t('cards.common.back')}</span>
                      <div className="card-preview-frame" style={bothPreviewStyle}>
                        <CardFace ref={backSvgRef} card={draft} side="back" showGuides={showGuides} />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    ref={previewMode === 'front' ? frontSlotRef : backSlotRef}
                    className="card-preview-frame"
                    style={singlePreviewStyle}
                    onPointerDown={(e) => handlePointerDown(e, previewMode)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                  >
                    <CardFace
                      ref={previewMode === 'front' ? frontSvgRef : backSvgRef}
                      card={draft}
                      side={previewMode}
                      showGuides={showGuides}
                      stainEditor={previewMode === 'front' ? stainEditorProps : undefined}
                    />
                  </div>
                )}
              </div>
              <p className="card-preview-hint">{t('cards.designer.panZoomHint')}</p>
            </div>
          </div>
        </div>

        <div className="modal-footer card-designer-footer">
          <div className="card-footer-left">
            <div className="card-export-wrap">
              <button
                type="button"
                className="btn"
                disabled={exporting}
                onClick={() => setExportOpen((v) => !v)}
              >
                {exporting ? t('cards.designer.exporting') : `${t('cards.designer.exportPng')} ▾`}
              </button>
              {exportOpen && (
                <div className="card-export-menu">
                  <label className="card-export-opt">
                    <input
                      type="checkbox"
                      checked={pngBleed}
                      onChange={(e) => setPngBleed(e.target.checked)}
                    />
                    {t('cards.designer.includeBleed')} ({dim.bleedMm} mm)
                  </label>
                  <label className="card-export-opt">
                    DPI:
                    <select value={pngDpi} onChange={(e) => setPngDpi(Number(e.target.value) as 300 | 600)}>
                      <option value={300}>300</option>
                      <option value={600}>600</option>
                    </select>
                  </label>
                  <button type="button" className="btn btn-sm" onClick={() => handleExportPng('front')}>
                    {t('cards.common.front')}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => handleExportPng('back')}>
                    {t('cards.common.back')}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => handleExportPng('both')}>
                    {t('cards.designer.bothSides')}
                  </button>
                </div>
              )}
            </div>
            <button type="button" className="btn" onClick={() => downloadCardJson(draft)}>
              {t('cards.designer.exportJson')}
            </button>
            <button type="button" className="btn" onClick={() => openPrintDialog([draft])}>
              {t('cards.designer.printPdf')}
            </button>
          </div>
          <div className="card-footer-right">
            <button type="button" className="btn" onClick={handleSave}>
              {savedOnce && !isDirty ? t('cards.designer.saved') : t('cards.designer.save')}
            </button>
            <button type="button" className="btn" onClick={handleDone}>
              {t('common.done')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

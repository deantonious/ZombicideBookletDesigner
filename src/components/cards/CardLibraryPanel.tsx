import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { rasterizeCardFaceOffscreen } from '../../cards/render/rasterize';
import { collectCardImageIds } from '../../data/cards/imageRefs';
import { CardImportError, downloadCardLibraryJson, readCardJsonFile } from '../../data/cards/importExport';
import { CARD_DIMENSIONS, createCardByType, type CardType, type StudioCard } from '../../data/cards/types';
import { cleanupUnusedCardImages } from '../../store/cardImageStore';
import { useCardLibraryStore } from '../../store/cardLibraryStore';
import { useCardModalStore } from '../../store/cardModalStore';
import { useDialogStore } from '../../store/dialogStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { PanelSection } from '../layout/PanelSection';

const CARD_TYPES: CardType[] = ['character', 'item', 'spawn', 'objective', 'note'];

// Module-level thumbnail cache keyed by card.id so old object URLs are revoked on update/delete
const thumbCache = new Map<string, { updatedAt: number; url: string }>();

function revokeCardThumb(id: string): void {
  const prev = thumbCache.get(id);
  if (prev) {
    URL.revokeObjectURL(prev.url);
    thumbCache.delete(id);
  }
}

// Simple concurrency limiter (max 2 offscreen rasterizations at a time)
const MAX_THUMB_CONCURRENCY = 2;
let activeThumbs = 0;
const thumbQueue: Array<() => void> = [];

function runThrottled<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeThumbs += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeThumbs -= 1;
          const next = thumbQueue.shift();
          if (next) next();
        });
    };
    if (activeThumbs < MAX_THUMB_CONCURRENCY) start();
    else thumbQueue.push(start);
  });
}

const CardThumb = memo(function CardThumb({ card, active }: { card: StudioCard; active: boolean }) {
  const [url, setUrl] = useState<string | null>(() => {
    const entry = thumbCache.get(card.id);
    return entry && entry.updatedAt === card.updatedAt ? entry.url : null;
  });

  useEffect(() => {
    const existing = thumbCache.get(card.id);
    if (existing && existing.updatedAt === card.updatedAt) {
      setUrl(existing.url);
      return;
    }
    if (!active) return;
    let cancelled = false;
    runThrottled(() => {
      if (cancelled) return Promise.resolve<Blob | null>(null);
      return rasterizeCardFaceOffscreen(card, 'front', 96, 0);
    })
      .then((blob) => {
        if (cancelled || !blob) return;
        const objUrl = URL.createObjectURL(blob);
        const prev = thumbCache.get(card.id);
        if (prev && prev.url !== objUrl) {
          URL.revokeObjectURL(prev.url);
        }
        thumbCache.set(card.id, { updatedAt: card.updatedAt, url: objUrl });
        setUrl(objUrl);
      })
      .catch((err) => {
        console.error('Failed to rasterize card thumbnail:', card.id, err);
      });
    return () => {
      cancelled = true;
    };
  }, [card, active]);

  const dim = CARD_DIMENSIONS[card.type];
  return (
    <div
      className="card-lib-thumb-wrap"
      style={{ aspectRatio: `${dim.trimWidthMm} / ${dim.trimHeightMm}` }}
    >
      {url ? (
        <img src={url} alt={card.name} className="card-lib-thumb-img" />
      ) : (
        <span className="card-lib-thumb-loading">…</span>
      )}
    </div>
  );
});

export function CardLibraryPanel({
  visible,
  onOpenModal,
}: {
  visible: boolean;
  onOpenModal?: () => void;
}) {
  const { t } = useTranslation();
  const cards = useCardLibraryStore((s) => s.cards);
  const duplicateCard = useCardLibraryStore((s) => s.duplicateCard);
  const deleteCard = useCardLibraryStore((s) => s.deleteCard);
  const deleteCards = useCardLibraryStore((s) => s.deleteCards);
  const setCardPrintQty = useCardLibraryStore((s) => s.setCardPrintQty);
  const importCards = useCardLibraryStore((s) => s.importCards);
  const openDesigner = useCardModalStore((s) => s.openDesigner);
  const openPrintDialog = useCardModalStore((s) => s.openPrintDialog);

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | CardType>('all');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!newMenuOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (useDialogStore.getState().pending) return;
      if (useCardModalStore.getState().designer) return;
      if (useCardModalStore.getState().printCards) return;
      setNewMenuOpen(false);
    }
    function onPointerDown(e: PointerEvent) {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [newMenuOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards.filter(
      (c) =>
        (typeFilter === 'all' || c.type === typeFilter) &&
        (!q ||
          c.name.toLowerCase().includes(q) ||
          (c.tags ?? []).some((tag) => tag.toLowerCase().includes(q))),
    );
  }, [cards, query, typeFilter]);

  const selectedCards = useMemo(
    () => cards.filter((c) => selected.has(c.id)),
    [cards, selected],
  );

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function launchDesigner(card: StudioCard, mode: 'create' | 'edit') {
    onOpenModal?.();
    openDesigner(card, mode);
  }

  function launchPrint(targets: StudioCard[]) {
    onOpenModal?.();
    openPrintDialog(targets);
  }

  async function handleDelete(card: StudioCard) {
    const ok = await useDialogStore.getState().confirm({
      title: t('cards.library.confirmDeleteTitle'),
      message: t('cards.library.confirmDelete', { name: card.name }),
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (!ok) return;
    revokeCardThumb(card.id);
    deleteCard(card.id);
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(card.id);
      return next;
    });
  }

  async function handleDeleteSelected() {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    const ok = await useDialogStore.getState().confirm({
      title: t('cards.library.confirmDeleteSelectedTitle'),
      message: t('cards.library.confirmDeleteSelected', { count: ids.length }),
      confirmLabel: t('common.delete'),
      danger: true,
    });
    if (!ok) return;
    ids.forEach(revokeCardThumb);
    deleteCards(ids);
    setSelected(new Set());
  }

  async function handleCleanupImages() {
    const referenced = new Set(collectCardImageIds(cards));
    const removed = await cleanupUnusedCardImages(referenced);
    await useDialogStore.getState().alert({
      title: t('cards.library.cleanupImagesTitle'),
      message:
        removed > 0
          ? t('cards.library.cleanupImagesDone', { count: removed })
          : t('cards.library.cleanupImagesNone'),
    });
  }

  async function handleImport(file: File) {
    try {
      const existing = new Set(cards.map((c) => c.id));
      const imported = await readCardJsonFile(file, existing);
      importCards(imported);
      await useDialogStore.getState().alert({
        title: t('cards.library.importSuccessTitle'),
        message: t('cards.library.importSuccess', { count: imported.length }),
      });
    } catch (err) {
      const message = err instanceof CardImportError ? err.message : t('cards.library.importFailed');
      await useDialogStore.getState().alert({ title: t('cards.library.importFailedTitle'), message });
    }
  }

  const targetCards = selectedCards.length > 0 ? selectedCards : filtered;

  return (
    <PanelSection
      id="card-studio"
      title={t('cards.library.title')}
      actions={
        <div className="card-new-wrap" ref={newMenuRef}>
          <button
            type="button"
            className="btn btn-compact"
            onClick={() => setNewMenuOpen((v) => !v)}
          >
            + {t('cards.library.new')} ▾
          </button>
          {newMenuOpen && (
            <div className="card-new-menu card-new-menu-right">
              {CARD_TYPES.map((ct) => (
                <button
                  key={ct}
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    launchDesigner(createCardByType(ct), 'create');
                  }}
                >
                  {t(`cards.types.${ct}`)}
                </button>
              ))}
            </div>
          )}
        </div>
      }
    >
      <div className="card-library-panel-view">
        <div className="card-library-controls">
          <input
            type="search"
            className="card-library-search"
            value={query}
            placeholder={t('cards.library.search')}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            value={typeFilter}
            aria-label={t('cards.library.allTypes')}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | CardType)}
          >
            <option value="all">
              {t('cards.library.allTypes')} ({cards.length})
            </option>
            {CARD_TYPES.map((ct) => (
              <option key={ct} value={ct}>
                {t(`cards.types.${ct}`)} ({cards.filter((c) => c.type === ct).length})
              </option>
            ))}
          </select>

          <div className="card-library-action-row">
            <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
              {t('cards.library.importJson')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={targetCards.length === 0}
              onClick={() => downloadCardLibraryJson(targetCards)}
            >
              {selectedCards.length > 0
                ? t('cards.library.exportSelected', { count: selectedCards.length })
                : t('cards.library.exportAll')}
            </button>
          </div>
          <button
            type="button"
            className="btn card-print-cta card-print-full"
            disabled={targetCards.length === 0}
            onClick={() => launchPrint(targetCards)}
          >
            {selectedCards.length > 0
              ? t('cards.library.printSelected', { count: selectedCards.length })
              : t('cards.library.printAll')}
          </button>

          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImport(f);
              e.target.value = '';
            }}
          />
        </div>

        {filtered.length === 0 ? (
          <div className="card-library-empty">
            <p>{t('cards.library.empty')}</p>
            <div className="card-empty-actions">
              {CARD_TYPES.map((ct) => (
                <button
                  key={ct}
                  type="button"
                  className="btn"
                  onClick={() => launchDesigner(createCardByType(ct), 'create')}
                >
                  + {t(`cards.types.${ct}`)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="card-select-bar">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSelected(new Set(filtered.map((c) => c.id)))}
              >
                {t('cards.library.selectAll')}
              </button>
              {selected.size > 0 && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setSelected(new Set())}
                  >
                    {t('cards.library.clearSelection')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={handleDeleteSelected}
                  >
                    {t('cards.library.deleteSelected', { count: selected.size })}
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleCleanupImages}
              >
                {t('cards.library.cleanupImages')}
              </button>
              <span className="card-count-label">
                {t('cards.library.count', { count: filtered.length })}
              </span>
            </div>
            <ul className="card-library-grid">
              {filtered.map((card) => (
                <li
                  key={card.id}
                  className={`card-lib-item${selected.has(card.id) ? ' is-selected' : ''}`}
                >
                  <label className="card-lib-check">
                    <input
                      type="checkbox"
                      checked={selected.has(card.id)}
                      onChange={() => toggleSelect(card.id)}
                    />
                    <span className="gen-badge">{t(`cards.types.${card.type}`)}</span>
                  </label>
                  <button
                    type="button"
                    className="card-lib-thumb-btn"
                    onClick={() => launchDesigner(card, 'edit')}
                  >
                    <CardThumb card={card} active={visible} />
                  </button>
                  <div className="card-lib-name" title={card.name}>
                    {card.name}
                  </div>
                  <div className="card-lib-qty">
                    <span>{t('cards.library.qty')}</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={card.printQty}
                      onChange={(e) => setCardPrintQty(card.id, Number(e.target.value) || 1)}
                    />
                  </div>
                  <div className="card-lib-actions">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => launchDesigner(card, 'edit')}
                    >
                      {t('cards.library.edit')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => duplicateCard(card.id, t('cards.library.copySuffix'))}
                    >
                      {t('cards.library.duplicate')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      aria-label={t('common.delete')}
                      onClick={() => handleDelete(card)}
                    >
                      ✕
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </PanelSection>
  );
}

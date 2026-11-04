import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { useDialogStore } from '../../store/dialogStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { mapCaptionVisible, missionExtraMaps } from '../../data/extraMaps';

/**
 * Tab strip above the map editor canvas (MapEditModal): the main map ("Map 1"
 * unless renamed), one tab per Mission.extraMaps entry and a trailing "+" tab
 * that adds a map. The active tab merges with the panel below it. Rename in
 * place (double-click the label or the pencil on the active tab; Enter/blur
 * saves, Esc cancels), delete with the x on an extra map's tab, reorder the
 * extra maps by dragging their tabs (or Alt+Left/Right on the focused tab).
 * See docs/architecture/extra-maps.md.
 */

/** Key used for the main map in the editing / drag state (extra maps use their id). */
const MAIN_KEY = '__main__';

export function MapTabs({
  missionId,
  activeMapId,
  onSelect,
}: {
  missionId: string;
  activeMapId: string | null;
  onSelect: (mapId: string | null) => void;
}) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const addMap = useCampaignStore((s) => s.addMap);
  const removeMap = useCampaignStore((s) => s.removeMap);
  const renameMap = useCampaignStore((s) => s.renameMap);
  const setMapLabelVisible = useCampaignStore((s) => s.setMapLabelVisible);
  const moveMap = useCampaignStore((s) => s.moveMap);
  const reorderMap = useCampaignStore((s) => s.reorderMap);

  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);
  const tabRefs = useRef(new Map<string, HTMLElement>());
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Esc cancels: the blur that follows the unmount-less state change must not save.
  const cancelledRef = useRef(false);

  const extras = mission ? missionExtraMaps(mission) : [];
  const activeKey = activeMapId ?? MAIN_KEY;

  useEffect(() => {
    tabRefs.current.get(activeKey)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeKey, extras.length]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  if (!mission) return null;

  const labelFor = (key: string): string => {
    if (key === MAIN_KEY) return mission.mapLabel?.trim() || t('maps.mapN', { n: 1 });
    const idx = extras.findIndex((f) => f.id === key);
    return extras[idx]?.label.trim() || t('maps.mapN', { n: idx + 2 });
  };

  function startEdit(key: string) {
    cancelledRef.current = false;
    setDraft(labelFor(key));
    setEditing(key);
    onSelect(key === MAIN_KEY ? null : key);
  }

  function commitEdit() {
    if (editing === null) return;
    const key = editing;
    setEditing(null);
    if (cancelledRef.current) return;
    const typed = draft.trim();
    const mapId = key === MAIN_KEY ? null : key;
    const index = key === MAIN_KEY ? 0 : extras.findIndex((f) => f.id === key) + 1;
    // Typing the default name (or nothing) keeps the label blank, so the default follows the tab's position and language.
    renameMap(missionId, mapId, typed === t('maps.mapN', { n: index + 1 }) ? '' : typed);
  }

  function cancelEdit() {
    cancelledRef.current = true;
    setEditing(null);
  }

  function handleAdd() {
    const id = addMap(missionId);
    if (id) onSelect(id);
  }

  async function handleDelete(id: string) {
    const confirmed = await useDialogStore.getState().confirm({
      title: t('maps.confirmDeleteTitle'),
      message: t('maps.confirmDelete', { name: labelFor(id) }),
      confirmLabel: t('maps.delete'),
      danger: true,
    });
    if (!confirmed) return;
    removeMap(missionId, id);
    if (activeMapId === id) onSelect(null);
  }

  const order: (string | null)[] = [null, ...extras.map((f) => f.id)];

  function focusTab(key: string) {
    tabRefs.current.get(key)?.focus();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLElement>, mapId: string | null) {
    if (e.key === 'Delete' || e.key === 'Backspace') {
      // Not the editor's "delete selected tile" shortcut (it listens on window).
      e.stopPropagation();
      return;
    }
    const at = order.indexOf(mapId);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const dir = e.key === 'ArrowLeft' ? -1 : 1;
      if (e.altKey) {
        if (mapId !== null) reorderMap(missionId, mapId, dir);
        return;
      }
      const next = order[(at + dir + order.length) % order.length];
      onSelect(next);
      focusTab(next ?? MAIN_KEY);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const next = order[e.key === 'Home' ? 0 : order.length - 1];
      onSelect(next);
      focusTab(next ?? MAIN_KEY);
    } else if (e.key === 'F2') {
      e.preventDefault();
      startEdit(mapId ?? MAIN_KEY);
    }
  }

  function handleDragStart(e: DragEvent<HTMLElement>, id: string) {
    setDragId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  }

  function handleDragOver(e: DragEvent<HTMLElement>, idx: number) {
    if (dragId === null || idx < 0) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dropIdx !== idx) setDropIdx(idx);
  }

  function endDrag() {
    setDragId(null);
    setDropIdx(null);
  }

  function handleDrop(e: DragEvent<HTMLElement>, idx: number) {
    e.preventDefault();
    if (dragId !== null && idx >= 0) moveMap(missionId, dragId, idx);
    endDrag();
  }

  function renderTab(mapId: string | null) {
    const key = mapId ?? MAIN_KEY;
    const active = key === activeKey;
    const extraIdx = mapId === null ? -1 : extras.findIndex((f) => f.id === mapId);
    const isEditing = editing === key;
    const label = labelFor(key);
    const cls = ['map-tab', active ? 'active' : '', dragId === key ? 'dragging' : '', dropIdx === extraIdx && dragId !== null && dragId !== key && mapId !== null ? 'drop-target' : '']
      .filter(Boolean)
      .join(' ');
    return (
      <div
        key={key}
        className={cls}
        draggable={mapId !== null && !isEditing}
        onDragStart={mapId !== null ? (e) => handleDragStart(e, mapId) : undefined}
        onDragOver={mapId !== null ? (e) => handleDragOver(e, extraIdx) : undefined}
        onDrop={mapId !== null ? (e) => handleDrop(e, extraIdx) : undefined}
        onDragEnd={endDrag}
        title={mapId !== null ? t('maps.reorderHint') : undefined}
      >
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            className="map-tab-input"
            aria-label={t('maps.renameInput')}
            value={draft}
            maxLength={40}
            size={Math.max(6, Math.min(24, draft.length + 1))}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commitEdit();
              else if (e.key === 'Escape') cancelEdit();
            }}
          />
        ) : (
          <button
            type="button"
            role="tab"
            id={`map-tab-${key}`}
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className="map-tab-label"
            ref={(el) => {
              if (el) tabRefs.current.set(key, el);
              else tabRefs.current.delete(key);
            }}
            onClick={() => onSelect(mapId)}
            onDoubleClick={() => startEdit(key)}
            onKeyDown={(e) => handleKeyDown(e, mapId)}
          >
            {label}
          </button>
        )}
        {active && !isEditing && (
          <button type="button" className="map-tab-icon" title={t('maps.rename')} aria-label={t('maps.rename')} onClick={() => startEdit(key)}>
            {'✎'}
          </button>
        )}
        {active && !isEditing && mission && (
          <button
            type="button"
            className="map-tab-icon map-tab-eye"
            title={t('maps.showName')}
            aria-label={t('maps.showName')}
            aria-pressed={mapCaptionVisible(mission, mapId)}
            data-testid="map-name-toggle"
            onClick={() => setMapLabelVisible(missionId, mapId, !mapCaptionVisible(mission, mapId))}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
              <circle cx="12" cy="12" r="3" />
              {!mapCaptionVisible(mission, mapId) && <path d="M3 21L21 3" />}
            </svg>
          </button>
        )}
        {mapId !== null && !isEditing && (
          <button
            type="button"
            className="map-tab-icon map-tab-close"
            title={t('maps.delete')}
            aria-label={`${t('maps.delete')}: ${label}`}
            onClick={() => void handleDelete(mapId)}
          >
            {'×'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="map-tabs no-print">
      <div className="map-tabs-scroll" ref={scrollRef} role="tablist" aria-label={t('maps.tabsLabel')}>
        {order.map((id) => renderTab(id))}
      </div>
      <button type="button" className="map-tab-add" title={t('maps.add')} aria-label={t('maps.add')} onClick={handleAdd}>
        +
      </button>
    </div>
  );
}

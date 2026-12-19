import { useId, useState, type ReactNode } from 'react';
import { MODAL_STORAGE_KEY, usePersistedCollapse } from '../layout/usePersistedCollapse';
import { useTranslation } from '../../i18n/LocaleContext';

interface RepeatableListEditorProps<T> {
  title: string;
  addLabel: string;
  items: T[];
  getId: (item: T) => string;
  onAdd: () => void;
  onRemove: (id: string) => void;
  renderItem: (item: T, index: number) => ReactNode;
  extraControls?: ReactNode;
  emptyHint?: string;
  // Rendered on the same line as the title, right-aligned by
  // .section-title-row's own flex layout - e.g. ObjectivesOrderToggle.
  // Optional so SpecialRulesEditor (which passes neither this nor
  // onReorder) needs no change.
  titleControls?: ReactNode;
  // Enables the drag handle in front of each item's content. Optional so
  // this stays a no-op for any caller that hasn't opted in - only
  // ObjectivesEditor does today (see docs/architecture/objectives-and-rules.md
  // for why SpecialRulesEditor doesn't).
  onReorder?: (fromIndex: number, toIndex: number) => void;
  // Edit Mission window: the section is a hide/show row whose open state
  // persists in localStorage under this id (default open unless
  // defaultCollapsed). The header shows the item count.
  collapseId?: string;
  defaultCollapsed?: boolean;
}

export function RepeatableListEditor<T>({
  title,
  addLabel,
  items,
  getId,
  onAdd,
  onRemove,
  renderItem,
  extraControls,
  emptyHint,
  titleControls,
  onReorder,
  collapseId,
  defaultCollapsed = false,
}: RepeatableListEditorProps<T>) {
  const { t } = useTranslation();
  // Which row is being dragged / currently hovered as a drop target - local
  // view state only, never persisted (mirrors the ephemeral selection state
  // pattern used elsewhere in this app, e.g. campaignStore's selectedStain).
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  const [collapsed, toggle] = usePersistedCollapse(collapseId ?? title, defaultCollapsed, MODAL_STORAGE_KEY);
  const bodyId = useId();

  return (
    <div className={collapsed ? 'mission-section is-collapsed' : 'mission-section'}>
      <div className="section-title-row">
        <button
          type="button"
          className="collapsible-toggle"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          onClick={toggle}
        >
          <span className="collapsible-chevron" aria-hidden="true">
            ▾
          </span>
          <span className="section-title">{`${title} (${items.length})`}</span>
        </button>
        {titleControls}
      </div>
      <div id={bodyId} hidden={collapsed}>

      {items.length === 0 && emptyHint && <p className="empty-hint">{emptyHint}</p>}

      <div className="repeatable-list">
        {items.map((item, index) => (
          <div
            className={`repeatable-list-item${dragIndex === index ? ' dragging' : ''}${overIndex === index ? ' drag-over' : ''}`}
            key={getId(item)}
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
              if (dragIndex !== null) onReorder?.(dragIndex, index);
              setDragIndex(null);
              setOverIndex(null);
            }}
          >
            {onReorder && (
              <button
                type="button"
                className="drag-handle"
                title={t('common.reorder')}
                draggable
                onDragStart={(e) => {
                  setDragIndex(index);
                  e.dataTransfer.effectAllowed = 'move';
                  // Firefox refuses to start a drag with no payload.
                  e.dataTransfer.setData('text/plain', String(index));
                  // Drag the whole row's ghost, not the bare grip glyph.
                  const row = e.currentTarget.closest('.repeatable-list-item');
                  if (row) e.dataTransfer.setDragImage(row, 0, 0);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setOverIndex(null);
                }}
                onKeyDown={(e) => {
                  // Keyboard parity with the mouse: the handle is a real button.
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    onReorder(index, index - 1);
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    onReorder(index, index + 1);
                  }
                }}
              >
                ⠿
              </button>
            )}
            <div className="repeatable-list-item-content">{renderItem(item, index)}</div>
            <button
              type="button"
              className="icon-btn"
              title={t('common.remove')}
              onClick={() => onRemove(getId(item))}
            >
              ✕
            </button>
          </div>
        ))}
      </div>

      <div className="control-buttons">
        {extraControls}
        <button type="button" className="btn" onClick={onAdd}>
          {addLabel}
        </button>
      </div>
      </div>
    </div>
  );
}

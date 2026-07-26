import type { ReactNode } from 'react';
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
}: RepeatableListEditorProps<T>) {
  const { t } = useTranslation();
  return (
    <div>
      <span className="section-title">{title}</span>

      {items.length === 0 && emptyHint && <p className="empty-hint">{emptyHint}</p>}

      <div className="repeatable-list">
        {items.map((item, index) => (
          <div className="repeatable-list-item" key={getId(item)}>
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
  );
}

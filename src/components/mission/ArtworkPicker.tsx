import { ITEM_NAMES, itemImageUrl } from '../../data/assetManifest';
import { useTranslation } from '../../i18n/LocaleContext';
import type { CustomArtwork } from '../../data/types';

export function ArtworkPicker({
  value,
  onChange,
  customArtworks,
  onRemoveCustom,
}: {
  value: string;
  onChange: (source: string) => void;
  customArtworks: CustomArtwork[];
  onRemoveCustom: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="artwork-picker">
      <div className="artwork-picker-grid">
        {customArtworks.map((custom) => (
          <div key={custom.id} className="artwork-picker-item">
            <button
              type="button"
              className={`artwork-picker-option${custom.source === value ? ' active' : ''}`}
              title={t('artwork.customTitle')}
              onClick={() => onChange(custom.source)}
            >
              <img src={custom.source} alt={t('artwork.customTitle')} />
            </button>
            <button
              type="button"
              className="artwork-picker-remove"
              title={t('artwork.removeFromLibrary')}
              onClick={() => onRemoveCustom(custom.id)}
            >
              &times;
            </button>
          </div>
        ))}
        {ITEM_NAMES.map((name) => {
          const src = itemImageUrl(name);
          return (
            <button
              key={name}
              type="button"
              className={`artwork-picker-option${src === value ? ' active' : ''}`}
              title={name}
              onClick={() => onChange(src)}
            >
              <img src={src} alt={name} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

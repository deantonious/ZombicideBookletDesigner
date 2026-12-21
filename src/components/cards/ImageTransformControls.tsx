import type { ImageRef } from '../../data/cards/types';
import { useTranslation } from '../../i18n/LocaleContext';

/** Reusable compact X/Y/rotate + scale/flipX/reset transform controls for card image slots. */
export function ImageTransformControls({
  value,
  onChange,
  previewSrc,
  extraActions,
}: {
  value: ImageRef;
  onChange: (next: ImageRef) => void;
  previewSrc?: string | null;
  extraActions?: React.ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <div className="card-image-transform">
      {previewSrc && <img className="card-image-thumb" src={previewSrc} alt="" />}
      <div className="card-transform-controls">
        <div className="card-transform-row-nums">
          <label>
            <span>{t('cards.image.posX')}</span>
            <input
              type="number"
              step={0.5}
              value={Number(value.x.toFixed(1))}
              onChange={(e) => onChange({ ...value, x: Number(e.target.value) || 0 })}
            />
          </label>
          <label>
            <span>{t('cards.image.posY')}</span>
            <input
              type="number"
              step={0.5}
              value={Number(value.y.toFixed(1))}
              onChange={(e) => onChange({ ...value, y: Number(e.target.value) || 0 })}
            />
          </label>
          <label>
            <span>{t('cards.image.rotate')}</span>
            <input
              type="number"
              step={5}
              value={value.rotate}
              onChange={(e) => onChange({ ...value, rotate: Number(e.target.value) || 0 })}
            />
          </label>
        </div>

        <div className="card-transform-row-scale">
          <label className="card-scale-inline">
            <span>{t('cards.image.scale')}</span>
            <input
              type="range"
              min={0.2}
              max={5}
              step={0.05}
              value={value.scale}
              onChange={(e) => onChange({ ...value, scale: Number(e.target.value) })}
            />
            <input
              type="number"
              className="card-scale-num"
              min={0.2}
              max={5}
              step={0.05}
              value={Number(value.scale.toFixed(2))}
              onChange={(e) => {
                const num = Number(e.target.value);
                if (Number.isFinite(num)) {
                  onChange({ ...value, scale: Math.max(0.2, Math.min(5, num)) });
                }
              }}
            />
          </label>
          <div className="card-transform-actions">
            <button
              type="button"
              className={`btn btn-sm${value.flipX ? ' is-active' : ''}`}
              onClick={() => onChange({ ...value, flipX: !value.flipX })}
            >
              {t('cards.image.flipX')}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onChange({ ...value, x: 0, y: 0, scale: 1, rotate: 0, flipX: false })}
            >
              {t('common.reset')}
            </button>
            {extraActions}
          </div>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import {
  contrastRatio,
  DEFAULT_RIBBON_SWATCH_HEX,
  normalizeHex,
  RIBBON_PALETTE,
  resolveRibbonColor,
} from '../../data/ribbonColor';

export function RibbonColorField() {
  const { t } = useTranslation();
  const ribbonColor = useCampaignStore((s) => s.campaign.ribbonColor);
  const updateCampaignMeta = useCampaignStore((s) => s.updateCampaignMeta);
  const [draft, setDraft] = useState<string | null>(null);

  const resolved = resolveRibbonColor({ ribbonColor });
  const isCustom = resolved !== undefined && !RIBBON_PALETTE.some((e) => e.hex === resolved);
  const displayValue = draft ?? resolved ?? DEFAULT_RIBBON_SWATCH_HEX;
  const isInvalid = draft !== null && normalizeHex(draft) === null;

  function handleSwatchClick(hex: string | undefined) {
    setDraft(null);
    updateCampaignMeta({ ribbonColor: hex });
  }

  function handlePickerChange(value: string) {
    setDraft(null);
    const normalized = normalizeHex(value);
    if (normalized) updateCampaignMeta({ ribbonColor: normalized });
  }

  function handleHexChange(value: string) {
    setDraft(value);
    const normalized = normalizeHex(value);
    if (normalized) updateCampaignMeta({ ribbonColor: normalized });
  }

  function handleHexBlur() {
    setDraft(null);
  }

  return (
    <div className="input-group ribbon-color-field">
      <label htmlFor="campaign-ribbon-color-hex">{t('campaign.ribbonColor')}</label>
      <div className="ribbon-color-row">
        <div className="ribbon-color-swatches" role="radiogroup" aria-label={t('campaign.ribbonColor')}>
          {RIBBON_PALETTE.map((entry) => {
            const label = entry.labelKey ? t(entry.labelKey) : (entry.label ?? '');
            const selected = entry.hex === undefined ? resolved === undefined : resolved === entry.hex;
            const checkColor = contrastRatio('#000000', entry.swatchHex) >= 4.5 ? '#000000' : '#FFFFFF';
            return (
              <button
                key={entry.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className="ribbon-color-swatch"
                style={{ backgroundColor: entry.swatchHex, color: checkColor }}
                title={`${label} · ${entry.swatchHex}`}
                aria-label={`${label} · ${entry.swatchHex}`}
                onClick={() => handleSwatchClick(entry.hex)}
              >
                {selected ? '✓' : null}
              </button>
            );
          })}
        </div>
        <label
          className={isCustom ? 'ribbon-color-picker is-selected' : 'ribbon-color-picker'}
          style={
            isCustom
              ? {
                  backgroundColor: resolved,
                  color: contrastRatio('#000000', resolved) >= 4.5 ? '#000000' : '#FFFFFF',
                }
              : undefined
          }
          title={t('campaign.ribbonColorPicker')}
        >
          <input
            type="color"
            aria-label={t('campaign.ribbonColorPicker')}
            value={resolved ?? DEFAULT_RIBBON_SWATCH_HEX}
            onChange={(e) => handlePickerChange(e.target.value)}
          />
          <svg className="ribbon-color-picker-icon" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M14.3 1.7a2.1 2.1 0 0 0-3 0L9.1 3.9 8 2.8 6.9 3.9l1 1L2.7 10.1a1 1 0 0 0-.26.46l-.9 3.6a.5.5 0 0 0 .6.6l3.6-.9a1 1 0 0 0 .46-.26l5.2-5.2 1 1 1.1-1.1-1.1-1.1 2.2-2.2a2.1 2.1 0 0 0 0-3ZM5.4 12.6l-2.1.53.53-2.1 4.9-4.9 1.57 1.57-4.9 4.9Z"
              fill="currentColor"
            />
          </svg>
        </label>
        <input
          id="campaign-ribbon-color-hex"
          type="text"
          className="ribbon-color-hex"
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          aria-label={t('campaign.ribbonColorHex')}
          aria-invalid={isInvalid || undefined}
          value={displayValue}
          onChange={(e) => handleHexChange(e.target.value)}
          onBlur={handleHexBlur}
        />
        {ribbonColor !== undefined && (
          <button
            type="button"
            className="icon-btn ribbon-color-reset"
            title={t('campaign.ribbonColorReset')}
            aria-label={t('campaign.ribbonColorReset')}
            onClick={() => handleSwatchClick(undefined)}
          >
            ↺
          </button>
        )}
      </div>
      {isInvalid && (
        <span className="ribbon-color-error" role="alert">
          {t('campaign.ribbonColorInvalid')}
        </span>
      )}
    </div>
  );
}

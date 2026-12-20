import { useState } from 'react';
import { contrastRatio, normalizeHex, RIBBON_PALETTE } from '../../data/ribbonColor';
import { useTranslation } from '../../i18n/LocaleContext';

const AOTD_TINTS = [
  { id: 'cyan', label: 'Cyan', hex: '#3AA6C9' },
  { id: 'orange', label: 'Orange', hex: '#D97C2A' },
  { id: 'lilac', label: 'Lilac', hex: '#8A76C2' },
];

const SWATCHES = [
  ...AOTD_TINTS,
  ...RIBBON_PALETTE.filter((e) => e.hex !== undefined).map((e) => ({
    id: e.id,
    label: e.label ?? e.id,
    hex: e.hex as string,
  })),
];

export function TintColorField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (hex: string) => void;
  label?: string;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const resolved = normalizeHex(value) ?? '#3AA6C9';
  const display = draft ?? resolved;
  const isInvalid = draft !== null && normalizeHex(draft) === null;

  return (
    <div className="input-group card-field">
      <label>{label ?? t('cards.character.tint')}</label>
      <div className="ribbon-color-row">
        <div className="ribbon-color-swatches" role="radiogroup" aria-label={label ?? t('cards.character.tint')}>
          {SWATCHES.map((s) => {
            const selected = resolved === normalizeHex(s.hex);
            const checkColor = contrastRatio('#000000', s.hex) >= 4.5 ? '#000000' : '#FFFFFF';
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className="ribbon-color-swatch"
                style={{ backgroundColor: s.hex, color: checkColor }}
                title={`${s.label} · ${s.hex}`}
                aria-label={`${s.label} · ${s.hex}`}
                onClick={() => {
                  setDraft(null);
                  onChange(s.hex);
                }}
              >
                {selected ? '✓' : null}
              </button>
            );
          })}
        </div>
        <label className="ribbon-color-picker" title={t('campaign.ribbonColorPicker')}>
          <input
            type="color"
            value={resolved}
            onChange={(e) => {
              setDraft(null);
              const n = normalizeHex(e.target.value);
              if (n) onChange(n);
            }}
          />
          <svg className="ribbon-color-picker-icon" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M14.3 1.7a2.1 2.1 0 0 0-3 0L9.1 3.9 8 2.8 6.9 3.9l1 1L2.7 10.1a1 1 0 0 0-.26.46l-.9 3.6a.5.5 0 0 0 .6.6l3.6-.9a1 1 0 0 0 .46-.26l5.2-5.2 1 1 1.1-1.1-1.1-1.1 2.2-2.2a2.1 2.1 0 0 0 0-3ZM5.4 12.6l-2.1.53.53-2.1 4.9-4.9 1.57 1.57-4.9 4.9Z"
              fill="currentColor"
            />
          </svg>
        </label>
        <input
          type="text"
          className="ribbon-color-hex"
          maxLength={7}
          spellCheck={false}
          aria-invalid={isInvalid || undefined}
          value={display}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = normalizeHex(e.target.value);
            if (n) onChange(n);
          }}
          onBlur={() => setDraft(null)}
        />
      </div>
    </div>
  );
}

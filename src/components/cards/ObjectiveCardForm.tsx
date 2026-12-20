import { nanoid } from 'nanoid';
import {
  createCardBloodStain,
  emptyImageRef,
  type CardBloodStain,
  type CardLang,
  type ObjectiveCard,
} from '../../data/cards/types';
import { useTranslation } from '../../i18n/LocaleContext';
import { StainTypePicker } from '../mission/StainTypePicker';
import { CardRichTextEditor } from './CardRichTextEditor';
import { ImageField } from './ImageField';

export function ObjectiveCardForm({
  card,
  onChange,
  selectedStainId,
  onSelectStain,
}: {
  card: ObjectiveCard;
  onChange: (next: ObjectiveCard) => void;
  selectedStainId: string | null;
  onSelectStain: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  const stains = card.bloodStains ?? [];
  const activeStain = stains.find((s) => s.id === selectedStainId) ?? stains[0] ?? null;

  function setStains(next: CardBloodStain[]) {
    onChange({
      ...card,
      bloodStains: next.length > 0 ? next : undefined,
    });
  }

  function addStain() {
    const created = createCardBloodStain(stains.length);
    setStains([...stains, created]);
    onSelectStain(created.id);
  }

  function updateStain(id: string, patch: Partial<CardBloodStain>) {
    setStains(stains.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  function duplicateStain(stain: CardBloodStain) {
    const copy: CardBloodStain = {
      ...stain,
      id: nanoid(),
      x: Math.min(68, Math.round((stain.x + 6) * 10) / 10),
      y: Math.min(92, Math.round((stain.y + 6) * 10) / 10),
    };
    setStains([...stains, copy]);
    onSelectStain(copy.id);
  }

  function removeStain(id: string) {
    const idx = stains.findIndex((s) => s.id === id);
    const next = stains.filter((s) => s.id !== id);
    setStains(next);
    if (selectedStainId === id) {
      const fallback = next[Math.min(idx, next.length - 1)] ?? null;
      onSelectStain(fallback ? fallback.id : null);
    }
  }

  return (
    <div className="card-form">
      <div className="card-form-row">
        <div className="input-group card-field">
          <label>{t('cards.objective.number')}</label>
          <input
            type="number"
            min={1}
            max={999}
            value={card.number}
            onChange={(e) => {
              const number = Math.max(1, Number(e.target.value) || 1);
              const isAutoName = !card.name.trim() || /^Objective #\d+$/.test(card.name);
              onChange({
                ...card,
                number,
                name: isAutoName ? `Objective #${number}` : card.name,
              });
            }}
          />
        </div>
        <div className="input-group card-field card-field-grow">
          <label>{t('cards.common.name')}</label>
          <input
            type="text"
            value={card.name}
            onChange={(e) => onChange({ ...card, name: e.target.value })}
          />
        </div>
      </div>

      <div className="card-form-row">
        <div className="input-group card-field card-field-grow">
          <label>{t('cards.objective.tag')}</label>
          <input
            type="text"
            value={card.tag ?? ''}
            placeholder="M01"
            onChange={(e) => onChange({ ...card, tag: e.target.value })}
          />
        </div>
        <div className="input-group card-field">
          <label>{t('cards.common.lang')}</label>
          <select
            value={card.lang}
            onChange={(e) => onChange({ ...card, lang: e.target.value as CardLang })}
          >
            <option value="en">EN</option>
            <option value="es">ES</option>
            <option value="fr">FR</option>
          </select>
        </div>
      </div>

      <div className="input-group card-field">
        <label>{t('cards.objective.story')}</label>
        <CardRichTextEditor
          rows={4}
          value={card.story}
          placeholder={t('cards.objective.storyPlaceholder')}
          onChange={(story) => onChange({ ...card, story })}
        />
      </div>

      <div className="input-group card-field">
        <label>{t('cards.objective.effect')}</label>
        <CardRichTextEditor
          rows={4}
          value={card.effect}
          placeholder={t('cards.objective.effectPlaceholder')}
          onChange={(effect) => onChange({ ...card, effect })}
        />
      </div>

      <ImageField
        label={t('cards.objective.frontBg')}
        value={card.frontBg ?? emptyImageRef('')}
        onChange={(next) =>
          onChange({
            ...card,
            frontBg: next.imageId ? next : undefined,
          })
        }
      />
      <p className="card-hint">{t('cards.objective.frontBgHint')}</p>

      <fieldset className="card-fieldset">
        <legend>{t('cards.objective.bloodStains')}</legend>
        <div className="card-stain-actions">
          <button type="button" className="btn btn-sm" onClick={addStain}>
            + {t('cards.objective.addStain')}
          </button>
          {stains.length > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onSelectStain(null);
                setStains([]);
              }}
            >
              {t('cards.objective.clearStains')}
            </button>
          )}
        </div>

        {stains.length > 0 && (
          <>
            <div className="card-stain-chips">
              {stains.map((stain, i) => {
                const isSelected = activeStain?.id === stain.id;
                return (
                  <div
                    key={stain.id}
                    className={`card-stain-chip${isSelected ? ' is-selected' : ''}`}
                    onClick={() => onSelectStain(stain.id)}
                  >
                    <span className="card-stain-chip-num">#{i + 1}</span>
                    <span className="stain">{stain.glyph}</span>
                    <button
                      type="button"
                      className="card-stain-chip-del"
                      aria-label={t('cards.objective.removeStain')}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeStain(stain.id);
                      }}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>

            {activeStain && (
              <div className="card-stain-editor">
                <StainTypePicker
                  value={activeStain.glyph}
                  onChange={(glyph) => updateStain(activeStain.id, { glyph })}
                />

                <div className="card-stain-sliders">
                  <label className="card-stain-slider-row">
                    <span>{t('cards.objective.stainSize')}</span>
                    <input
                      type="range"
                      min={6}
                      max={90}
                      step={1}
                      value={activeStain.size}
                      onChange={(e) => updateStain(activeStain.id, { size: Number(e.target.value) })}
                    />
                    <span className="card-stain-val">{Math.round(activeStain.size)}</span>
                  </label>
                  <label className="card-stain-slider-row">
                    <span>{t('cards.objective.stainRotate')}</span>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={activeStain.rotation}
                      onChange={(e) => updateStain(activeStain.id, { rotation: Number(e.target.value) })}
                    />
                    <span className="card-stain-val">{Math.round(activeStain.rotation)}°</span>
                  </label>
                  <label className="card-stain-slider-row">
                    <span>{t('cards.objective.stainOpacity')}</span>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      step={5}
                      value={Math.round((activeStain.opacity ?? 0.85) * 100)}
                      onChange={(e) =>
                        updateStain(activeStain.id, { opacity: Number(e.target.value) / 100 })
                      }
                    />
                    <span className="card-stain-val">
                      {Math.round((activeStain.opacity ?? 0.85) * 100)}%
                    </span>
                  </label>
                </div>

                <div className="card-stain-xy-row">
                  <label>
                    <span>{t('cards.image.posX')}</span>
                    <input
                      type="number"
                      step={1}
                      value={Number(activeStain.x.toFixed(1))}
                      onChange={(e) => updateStain(activeStain.id, { x: Number(e.target.value) || 0 })}
                    />
                  </label>
                  <label>
                    <span>{t('cards.image.posY')}</span>
                    <input
                      type="number"
                      step={1}
                      value={Number(activeStain.y.toFixed(1))}
                      onChange={(e) => updateStain(activeStain.id, { y: Number(e.target.value) || 0 })}
                    />
                  </label>
                </div>

                <div className="card-stain-head">
                  <label className="card-stain-behind">
                    <input
                      type="checkbox"
                      checked={Boolean(activeStain.behindBoxes)}
                      onChange={(e) =>
                        updateStain(activeStain.id, { behindBoxes: e.target.checked })
                      }
                    />
                    <span>{t('cards.objective.stainBehind')}</span>
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => duplicateStain(activeStain)}
                  >
                    {t('cards.objective.duplicateStain')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => removeStain(activeStain.id)}
                  >
                    {t('cards.objective.removeStain')}
                  </button>
                </div>
              </div>
            )}

            <p className="card-hint">{t('cards.objective.stainDragHint')}</p>
          </>
        )}
      </fieldset>

      <fieldset className="card-fieldset">
        <legend>{t('cards.common.back')}</legend>
        <div className="input-group card-field">
          <label>{t('cards.objective.noteText')}</label>
          <textarea
            rows={3}
            value={card.back.text ?? ''}
            onChange={(e) => onChange({ ...card, back: { kind: 'note', text: e.target.value } })}
          />
        </div>
      </fieldset>
    </div>
  );
}

import { ZOMBIE_TYPES } from '../../data/cards/zombieTypes';
import { emptyImageRef, type CardLang, type SpawnCard, type SpawnLayout } from '../../data/cards/types';
import { getCardStrings } from '../../cards/render/cardStrings';
import { useTranslation } from '../../i18n/LocaleContext';
import { ImageField } from './ImageField';

export function SpawnCardForm({
  card,
  onChange,
}: {
  card: SpawnCard;
  onChange: (next: SpawnCard) => void;
}) {
  const { t } = useTranslation();
  const strings = getCardStrings(card.lang);
  const isSpecial = card.layout === 'special';

  function parseRowInput(raw: string): number | string {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) return Number(trimmed);
    return raw;
  }

  return (
    <div className="card-form">
      <div className="card-form-row">
        <div className="input-group card-field">
          <label>{t('cards.spawn.layout')}</label>
          <select
            value={card.layout}
            onChange={(e) => {
              const layout = e.target.value as SpawnLayout;
              const nextRows =
                layout === 'extra'
                  ? {
                      red: strings.allPrefix('Walkers'),
                      orange: strings.allPrefix('Walkers'),
                      yellow: strings.allPrefix('Walkers'),
                      blue: strings.noOne,
                    }
                  : card.rows;
              onChange({ ...card, layout, rows: nextRows });
            }}
          >
            <option value="standard">{t('cards.spawn.layoutStandard')}</option>
            <option value="rush">{t('cards.spawn.layoutRush')}</option>
            <option value="extra">{t('cards.spawn.layoutExtra')}</option>
            <option value="abomination">{t('cards.spawn.layoutAbomination')}</option>
            <option value="special">{t('cards.spawn.layoutSpecial')}</option>
          </select>
        </div>
        <div className="input-group card-field">
          <label>{t('cards.spawn.number')}</label>
          <input
            type="text"
            value={card.number}
            placeholder="001"
            onChange={(e) => onChange({ ...card, number: e.target.value })}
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

      <div className="card-form-row">
        <div className="input-group card-field card-field-grow">
          <label>{t('cards.spawn.zombieType')}</label>
          <input
            list="zc-zombie-types"
            type="text"
            value={card.zombieType}
            onChange={(e) => onChange({ ...card, zombieType: e.target.value, name: e.target.value })}
          />
          <datalist id="zc-zombie-types">
            {ZOMBIE_TYPES.map((z) => (
              <option key={z.id} value={z.label} />
            ))}
          </datalist>
        </div>
        <div className="input-group card-field">
          <label>{t('cards.spawn.icon')}</label>
          <select
            value={card.icon ?? 'none'}
            onChange={(e) =>
              onChange({ ...card, icon: e.target.value as 'none' | 'zombie' | 'shooter' })
            }
          >
            <option value="none">{t('cards.spawn.iconNone')}</option>
            <option value="zombie">{t('cards.spawn.iconZombie')}</option>
            <option value="shooter">{t('cards.spawn.iconShooter')}</option>
          </select>
        </div>
      </div>

      <ImageField
        label={t('cards.common.artwork')}
        value={card.art}
        onChange={(art) => onChange({ ...card, art })}
        defaultCategory="zombies"
      />

      {isSpecial ? (
        <>
          <div className="input-group card-field">
            <label>{t('cards.spawn.specialName')}</label>
            <input
              type="text"
              value={card.specialName ?? ''}
              placeholder="OLYMPIC RUNNER"
              onChange={(e) => onChange({ ...card, specialName: e.target.value })}
            />
          </div>
          <div className="input-group card-field">
            <label>{t('cards.spawn.specialRules')}</label>
            <textarea
              rows={3}
              value={card.footer ?? ''}
              placeholder="Activates right after being spawned."
              onChange={(e) => onChange({ ...card, footer: e.target.value })}
            />
          </div>
        </>
      ) : (
        <>
          <fieldset className="card-fieldset">
            <legend>{t('cards.spawn.dangerRows')}</legend>
            <div className="card-stats-grid">
              {(['red', 'orange', 'yellow', 'blue'] as const).map((lvl) => (
                <label key={lvl} className={`input-group card-field card-danger-field-${lvl}`}>
                  <span>{t(`cards.spawn.level.${lvl}`)}</span>
                  <input
                    type="text"
                    value={String(card.rows[lvl])}
                    onChange={(e) =>
                      onChange({
                        ...card,
                        rows: { ...card.rows, [lvl]: parseRowInput(e.target.value) },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </fieldset>

          <div className="input-group card-field">
            <label>{t('cards.spawn.footer')}</label>
            <input
              type="text"
              value={card.footer ?? ''}
              placeholder={
                card.layout === 'rush'
                  ? strings.spawnThenActivate
                  : card.layout === 'extra'
                    ? strings.oneExtraActivation
                    : ''
              }
              onChange={(e) => onChange({ ...card, footer: e.target.value })}
            />
          </div>
        </>
      )}

      <fieldset className="card-fieldset">
        <legend>{t('cards.common.back')}</legend>
        <ImageField
          label={t('cards.common.customBackImage')}
          value={card.back === 'default' ? emptyImageRef('') : card.back.customImage}
          onChange={(customImage) =>
            onChange({
              ...card,
              back: customImage.imageId ? { customImage } : 'default',
            })
          }
          defaultCategory="zombies"
        />
      </fieldset>
    </div>
  );
}

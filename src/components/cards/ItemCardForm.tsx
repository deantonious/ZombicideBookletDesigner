import {
  getAvailableItemFeatures,
  getItemTemplateFeatures,
  selectItemFeature,
  type ItemAmmoMode,
  type ItemAttackMode,
  type ItemDoorMode,
  type ItemRulesBox,
  type ItemTemplateFeatures,
} from '../../data/cards/itemTemplates';
import {
  emptyImageRef,
  resolveItemTemplateId,
  type CardLang,
  type ItemCard,
  type ItemColor,
  type ItemKind,
  type ItemSecondaryAttack,
} from '../../data/cards/types';
import { useTranslation } from '../../i18n/LocaleContext';
import { ImageField } from './ImageField';

const DEFAULT_WEAPON = {
  melee: false,
  ranged: true,
  rangeMin: 0,
  rangeMax: 1,
  dice: 1,
  accuracy: 4,
  damage: 1,
  noisyAttack: true,
  dual: false,
};

const DEFAULT_WEAPON2: ItemSecondaryAttack = {
  rangeMin: 0,
  rangeMax: 0,
  dice: 2,
  accuracy: 4,
  damage: 1,
};

export function ItemCardForm({
  card,
  onChange,
}: {
  card: ItemCard;
  onChange: (next: ItemCard) => void;
}) {
  const { t } = useTranslation();
  const activeId = resolveItemTemplateId(card);
  const features = getItemTemplateFeatures(activeId);
  const avail = getAvailableItemFeatures(activeId);

  const weapon = card.weapon ?? DEFAULT_WEAPON;
  const weapon2 = card.weapon2 ?? DEFAULT_WEAPON2;

  function applyFeature(patch: Partial<Omit<ItemTemplateFeatures, 'id'>>) {
    const next = selectItemFeature(activeId, patch);
    if (!next) return;
    const isWeapon = next.kind === 'weapon';
    const prevW = card.weapon ?? DEFAULT_WEAPON;
    onChange({
      ...card,
      templateId: next.id,
      color: next.color,
      kind: next.kind,
      doors: { opens: next.door !== 'none', noisy: next.door === 'noisy' },
      weapon: isWeapon
        ? {
            ...prevW,
            dual: next.dual,
            ammo: next.ammo === 'none' ? undefined : next.ammo,
            noisyAttack: next.attack === 'noisy',
            ranged: next.ammo !== 'none' || prevW.rangeMax > 0,
            melee: next.ammo === 'none' && prevW.rangeMax === 0,
          }
        : undefined,
      weapon2: next.attack === 'dual-row' ? (card.weapon2 ?? DEFAULT_WEAPON2) : undefined,
    });
  }

  function updateWeapon(patch: Partial<typeof weapon>) {
    const nextW = { ...weapon, ...patch };
    onChange({
      ...card,
      kind: 'weapon',
      weapon: {
        ...nextW,
        ranged: features.ammo !== 'none' || nextW.rangeMax > 0,
        melee: features.ammo === 'none' && nextW.rangeMax === 0,
      },
    });
  }

  function updateWeapon2(patch: Partial<ItemSecondaryAttack>) {
    onChange({ ...card, weapon2: { ...weapon2, ...patch } });
  }

  const canToggleDual = avail.dualOptions.includes(!features.dual);

  return (
    <div className="card-form">
      <div className="card-form-row">
        <div className="input-group card-field card-field-grow">
          <label>{t('cards.item.title')}</label>
          <input
            type="text"
            value={card.title}
            onChange={(e) => onChange({ ...card, title: e.target.value, name: e.target.value })}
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
        <div className="input-group card-field">
          <label>{t('cards.item.color')}</label>
          <div className="card-segmented card-color-tabs">
            {(['grey', 'red', 'blue'] as ItemColor[]).map((c) => (
              <button
                key={c}
                type="button"
                className={features.color === c ? 'is-active' : undefined}
                onClick={() => applyFeature({ color: c })}
              >
                {t(`cards.item.color${c[0].toUpperCase()}${c.slice(1)}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="input-group card-field">
          <label>{t('cards.item.kind')}</label>
          <div className="card-segmented">
            {(['weapon', 'item'] as ItemKind[]).map((k) => (
              <button
                key={k}
                type="button"
                disabled={!avail.kinds.includes(k)}
                className={features.kind === k ? 'is-active' : undefined}
                onClick={() => applyFeature({ kind: k })}
              >
                {t(k === 'weapon' ? 'cards.item.kindWeapon' : 'cards.item.kindItem')}
              </button>
            ))}
          </div>
        </div>
      </div>

      <fieldset className="card-fieldset">
        <legend>{t('cards.item.features')}</legend>

        {features.kind === 'weapon' ? (
          <>
            <div className="card-form-row">
              <div className="input-group card-field">
                <label>{t('cards.item.ammo')}</label>
                <div className="card-segmented">
                  {([
                    ['none', 'cards.item.ammoNone'],
                    ['bullets', 'cards.item.ammoBullets'],
                    ['shells', 'cards.item.ammoShells'],
                  ] as Array<[ItemAmmoMode, string]>).map(([mode, labelKey]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={!avail.ammos.includes(mode)}
                      className={features.ammo === mode ? 'is-active' : undefined}
                      onClick={() => applyFeature({ ammo: mode })}
                    >
                      {t(labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="input-group card-field">
                <label>{t('cards.item.doors')}</label>
                <div className="card-segmented">
                  {([
                    ['none', 'cards.item.doorNone'],
                    ['quiet', 'cards.item.doorQuiet'],
                    ['noisy', 'cards.item.doorNoisy'],
                  ] as Array<[ItemDoorMode, string]>).map(([mode, labelKey]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={!avail.doors.includes(mode)}
                      className={features.door === mode ? 'is-active' : undefined}
                      onClick={() => applyFeature({ door: mode })}
                    >
                      {t(labelKey)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="card-checkbox-row">
              <label className={!canToggleDual ? 'is-disabled' : undefined}>
                <input
                  type="checkbox"
                  checked={features.dual}
                  disabled={!canToggleDual}
                  onChange={(e) => applyFeature({ dual: e.target.checked })}
                />
                {t('cards.item.dual')}
              </label>
            </div>

            <div className="card-form-row">
              <div className="input-group card-field">
                <label>{t('cards.item.attackSound')}</label>
                <div className="card-segmented">
                  {([
                    ['quiet', 'cards.item.attackQuiet'],
                    ['noisy', 'cards.item.attackNoisy'],
                    ['dual-row', 'cards.item.attackDualRow'],
                  ] as Array<[ItemAttackMode, string]>).map(([mode, labelKey]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={!avail.attacks.includes(mode)}
                      className={features.attack === mode ? 'is-active' : undefined}
                      onClick={() => applyFeature({ attack: mode })}
                    >
                      {t(labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="input-group card-field">
                <label>{t('cards.item.rulesBox')}</label>
                <div className="card-segmented">
                  {([
                    ['none', 'cards.item.rulesNone'],
                    ['short', 'cards.item.rulesShort'],
                    ['tall', 'cards.item.rulesTall'],
                  ] as Array<[ItemRulesBox, string]>).map(([mode, labelKey]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={!avail.rulesBoxes.includes(mode)}
                      className={features.rulesBox === mode ? 'is-active' : undefined}
                      onClick={() => applyFeature({ rulesBox: mode })}
                    >
                      {t(labelKey)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="input-group card-field">
            <label>{t('cards.item.rulesBox')}</label>
            <div className="card-segmented">
              {([
                ['short', 'cards.item.rulesShort'],
                ['tall', 'cards.item.rulesTall'],
              ] as Array<[ItemRulesBox, string]>).map(([mode, labelKey]) => (
                <button
                  key={mode}
                  type="button"
                  disabled={!avail.rulesBoxes.includes(mode)}
                  className={features.rulesBox === mode ? 'is-active' : undefined}
                  onClick={() => applyFeature({ rulesBox: mode })}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
          </div>
        )}
      </fieldset>

      <ImageField
        label={t('cards.common.artwork')}
        value={card.art}
        onChange={(art) => onChange({ ...card, art })}
        defaultCategory="items"
      />

      {features.kind === 'weapon' && (
        <fieldset className="card-fieldset">
          <legend>{t('cards.item.weaponStats')}</legend>
          <div className="card-stats-grid">
            <label className="input-group card-field">
              <span>{t('cards.item.rangeMin')}</span>
              <input
                type="number"
                min={0}
                max={9}
                value={weapon.rangeMin}
                onChange={(e) => updateWeapon({ rangeMin: Math.max(0, Number(e.target.value) || 0) })}
              />
            </label>
            <label className="input-group card-field">
              <span>{t('cards.item.rangeMax')}</span>
              <input
                type="number"
                min={0}
                max={9}
                value={weapon.rangeMax}
                onChange={(e) => updateWeapon({ rangeMax: Math.max(0, Number(e.target.value) || 0) })}
              />
            </label>
            <label className="input-group card-field">
              <span>{t('cards.item.dice')}</span>
              <input
                type="number"
                min={1}
                max={12}
                value={weapon.dice}
                onChange={(e) => updateWeapon({ dice: Math.max(1, Number(e.target.value) || 1) })}
              />
            </label>
            <label className="input-group card-field">
              <span>{t('cards.item.accuracy')}</span>
              <input
                type="number"
                min={1}
                max={6}
                value={weapon.accuracy}
                onChange={(e) => updateWeapon({ accuracy: Math.max(1, Math.min(6, Number(e.target.value) || 4)) })}
              />
            </label>
            <label className="input-group card-field">
              <span>{t('cards.item.damage')}</span>
              <input
                type="number"
                min={1}
                max={9}
                value={weapon.damage}
                onChange={(e) => updateWeapon({ damage: Math.max(1, Number(e.target.value) || 1) })}
              />
            </label>
          </div>
        </fieldset>
      )}

      {features.attack === 'dual-row' && (
        <fieldset className="card-fieldset">
          <legend>{t('cards.item.secondaryAttack')}</legend>
          <div className="card-stats-grid">
            <label className="input-group card-field">
              <span>{t('cards.item.rangeMin')}</span>
              <input
                type="number"
                min={0}
                max={9}
                value={weapon2.rangeMin}
                onChange={(e) => updateWeapon2({ rangeMin: Math.max(0, Number(e.target.value) || 0) })}
              />
            </label>
            <label className="input-group card-field">
              <span>{t('cards.item.rangeMax')}</span>
              <input
                type="number"
                min={0}
                max={9}
                value={weapon2.rangeMax}
                onChange={(e) => updateWeapon2({ rangeMax: Math.max(0, Number(e.target.value) || 0) })}
              />
            </label>
            <label className="input-group card-field">
              <span>{t('cards.item.dice')}</span>
              <input
                type="number"
                min={1}
                max={12}
                value={weapon2.dice}
                onChange={(e) => updateWeapon2({ dice: Math.max(1, Number(e.target.value) || 1) })}
              />
            </label>
            <label className="input-group card-field">
              <span>{t('cards.item.accuracy')}</span>
              <input
                type="number"
                min={1}
                max={6}
                value={weapon2.accuracy}
                onChange={(e) => updateWeapon2({ accuracy: Math.max(1, Math.min(6, Number(e.target.value) || 4)) })}
              />
            </label>
            <label className="input-group card-field">
              <span>{t('cards.item.damage')}</span>
              <input
                type="number"
                min={1}
                max={9}
                value={weapon2.damage}
                onChange={(e) => updateWeapon2({ damage: Math.max(1, Number(e.target.value) || 1) })}
              />
            </label>
          </div>
        </fieldset>
      )}

      {features.rulesBox !== 'none' && (
        <div className="input-group card-field">
          <label>{t('cards.item.rulesText')}</label>
          <textarea
            rows={4}
            value={card.text ?? ''}
            placeholder={t('cards.item.rulesPlaceholder')}
            onChange={(e) => onChange({ ...card, text: e.target.value })}
          />
        </div>
      )}

      <fieldset className="card-fieldset">
        <legend>{t('cards.common.back')}</legend>
        <div className="input-group card-field">
          <label>{t('cards.item.backStyle')}</label>
          <div className="card-segmented">
            <button
              type="button"
              className={card.back === 'default' ? 'is-active' : undefined}
              onClick={() => onChange({ ...card, back: 'default' })}
            >
              {t('cards.item.backDefault')}
            </button>
            <button
              type="button"
              className={card.back === 'military' ? 'is-active' : undefined}
              onClick={() => onChange({ ...card, back: 'military' })}
            >
              {t('cards.item.backMilitary')}
            </button>
          </div>
        </div>
        <ImageField
          label={t('cards.common.customBackImage')}
          value={typeof card.back === 'object' ? card.back.customImage : emptyImageRef('')}
          onChange={(customImage) =>
            onChange({
              ...card,
              back: customImage.imageId ? { customImage } : 'default',
            })
          }
          defaultCategory="items"
        />
      </fieldset>
    </div>
  );
}

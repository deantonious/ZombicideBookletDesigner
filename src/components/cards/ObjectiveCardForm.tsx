import { tileBadgeText, tileImageId, type TileColour } from '../../data/cards/tileArt';
import { type CardLang, type ObjectiveCard } from '../../data/cards/types';
import { useTranslation } from '../../i18n/LocaleContext';
import { CardRichTextEditor } from './CardRichTextEditor';
import { CardTilePicker } from './CardTilePicker';
import { ImageTransformControls } from './ImageTransformControls';

export function ObjectiveCardForm({
  card,
  onChange,
}: {
  card: ObjectiveCard;
  onChange: (next: ObjectiveCard) => void;
}) {
  const { t } = useTranslation();
  const badges = card.badges ?? { frontNumber: true, backNumber: true, backTileId: true };
  const tileCode = tileBadgeText(card.tileName);

  function updateTile(tileName: string, tileColour: TileColour) {
    const imgId = tileImageId(tileColour, tileName);
    onChange({
      ...card,
      tileName,
      tileColour,
      art: { ...card.art, imageId: imgId },
      backArt: { ...card.backArt, imageId: imgId },
    });
  }

  return (
    <div className="card-form">
      <div className="card-form-row">
        <div className="input-group card-field">
          <label>{t('cards.note.number')}</label>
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

      <fieldset className="card-fieldset">
        <legend>{t('cards.objective.tile')}</legend>
        <CardTilePicker
          tileName={card.tileName}
          tileColour={card.tileColour}
          onSelectTile={(tileName) => updateTile(tileName, card.tileColour)}
          onChangeColour={(tileColour) => updateTile(card.tileName, tileColour)}
        />
        <div className="card-crop-subblock">
          <div className="card-crop-subhead">
            <span className="card-crop-sublabel">{t('cards.objective.cropFront')}</span>
          </div>
          <ImageTransformControls
            value={card.art}
            onChange={(art) => onChange({ ...card, art })}
          />
        </div>
        <div className="card-crop-subblock">
          <div className="card-crop-subhead">
            <span className="card-crop-sublabel">{t('cards.objective.cropBack')}</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onChange({ ...card, backArt: { ...card.art } })}
            >
              {t('cards.objective.sameCropAsFront')}
            </button>
          </div>
          <ImageTransformControls
            value={card.backArt}
            onChange={(backArt) => onChange({ ...card, backArt })}
          />
        </div>
      </fieldset>

      <div className="input-group card-field">
        <label>{t('cards.note.story')}</label>
        <CardRichTextEditor
          rows={4}
          value={card.story}
          placeholder={t('cards.note.storyPlaceholder')}
          onChange={(story) => onChange({ ...card, story })}
        />
      </div>

      <div className="input-group card-field">
        <label>{t('cards.note.effect')}</label>
        <CardRichTextEditor
          rows={4}
          value={card.effect}
          placeholder={t('cards.note.effectPlaceholder')}
          onChange={(effect) => onChange({ ...card, effect })}
        />
      </div>

      <fieldset className="card-fieldset">
        <legend>{t('cards.common.back')}</legend>
        <div className="card-form-row">
          <div className="input-group card-field card-field-grow">
            <label>{t('cards.objective.codeLabel')}</label>
            <input
              type="text"
              value={card.back.codeLabel}
              placeholder="XM1 – 7"
              onChange={(e) =>
                onChange({ ...card, back: { ...card.back, codeLabel: e.target.value } })
              }
            />
          </div>
          <div className="input-group card-field card-field-grow">
            <label>{t('cards.objective.nameLabel')}</label>
            <input
              type="text"
              value={card.back.nameLabel}
              placeholder="SECURITY OFFICE"
              onChange={(e) =>
                onChange({ ...card, back: { ...card.back, nameLabel: e.target.value } })
              }
            />
          </div>
        </div>
      </fieldset>

      <fieldset className="card-fieldset">
        <legend>{t('cards.objective.badges')}</legend>
        <div className="card-objective-badges-row">
          <label className="card-stain-behind">
            <input
              type="checkbox"
              checked={badges.frontNumber}
              onChange={(e) =>
                onChange({ ...card, badges: { ...badges, frontNumber: e.target.checked } })
              }
            />
            <span>{t('cards.objective.badgeFrontNumber')}</span>
          </label>
          <label className="card-stain-behind">
            <input
              type="checkbox"
              checked={badges.backNumber}
              onChange={(e) =>
                onChange({ ...card, badges: { ...badges, backNumber: e.target.checked } })
              }
            />
            <span>{t('cards.objective.badgeBackNumber')}</span>
          </label>
          <label className="card-stain-behind">
            <input
              type="checkbox"
              checked={badges.backTileId}
              onChange={(e) =>
                onChange({ ...card, badges: { ...badges, backTileId: e.target.checked } })
              }
            />
            <span>{t('cards.objective.badgeBackTileId', { code: tileCode })}</span>
          </label>
        </div>
      </fieldset>
    </div>
  );
}

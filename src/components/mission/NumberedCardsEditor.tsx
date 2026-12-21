import { useRef } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import type { NumberedCardList } from '../../data/types';
import { createNoteCard, createObjectiveCard } from '../../data/cards/types';
import { isKnownTileName } from '../../data/cards/tileArt';
import { useCardModalStore } from '../../store/cardModalStore';
import { SymbolPicker } from './SymbolPicker';
import { RepeatableListEditor } from './RepeatableListEditor';

function CardField({
  value,
  placeholder,
  className,
  onChange,
}: {
  value: string;
  placeholder: string;
  className: string;
  onChange: (v: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <>
      <textarea
        ref={ref}
        className={className}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      <SymbolPicker targetRef={ref} value={value} onChange={onChange} />
    </>
  );
}

/** Editor for Mission.objectiveCards / Mission.notes (numbered by list position). */
export function NumberedCardsEditor({ missionId, list }: { missionId: string; list: NumberedCardList }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const addNumberedCard = useCampaignStore((s) => s.addNumberedCard);
  const updateNumberedCard = useCampaignStore((s) => s.updateNumberedCard);
  const removeNumberedCard = useCampaignStore((s) => s.removeNumberedCard);
  const reorderNumberedCard = useCampaignStore((s) => s.reorderNumberedCard);

  if (!mission) return null;
  const items = mission[list] ?? [];
  const isNote = list === 'notes';
  const firstTileName =
    mission.map?.tiles?.find((tile) => isKnownTileName(tile.tileName))?.tileName ?? '1R';

  return (
    <RepeatableListEditor
      title={t(`${list}.title`)}
      collapseId={list}
      defaultCollapsed
      addLabel={t(`${list}.addLabel`)}
      items={items}
      getId={(c) => c.id}
      onAdd={() => addNumberedCard(missionId, list)}
      onRemove={(id) => removeNumberedCard(missionId, list, id)}
      onReorder={(from, to) => reorderNumberedCard(missionId, list, from, to)}
      emptyHint={t(`${list}.emptyHint`)}
      renderItem={(card, index) => (
        <>
          {!isNote && (
            <>
              <div className="numbered-card-header-row">
                <span className="numbered-card-label">{`${t(`${list}.numberLabel`)} ${index + 1}`}</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    useCardModalStore.getState().openDesigner(
                      createObjectiveCard({
                        number: index + 1,
                        name: `${t(`${list}.numberLabel`)} ${index + 1}`,
                        story: card.story,
                        effect: card.text,
                        tileName: firstTileName,
                      }),
                      'create',
                    )
                  }
                >
                  {t('cards.objective.designFromMission')}
                </button>
              </div>
              <CardField
                className="repeatable-textarea"
                value={card.story}
                placeholder={t(`${list}.storyPlaceholder`)}
                onChange={(story) => updateNumberedCard(missionId, list, card.id, { story })}
              />
            </>
          )}
          {isNote && (
            <div className="numbered-card-header-row">
              <span className="numbered-card-label note">{t('notes.label', { n: index + 1 })}</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  useCardModalStore.getState().openDesigner(
                    createNoteCard({
                      number: index + 1,
                      name: t('notes.label', { n: index + 1 }),
                      effect: card.text,
                    }),
                    'create',
                  )
                }
              >
                {t('cards.note.designFromMission')}
              </button>
            </div>
          )}
          <CardField
            className="repeatable-textarea"
            value={card.text}
            placeholder={t(`${list}.textPlaceholder`)}
            onChange={(text) => updateNumberedCard(missionId, list, card.id, { text })}
          />
        </>
      )}
    />
  );
}

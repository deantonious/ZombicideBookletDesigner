import { deriveCharacterSkillNotes, type SkillNote, type SkillSlot } from '../../data/cards/skills';
import {
  DEFAULT_ADULT_LIVES,
  DEFAULT_KID_LIVES,
  emptyImageRef,
  MAX_LIVES,
  MAX_SKILLS_PER_LEVEL,
  MIN_LIVES,
  type CardLang,
  type CharacterBackKind,
  type CharacterCard,
} from '../../data/cards/types';
import { useTranslation } from '../../i18n/LocaleContext';
import { ImageField } from './ImageField';
import { SkillPicker } from './SkillPicker';
import { TintColorField } from './TintColorField';

const LEVELS: Array<'blue' | 'yellow' | 'orange' | 'red'> = ['blue', 'yellow', 'orange', 'red'];

export function CharacterCardForm({
  card,
  onChange,
}: {
  card: CharacterCard;
  onChange: (next: CharacterCard) => void;
}) {
  const { t } = useTranslation();
  const isKid = typeof card.isKid === 'boolean' ? card.isKid : card.variant === 'kid';
  const lives = typeof card.lives === 'number' && Number.isFinite(card.lives)
    ? card.lives
    : isKid
      ? DEFAULT_KID_LIVES
      : DEFAULT_ADULT_LIVES;

  const autoNotes = deriveCharacterSkillNotes(card.skills);
  const usingCustomNotes = card.back.skillNotes !== undefined;
  const activeNotes: SkillNote[] = card.back.skillNotes ?? autoNotes;

  function setNotes(next: SkillNote[] | undefined) {
    onChange({
      ...card,
      back: { ...card.back, skillNotes: next },
    });
  }

  function moveNote(idx: number, delta: number) {
    const target = idx + delta;
    if (target < 0 || target >= activeNotes.length) return;
    const copy = activeNotes.map((n) => ({ ...n }));
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    setNotes(copy);
  }

  function updateLevelSkills(level: (typeof LEVELS)[number], nextList: SkillSlot[]) {
    onChange({
      ...card,
      skills: {
        ...card.skills,
        [level]: nextList,
      },
    });
  }

  return (
    <div className="card-form">
      <div className="card-form-row">
        <div className="input-group card-field card-field-grow">
          <label>{t('cards.common.name')}</label>
          <input
            type="text"
            value={card.name}
            onChange={(e) => onChange({ ...card, name: e.target.value })}
          />
        </div>
        <div className="input-group card-field">
          <label>{t('cards.character.lives')}</label>
          <input
            type="number"
            min={MIN_LIVES}
            max={MAX_LIVES}
            style={{ width: 64 }}
            value={lives}
            onChange={(e) =>
              onChange({
                ...card,
                lives: Math.max(MIN_LIVES, Math.min(MAX_LIVES, Math.round(Number(e.target.value) || DEFAULT_ADULT_LIVES))),
              })
            }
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
        <label className="toggle-switch card-inline-toggle">
          <input
            type="checkbox"
            checked={isKid}
            onChange={(e) => {
              const nextKid = e.target.checked;
              const prevDefault = isKid ? DEFAULT_KID_LIVES : DEFAULT_ADULT_LIVES;
              const nextDefault = nextKid ? DEFAULT_KID_LIVES : DEFAULT_ADULT_LIVES;
              onChange({
                ...card,
                isKid: nextKid,
                // Auto-switch lives only when the user is still on the previous default
                lives: lives === prevDefault ? nextDefault : lives,
              });
            }}
          />
          <span className="toggle-switch-track" />
          {t('cards.character.kidIcon')}
        </label>
      </div>

      <TintColorField value={card.tint} onChange={(tint) => onChange({ ...card, tint })} />

      <ImageField
        label={t('cards.character.portrait')}
        value={card.portrait}
        onChange={(portrait) => onChange({ ...card, portrait })}
        defaultCategory="survivors"
      />

      <fieldset className="card-fieldset">
        <legend>{t('cards.character.skills')}</legend>

        {LEVELS.map((lvl) => {
          const list = card.skills[lvl] ?? [];
          return (
            <div key={lvl} className={`card-skill-group card-skill-${lvl}`}>
              <div className="card-skill-group-head">
                <span className="card-danger-dot" />
                <span className="card-skill-group-label">
                  {t(`cards.character.level.${lvl}`)} ({list.length})
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={list.length >= MAX_SKILLS_PER_LEVEL}
                  onClick={() => updateLevelSkills(lvl, [...list, { text: '' }])}
                >
                  + {t('cards.character.addSkill')}
                </button>
              </div>
              {list.map((slot, i) => (
                <div key={`${lvl}-${i}`} className="card-skill-row">
                  <SkillPicker
                    value={slot}
                    onChange={(s) => {
                      const next = list.map((item, idx) => (idx === i ? s : item));
                      updateLevelSkills(lvl, next);
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    aria-label={t('common.remove')}
                    onClick={() => updateLevelSkills(lvl, list.filter((_, idx) => idx !== i))}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          );
        })}
      </fieldset>

      <fieldset className="card-fieldset">
        <legend>{t('cards.common.back')}</legend>
        <div className="card-form-row">
          <div className="input-group card-field card-field-grow">
            <label>{t('cards.character.backKind')}</label>
            <select
              value={card.back.kind}
              onChange={(e) =>
                onChange({ ...card, back: { ...card.back, kind: e.target.value as CharacterBackKind } })
              }
            >
              <option value="skills">{t('cards.character.backSkills')}</option>
              <option value="plain">{t('cards.character.backPlain')}</option>
              <option value="bio">{t('cards.character.backBio')}</option>
            </select>
          </div>
          <label className="toggle-switch card-inline-toggle">
            <input
              type="checkbox"
              checked={Boolean(card.back.portrait)}
              onChange={(e) =>
                onChange({
                  ...card,
                  back: {
                    ...card.back,
                    portrait: e.target.checked
                      ? { ...card.portrait, flipX: !card.portrait.flipX }
                      : undefined,
                  },
                })
              }
            />
            <span className="toggle-switch-track" />
            {t('cards.character.separateBackPortrait')}
          </label>
        </div>

        {card.back.portrait && (
          <ImageField
            label={t('cards.character.backPortrait')}
            value={card.back.portrait}
            onChange={(portrait) => onChange({ ...card, back: { ...card.back, portrait } })}
            defaultCategory="survivors"
          />
        )}

        {card.back.kind === 'skills' && (
          <div className="card-notes-editor">
            <div className="card-notes-header">
              <span>{t('cards.character.skillNotes')}</span>
              <div className="card-notes-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setNotes([...activeNotes.map((n) => ({ ...n })), { title: '', text: '' }])}
                >
                  + {t('cards.character.addNote')}
                </button>
                {usingCustomNotes && (
                  <button type="button" className="btn btn-sm" onClick={() => setNotes(undefined)}>
                    {t('cards.character.resetNotesAuto')}
                  </button>
                )}
              </div>
            </div>
            {activeNotes.length === 0 ? (
              <p className="card-hint">{t('cards.character.noNotes')}</p>
            ) : (
              activeNotes.map((note, idx) => (
                <div key={idx} className="card-note-item">
                  <div className="card-note-item-top">
                    <input
                      type="text"
                      value={note.title}
                      placeholder={t('cards.character.noteTitle')}
                      onChange={(e) => {
                        const copy = activeNotes.map((n) => ({ ...n }));
                        copy[idx].title = e.target.value;
                        setNotes(copy);
                      }}
                    />
                    <button type="button" className="btn btn-sm" onClick={() => moveNote(idx, -1)} disabled={idx === 0} aria-label="Move up">
                      ↑
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => moveNote(idx, 1)} disabled={idx === activeNotes.length - 1} aria-label="Move down">
                      ↓
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => setNotes(activeNotes.filter((_, i) => i !== idx))}
                      aria-label={t('common.remove')}
                    >
                      ✕
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={note.text}
                    placeholder={t('cards.character.noteText')}
                    onChange={(e) => {
                      const copy = activeNotes.map((n) => ({ ...n }));
                      copy[idx].text = e.target.value;
                      setNotes(copy);
                    }}
                  />
                </div>
              ))
            )}
          </div>
        )}

        {card.back.kind === 'bio' && (
          <div className="input-group card-field">
            <label>{t('cards.character.bioText')}</label>
            <textarea
              rows={5}
              value={card.back.bioText ?? ''}
              onChange={(e) => onChange({ ...card, back: { ...card.back, bioText: e.target.value } })}
            />
          </div>
        )}

        <ImageField
          label={t('cards.common.customBackImage')}
          value={card.back.customImage ?? emptyImageRef('')}
          onChange={(customImage) =>
            onChange({
              ...card,
              back: { ...card.back, customImage: customImage.imageId ? customImage : undefined },
            })
          }
          defaultCategory="survivors"
        />
      </fieldset>
    </div>
  );
}

import { useMemo, useRef, useState } from 'react';
import { findSkill, SKILLS_2E, type SkillSlot } from '../../data/cards/skills';
import { useTranslation } from '../../i18n/LocaleContext';

export function SkillPicker({
  value,
  onChange,
  placeholder,
}: {
  value: SkillSlot;
  onChange: (next: SkillSlot) => void;
  placeholder?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const matched = useMemo(() => {
    const q = value.text.trim().toLowerCase();
    if (!q) return SKILLS_2E;
    return SKILLS_2E.filter(
      (s) => s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q),
    );
  }, [value.text]);

  const activeDef = findSkill(value);

  return (
    <div className="card-skill-picker" ref={wrapRef}>
      <input
        type="text"
        value={value.text}
        placeholder={placeholder ?? t('cards.character.skillPlaceholder')}
        title={activeDef ? activeDef.description : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onChange={(e) => {
          const text = e.target.value;
          const exact = SKILLS_2E.find((s) => s.name.toLowerCase() === text.trim().toLowerCase());
          onChange({ skillId: exact?.id, text });
          setOpen(true);
        }}
      />
      {open && matched.length > 0 && (
        <ul className="card-skill-menu" role="listbox">
          {matched.slice(0, 14).map((skill) => (
            <li key={skill.id}>
              <button
                type="button"
                className="card-skill-option"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange({ skillId: skill.id, text: skill.name });
                  setOpen(false);
                }}
              >
                <span className="card-skill-option-name">
                  {skill.name}
                  {skill.onBack && <span className="card-skill-badge">{t('cards.character.onBackBadge')}</span>}
                </span>
                <span className="card-skill-option-desc">{skill.description}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

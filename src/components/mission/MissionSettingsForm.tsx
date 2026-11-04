import { useRef } from 'react';
import { SymbolPicker } from './SymbolPicker';
import type { Difficulty } from '../../data/types';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
const DIFFICULTY_KEY: Record<Difficulty, string> = {
  easy: 'mission.difficultyEasy',
  medium: 'mission.difficultyMedium',
  hard: 'mission.difficultyHard',
};

export function MissionSettingsForm({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const updateMissionMeta = useCampaignStore((s) => s.updateMissionMeta);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);

  if (!mission) return null;

  return (
    <div>
      <span className="section-title">{t('mission.settingsTitle')}</span>

      <div className="input-group">
        <label htmlFor="mission-name">{t('mission.name')}</label>
        <input
          id="mission-name"
          type="text"
          value={mission.name}
          onChange={(e) => updateMissionMeta(missionId, { name: e.target.value })}
        />
      </div>

      <div className="input-row">
        <div className="input-group col-4">
          <label htmlFor="mission-difficulty">{t('mission.difficulty')}</label>
          <select
            id="mission-difficulty"
            value={mission.difficulty}
            onChange={(e) => updateMissionMeta(missionId, { difficulty: e.target.value as Difficulty })}
          >
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {t(DIFFICULTY_KEY[d])}
              </option>
            ))}
          </select>
        </div>

        <div className="input-group col-4">
          <label htmlFor="mission-survivors">{t('mission.survivors')}</label>
          <input
            id="mission-survivors"
            type="number"
            min={1}
            max={24}
            step={1}
            value={mission.survivors}
            onChange={(e) => updateMissionMeta(missionId, { survivors: Number(e.target.value) })}
          />
        </div>

        <div className="input-group col-4">
          <label htmlFor="mission-duration">{t('mission.duration')}</label>
          <input
            id="mission-duration"
            type="number"
            min={15}
            max={245}
            step={5}
            value={mission.duration}
            onChange={(e) => updateMissionMeta(missionId, { duration: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="input-group">
        <label htmlFor="mission-description">{t('mission.description')}</label>
        <textarea
          id="mission-description"
          ref={descriptionRef}
          value={mission.description}
          onChange={(e) => updateMissionMeta(missionId, { description: e.target.value })}
        />
        <SymbolPicker targetRef={descriptionRef} value={mission.description} onChange={(description) => updateMissionMeta(missionId, { description })} />
      </div>
    </div>
  );
}

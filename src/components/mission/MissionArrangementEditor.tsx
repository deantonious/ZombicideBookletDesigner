import { useId, useState, type DragEvent, type ReactNode } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { MODAL_STORAGE_KEY, usePersistedCollapse } from '../layout/usePersistedCollapse';
import {
  ARRANGEMENT_PRESETS,
  findSection,
  matchPreset,
  moveSection,
  resolveArrangement,
  sectionHasContent,
  zoneList,
  type ArrangementZone,
} from '../../data/missionArrangement';
import type { MapSlot, MissionArrangement, MissionSectionId } from '../../data/types';

/** Everything a chip can be dropped on. Section zones are the four text columns; the rest only accept the map. */
type DropZone = ArrangementZone | 'missionUnder' | 'mapPage' | 'extraUnder' | 'autoTray';
type ChipId = MissionSectionId | 'map';

const ZONE_TO_SLOT: Partial<Record<DropZone, MapSlot>> = {
  missionUnder: 'missionBelow',
  missionRight: 'missionColumn',
  mapPage: 'ownPage',
  extraUnder: 'extraBelow',
  extraRight: 'extraColumn',
  autoTray: 'auto',
};

const SLOT_TO_ZONE: Record<MapSlot, DropZone> = {
  auto: 'autoTray',
  missionBelow: 'missionUnder',
  missionColumn: 'missionRight',
  ownPage: 'mapPage',
  extraBelow: 'extraUnder',
  extraColumn: 'extraRight',
};

const SECTION_TITLE_KEY: Record<MissionSectionId, string> = {
  objectives: 'objectives.title',
  rules: 'specialRules.title',
  cards: 'objectiveCards.title',
  notes: 'notes.title',
};

/** Which zones accept this chip. */
function acceptsZone(chip: ChipId, zone: DropZone): boolean {
  if (chip === 'map') return ZONE_TO_SLOT[zone] !== undefined;
  return zone === 'missionLeft' || zone === 'missionRight' || zone === 'extraLeft' || zone === 'extraRight';
}

/**
 * "Mission layout" row of the Edit Mission window: small page thumbnails (mission page, map page, extra page) on which
 * the four text sections and the map are dragged into place. Each chip is also a button that opens a "Move to" panel
 * (keyboard / touch alternative). Every change calls `setMissionArrangement`; the booklet behind the modal updates live.
 * See docs/architecture/objectives-and-rules.md "Mission layout (arrangement)".
 */
export function MissionArrangementEditor({ missionId }: { missionId: string }) {
  const { t } = useTranslation();
  const mission = useCampaignStore((s) => s.campaign.missions.find((m) => m.id === missionId));
  const setMissionArrangement = useCampaignStore((s) => s.setMissionArrangement);
  const [collapsed, toggle] = usePersistedCollapse('missionLayout', true, MODAL_STORAGE_KEY);
  const bodyId = useId();
  const [drag, setDrag] = useState<ChipId | null>(null);
  const [over, setOver] = useState<{ zone: DropZone; index: number } | null>(null);
  const [selected, setSelected] = useState<ChipId | null>(null);

  if (!mission) return null;
  const arrangement = resolveArrangement(mission);
  const preset = matchPreset(arrangement);
  const apply = (next: MissionArrangement) => setMissionArrangement(missionId, next);

  const sectionName = (id: ChipId) => (id === 'map' ? t('missionLayout.map') : t(SECTION_TITLE_KEY[id]));

  function dropOn(zone: DropZone, index: number) {
    if (!drag || !acceptsZone(drag, zone)) return;
    if (drag === 'map') {
      const slot = ZONE_TO_SLOT[zone];
      if (slot) apply({ ...arrangement, map: slot });
    } else {
      apply(moveSection(arrangement, drag, zone as ArrangementZone, index));
    }
  }

  function endDrag() {
    setDrag(null);
    setOver(null);
  }

  /** Insertion index among a column's section chips from the pointer height. */
  function insertionIndex(e: DragEvent<HTMLElement>): number {
    const chips = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-section-chip]'));
    for (let i = 0; i < chips.length; i++) {
      const rect = chips[i].getBoundingClientRect();
      if (e.clientY < rect.top + rect.height / 2) return i;
    }
    return chips.length;
  }

  function renderChip(id: ChipId) {
    const isMap = id === 'map';
    const empty = !isMap && !sectionHasContent(mission!, id);
    return (
      <button
        type="button"
        draggable
        data-section-chip={isMap ? undefined : id}
        className={`arr-chip arr-chip-${id}${empty ? ' is-empty' : ''}${drag === id ? ' dragging' : ''}${selected === id ? ' selected' : ''}`}
        title={`${sectionName(id)} - ${t('missionLayout.chipHint')}`}
        aria-expanded={selected === id}
        onClick={() => setSelected((cur) => (cur === id ? null : id))}
        onDragStart={(e) => {
          setDrag(id);
          e.dataTransfer.effectAllowed = 'move';
          // Firefox refuses to start a drag with no payload.
          e.dataTransfer.setData('text/plain', id);
        }}
        onDragEnd={endDrag}
      >
        <span className="arr-chip-grip" aria-hidden="true">
          ⠿
        </span>
        <span className="arr-chip-label">{sectionName(id)}</span>
        {empty && <span className="arr-chip-empty">{t('missionLayout.empty')}</span>}
      </button>
    );
  }

  /** A text column: its section chips in order, plus the map chip at the end when the map slot is this column. */
  function renderColumn(zone: ArrangementZone) {
    const ids = zoneList(arrangement, zone);
    const hasMap = (zone === 'missionRight' || zone === 'extraRight') && SLOT_TO_ZONE[arrangement.map] === zone;
    const valid = drag !== null && acceptsZone(drag, zone);
    const isOver = over?.zone === zone;
    return (
      <div
        className={`arr-zone arr-column${valid ? ' valid' : ''}${isOver ? ' over' : ''}`}
        data-zone={zone}
        onDragOver={(e) => {
          if (!valid) return;
          e.preventDefault();
          const index = drag === 'map' ? ids.length : insertionIndex(e);
          if (over?.zone !== zone || over.index !== index) setOver({ zone, index });
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((cur) => (cur?.zone === zone ? null : cur));
        }}
        onDrop={(e) => {
          e.preventDefault();
          dropOn(zone, over?.zone === zone ? over.index : ids.length);
          endDrag();
        }}
      >
        {ids.map((id, i) => (
          <div key={id} className="arr-slot">
            {isOver && drag !== 'map' && over.index === i && <div className="arr-insert" />}
            {renderChip(id)}
          </div>
        ))}
        {isOver && drag !== 'map' && over.index >= ids.length && <div className="arr-insert" />}
        {hasMap && renderChip('map')}
      </div>
    );
  }

  /** A zone that only takes the map (under the text, the map page, the automatic tray). */
  function renderMapZone(zone: DropZone, label: string) {
    const valid = drag === 'map';
    const isOver = over?.zone === zone;
    const here = SLOT_TO_ZONE[arrangement.map] === zone;
    return (
      <div
        className={`arr-zone arr-map-zone${valid ? ' valid' : ''}${isOver ? ' over' : ''}`}
        data-zone={zone}
        onDragOver={(e) => {
          if (!valid) return;
          e.preventDefault();
          if (over?.zone !== zone) setOver({ zone, index: 0 });
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((cur) => (cur?.zone === zone ? null : cur));
        }}
        onDrop={(e) => {
          e.preventDefault();
          dropOn(zone, 0);
          endDrag();
        }}
      >
        <span className="arr-zone-label">{label}</span>
        {here && renderChip('map')}
      </div>
    );
  }

  function renderThumb(key: string, title: string, children: ReactNode, subtitle?: string) {
    return (
      <figure className="arr-thumb" key={key}>
        <figcaption>
          <strong>{title}</strong>
          {subtitle && <span>{subtitle}</span>}
        </figcaption>
        <div className="arr-page">
          <div className="arr-ribbon" aria-hidden="true" />
          {children}
        </div>
      </figure>
    );
  }

  // The "Move to" panel of the selected chip (keyboard / touch alternative to dragging).
  function renderMovePanel(id: ChipId) {
    const move = (zone: ArrangementZone) => apply(moveSection(arrangement, id as MissionSectionId, zone));
    const setSlot = (map: MapSlot) => apply({ ...arrangement, map });
    const where = id === 'map' ? null : findSection(arrangement, id);
    const list = where ? zoneList(arrangement, where.zone) : [];
    const shift = (delta: number) => {
      if (!where) return;
      apply(moveSection(arrangement, id as MissionSectionId, where.zone, where.index + delta));
    };
    const btn = (label: string, onClick: () => void, disabled = false, current = false) => (
      <button type="button" className={`btn arr-move-btn${current ? ' current' : ''}`} onClick={onClick} disabled={disabled}>
        {label}
      </button>
    );
    return (
      <div className="arr-move-panel" role="group" aria-label={`${t('missionLayout.moveTo')}: ${sectionName(id)}`}>
        <div className="arr-move-title">
          <span>
            <strong>{sectionName(id)}</strong> - {t('missionLayout.moveTo')}
          </span>
          <button type="button" className="icon-btn" title={t('missionLayout.close')} onClick={() => setSelected(null)}>
            ✕
          </button>
        </div>
        <div className="arr-move-buttons">
          {id === 'map' ? (
            <>
              {btn(t('missionLayout.mapAuto'), () => setSlot('auto'), false, arrangement.map === 'auto')}
              {btn(t('missionLayout.mapMissionBelow'), () => setSlot('missionBelow'), false, arrangement.map === 'missionBelow')}
              {btn(t('missionLayout.mapMissionColumn'), () => setSlot('missionColumn'), false, arrangement.map === 'missionColumn')}
              {btn(t('missionLayout.mapOwnPage'), () => setSlot('ownPage'), false, arrangement.map === 'ownPage')}
              {btn(t('missionLayout.mapExtraBelow'), () => setSlot('extraBelow'), false, arrangement.map === 'extraBelow')}
              {btn(t('missionLayout.mapExtraColumn'), () => setSlot('extraColumn'), false, arrangement.map === 'extraColumn')}
            </>
          ) : (
            <>
              {btn(t('missionLayout.moveMissionLeft'), () => move('missionLeft'), false, where?.zone === 'missionLeft')}
              {btn(t('missionLayout.moveMissionRight'), () => move('missionRight'), false, where?.zone === 'missionRight')}
              {btn(t('missionLayout.moveExtraLeft'), () => move('extraLeft'), false, where?.zone === 'extraLeft')}
              {btn(t('missionLayout.moveExtraRight'), () => move('extraRight'), false, where?.zone === 'extraRight')}
              {btn(t('missionLayout.moveUp'), () => shift(-1), !where || where.index === 0)}
              {btn(t('missionLayout.moveDown'), () => shift(1), !where || where.index >= list.length - 1)}
            </>
          )}
        </div>
      </div>
    );
  }

  const summary = preset ? t(preset.labelKey) : t('missionLayout.custom');

  return (
    <div className={collapsed ? 'mission-section is-collapsed' : 'mission-section'}>
      <div className="section-title-row">
        <button type="button" className="collapsible-toggle" aria-expanded={!collapsed} aria-controls={bodyId} onClick={toggle}>
          <span className="collapsible-chevron" aria-hidden="true">
            ▾
          </span>
          <span className="section-title">{`${t('missionLayout.title')} (${summary})`}</span>
        </button>
        <label className="arr-presets">
          <span>{t('missionLayout.presets')}</span>
          <select
            value={preset?.id ?? ''}
            onChange={(e) => {
              const chosen = ARRANGEMENT_PRESETS.find((p) => p.id === e.target.value);
              if (chosen) apply(chosen.arrangement);
            }}
          >
            {!preset && (
              <option value="" disabled>
                {t('missionLayout.custom')}
              </option>
            )}
            {ARRANGEMENT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {t(p.labelKey)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div id={bodyId} hidden={collapsed}>
        <p className="empty-hint">{t('missionLayout.hint')}</p>
        <div className="arr-thumbs">
          {renderThumb(
            'mission',
            t('missionLayout.pageMission'),
            <>
              <div className="arr-columns">
                <div className="arr-col">
                  <div className="arr-intro">{t('missionLayout.intro')}</div>
                  {renderColumn('missionLeft')}
                </div>
                <div className="arr-col">{renderColumn('missionRight')}</div>
              </div>
              {renderMapZone('missionUnder', t('missionLayout.underText'))}
            </>,
          )}
          {renderThumb('map', t('missionLayout.pageMap'), renderMapZone('mapPage', t('missionLayout.mapOnly')))}
          {renderThumb(
            'extra',
            t('missionLayout.pageExtra'),
            <>
              <div className="arr-columns">
                <div className="arr-col">{renderColumn('extraLeft')}</div>
                <div className="arr-col">{renderColumn('extraRight')}</div>
              </div>
              {renderMapZone('extraUnder', t('missionLayout.underText'))}
            </>,
            t('missionLayout.pageExtraHint'),
          )}
        </div>
        {renderMapZone('autoTray', t('missionLayout.autoHint'))}
        {selected && renderMovePanel(selected)}
      </div>
    </div>
  );
}

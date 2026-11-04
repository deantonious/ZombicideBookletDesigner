import { Fragment, useEffect, useMemo, useState } from 'react';
import { useCampaignStore } from '../../store/campaignStore';
import { useDialogStore } from '../../store/dialogStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { TILE_NAMES, tileExpansion, tileImageUrl, useTileColourMode } from '../../data/assetManifest';
import { EXPANSION_TABS } from '../map/useGameSelector';
import type { LibraryMission, LibrarySource } from '../../data/missionLibrary/types';
import { loadMissionLibrary } from '../../data/missionLibrary/loadLibrary';
import {
  groupSizeDistance,
  MAP_AXIS_MAX,
  normalizeMapRange,
  slotsToCampaign,
  slotsToMissions,
  validMapSizes,
  type GeneratedSlot,
  type GeneratorSettings,
} from '../../generator/campaignGenerator';
import { SCORE_TARGET, scoreBand } from '../../generator/difficulty';
import { expansionGroups } from '../../generator/expansions';
import { filterLibrary, OFFERED_SOURCES } from '../../generator/librarySelector';
import { eligibleProceduralTiles } from '../../generator/mapGenerator';
import { GeneratorError } from '../../generator/missionComposer';
import { createRng, randomSeed } from '../../generator/rng';
import { activePreset, applyPreset, PRESET_IDS } from '../../generator/presets';
import { loadInitialSettings, loadLastSeed, saveLastSeed, saveStoredSettings } from '../../generator/settingsStorage';
import { buildCampaignTitle } from '../../generator/templates';
import {
  applyPlanOp,
  carryOverOps,
  pickCandidates,
  planKey,
  replayPlan,
  type PlanOp,
  type PlanSnapshot,
} from '../../generator/planState';
import { MapThumbnail } from './MapThumbnail';
import { PickDialog } from './PickDialog';
import { HowItWorksModal } from './HowItWorksModal';

const SOURCES = OFFERED_SOURCES;
const CURVES: GeneratorSettings['difficultyCurve'][] = ['easy', 'medium', 'hard', 'ramp', 'random'];
const MODES: GeneratorSettings['mode'][] = ['curated', 'procedural', 'mixed'];
const STEP_KEYS = ['collection', 'players', 'difficulty', 'map', 'preview'] as const;
const MAP_STEP = 4;
const PREVIEW_STEP = 5;
const THUMB_SIZE = 84;
const LIGHTBOX_SIZE = 560;

function loadSettings(): GeneratorSettings {
  return loadInitialSettings(randomSeed);
}

function Stepper({
  value,
  min,
  max,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  label: string;
}) {
  return (
    <span className="gen-stepper" role="group" aria-label={label}>
      <button type="button" className="btn" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label="-">
        −
      </button>
      <span className="gen-stepper-value">{value}</span>
      <button type="button" className="btn" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="+">
        +
      </button>
    </span>
  );
}

type ChipState = 'none' | 'include' | 'exclude';
const nextChipState: Record<ChipState, ChipState> = { none: 'include', include: 'exclude', exclude: 'none' };

function toggleIn(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

/** Move `item` between the include/exclude lists following none -> include -> exclude -> none. */
function cycle(include: string[], exclude: string[], item: string): [string[], string[]] {
  const state: ChipState = include.includes(item) ? 'include' : exclude.includes(item) ? 'exclude' : 'none';
  const next = nextChipState[state];
  const inc = include.filter((x) => x !== item);
  const exc = exclude.filter((x) => x !== item);
  if (next === 'include') inc.push(item);
  if (next === 'exclude') exc.push(item);
  return [inc, exc];
}

export function CampaignGeneratorWizard({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const tileColourMode = useTileColourMode();
  const loadCampaign = useCampaignStore((s) => s.loadCampaign);
  const appendMissions = useCampaignStore((s) => s.appendMissions);
  const existingCount = useCampaignStore((s) => s.campaign.missions.length);
  const [settings, setSettings] = useState<GeneratorSettings>(loadSettings);
  const [step, setStep] = useState(1);
  const [library, setLibrary] = useState<LibraryMission[] | null>(null);
  // Plan = base plan + edit log (see planState.ts); `plannedKey` is the settings it was built from.
  const [plan, setPlan] = useState<PlanSnapshot | null>(null);
  const [plannedKey, setPlannedKey] = useState('');
  const [pickIndex, setPickIndex] = useState<number | null>(null);
  const [pickQuery, setPickQuery] = useState('');
  const [pickAll, setPickAll] = useState(false);
  const [zoomIndex, setZoomIndex] = useState<number | null>(null);
  const [howtoOpen, setHowtoOpen] = useState(false);
  const slots: GeneratedSlot[] = plan?.slots ?? [];
  const [errorText, setErrorText] = useState<string | null>(null);
  const [hoverTile, setHoverTile] = useState<string | null>(null);
  // Seed restorable with the "Previous seed" button: last session's final seed at first, then whatever the dice replaced.
  const [previousSeed, setPreviousSeed] = useState<string | null>(loadLastSeed);

  const set = <K extends keyof GeneratorSettings>(key: K, value: GeneratorSettings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }));

  const range = normalizeMapRange(settings);
  const smallest = validMapSizes(settings).reduce((a, z) => (z.cols * z.rows < a.cols * a.rows ? z : a));

  /** Change one end of the size range, pushing the opposite end along so min <= max. */
  const setMapAxis = (axis: 'minCols' | 'minRows' | 'maxCols' | 'maxRows', n: number) =>
    setSettings((s) => {
      const r = normalizeMapRange(s);
      const next = { ...r, [axis]: n };
      if (axis === 'minCols') next.maxCols = Math.max(next.maxCols, n);
      if (axis === 'minRows') next.maxRows = Math.max(next.maxRows, n);
      if (axis === 'maxCols') next.minCols = Math.min(next.minCols, n);
      if (axis === 'maxRows') next.minRows = Math.min(next.minRows, n);
      if (next.minCols * next.minRows < 2) next.minCols = 2; // lowering the max must not leave a 1x1 minimum
      next.maxCols = Math.max(next.maxCols, next.minCols);
      const n2 = normalizeMapRange({
        mapMinCols: next.minCols,
        mapMinRows: next.minRows,
        mapMaxCols: next.maxCols,
        mapMaxRows: next.maxRows,
      });
      return { ...s, mapMinCols: n2.minCols, mapMinRows: n2.minRows, mapMaxCols: n2.maxCols, mapMaxRows: n2.maxRows };
    });

  useEffect(() => {
    saveStoredSettings(settings);
  }, [settings]);

  useEffect(() => {
    let alive = true;
    loadMissionLibrary()
      .then((lib) => alive && setLibrary(lib))
      .catch(() => alive && setLibrary([]));
    return () => {
      alive = false;
    };
  }, []);

  const lib = library ?? [];
  const groups = useMemo(() => expansionGroups(EXPANSION_TABS, library), [library]);
  const allListed = useMemo(() => groups.flatMap((g) => g.expansions.map((e) => e.id)), [groups]);
  const usesLibrary = settings.mode !== 'procedural';
  const usesRandom = settings.mode !== 'curated';

  // Only tiles the procedural generator has zone data for (e.g. the Squid Game faces are editor/library-only).
  const ownedTiles = useMemo(
    () => {
      const usable = new Set(eligibleProceduralTiles(settings.ownedExpansions));
      return TILE_NAMES.filter((n) => settings.ownedExpansions.includes(tileExpansion(n)) && usable.has(n));
    },
    [settings.ownedExpansions],
  );
  const usableTileCount = useMemo(() => {
    const ex = new Set(settings.forceExcludeTiles);
    return eligibleProceduralTiles(settings.ownedExpansions).filter((n) => !ex.has(n)).length;
  }, [settings.ownedExpansions, settings.forceExcludeTiles]);
  const matching = useMemo(() => filterLibrary(lib, settings), [lib, settings]);
  const allTags = useMemo(() => Array.from(new Set(lib.flatMap((m) => m.tags))).sort(), [lib]);
  const playableCount = useMemo(
    () => filterLibrary(lib, { ...settings, sources: SOURCES, includeTags: [], excludeTags: [], mapReadyOnly: false }).length,
    [lib, settings],
  );

  function showError(e: unknown) {
    if (e instanceof GeneratorError) {
      setErrorText(e.code === 'NOT_ENOUGH_TILES' ? t('generator.errorNotEnoughTiles') : t('generator.errorMapFailed'));
    } else {
      setErrorText(t('generator.errorUnknown'));
    }
  }

  /** Build a fresh plan for `s`, replaying `ops` (locks/picks carried over) on top. */
  function startPlan(s: GeneratorSettings, ops: PlanOp[] = []) {
    try {
      setPlan(replayPlan(s, lib, ops));
      setPlannedKey(planKey(s));
      saveLastSeed(s.seed); // the next session's "Previous seed" (this session's button state was read at open)
      setErrorText(null);
    } catch (e) {
      setPlan(null);
      showError(e);
    }
  }

  // Entering the preview (and once the library arrives): keep the plan when the settings are unchanged, otherwise re-plan and keep the locks/picks that still apply.
  useEffect(() => {
    if (step !== PREVIEW_STEP || !library) return;
    if (plan && plannedKey === planKey(settings)) return;
    startPlan(settings, plan ? carryOverOps(plan.ops, settings, lib) : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, library]);

  function dispatch(op: PlanOp) {
    if (!plan) return;
    try {
      setPlan(applyPlanOp(plan, op, settings, lib));
      setErrorText(null);
    } catch (e) {
      showError(e);
    }
  }

  /** Reroll every unlocked mission - or, if the seed was edited, re-plan with it (locks/picks kept). */
  function rerollAll() {
    if (plan && plannedKey !== planKey(settings)) startPlan(settings, carryOverOps(plan.ops, settings, lib));
    else dispatch({ t: 'rerollAll' });
  }

  function newSeed() {
    const next = { ...settings, seed: randomSeed() };
    setPreviousSeed(settings.seed);
    setSettings(next);
    startPlan(next);
  }

  function restorePreviousSeed() {
    if (!previousSeed) return;
    const next = { ...settings, seed: previousSeed };
    setPreviousSeed(settings.seed);
    setSettings(next);
    startPlan(next);
  }

  function go(delta: 1 | -1) {
    let n = step + delta;
    if (n === MAP_STEP && !usesRandom) n += delta;
    setStep(Math.min(PREVIEW_STEP, Math.max(1, n)));
  }

  function append() {
    appendMissions(slotsToMissions(slots, existingCount + 1, settings.campaignArc ? { seed: settings.seed } : undefined));
    onClose();
  }

  async function create() {
    const confirmed = await useDialogStore.getState().confirm({
      title: t('generator.confirmTitle'),
      message: t('generator.confirmMessage'),
      confirmLabel: t('common.confirm'),
    });
    if (!confirmed) return;
    loadCampaign(slotsToCampaign(slots, settings));
    onClose();
  }

  const libraryById = useMemo(() => new Map(lib.map((m) => [m.id, m])), [lib]);
  const totalMinutes = slots.reduce((a, s) => a + s.mission.duration, 0);
  const placeholderTitle = useMemo(() => buildCampaignTitle(createRng(settings.seed).fork('title')), [settings.seed]);

  const canNext = step === 1 ? settings.ownedExpansions.length > 0 : true;

  const currentPreset = activePreset(settings);
  const diffLabel = (d: string) => t(`generator.difficulty.${d}`);

  return (
    <>
    <div className="modal-overlay no-print" onClick={onClose}>
      <div className="modal-panel gen-panel" role="dialog" aria-label={t('generator.title')} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header gen-header">
          <span className="title">{t('generator.title')}</span>
          <button
            type="button"
            className="gen-howto-btn"
            onClick={() => setHowtoOpen(true)}
            title={t('generator.howto.buttonTitle')}
            aria-haspopup="dialog"
          >
            ? {t('generator.howto.button')}
          </button>
        </div>
        <div className="modal-body">
          <ol className="gen-steps">
            {STEP_KEYS.map((key, i) => {
              const n = i + 1;
              const skipped = n === MAP_STEP && !usesRandom;
              const cls = ['gen-step', n === step ? 'is-active' : n < step ? 'is-done' : '', skipped ? 'is-skipped' : '']
                .filter(Boolean)
                .join(' ');
              return (
                <li key={key} className={cls} aria-current={n === step ? 'step' : undefined}>
                  {n}. {t(`generator.steps.${key}`)}
                </li>
              );
            })}
          </ol>

          {step === 1 && (
            <>
              <div className="gen-section">
                <h3>{t('generator.presets.title')}</h3>
                <p className="gen-help">{t('generator.presets.help')}</p>
                <div className="gen-actions gen-presets" role="group" aria-label={t('generator.presets.title')}>
                  {PRESET_IDS.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={`btn gen-preset${currentPreset === id ? ' is-active' : ''}`}
                      aria-pressed={currentPreset === id}
                      title={t(`generator.presets.${id}Help`)}
                      onClick={() => setSettings((s) => applyPreset(s, id))}
                    >
                      {t(`generator.presets.${id}`)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="gen-section">
                <h3>{t('generator.collection.expansions')}</h3>
                <p className="gen-help">{t('generator.collection.expansionsHelp')}</p>
                <div className="gen-actions">
                  <button type="button" className="btn" onClick={() => set('ownedExpansions', ['base'])}>
                    {t('generator.collection.presetCore')}
                  </button>
                  <button type="button" className="btn" onClick={() => set('ownedExpansions', allListed)}>
                    {t('generator.collection.presetAll')}
                  </button>
                </div>
                {groups.map((g) => (
                  <div key={g.gameLabelKey} className="gen-expansion-group">
                    <div className="gen-group-label">{t(g.gameLabelKey)}</div>
                    <div className="gen-choices-inline">
                      {g.expansions.map((e) => (
                        <label key={e.id} className="gen-choice">
                          <input
                            type="checkbox"
                            checked={settings.ownedExpansions.includes(e.id)}
                            onChange={() => set('ownedExpansions', toggleIn(settings.ownedExpansions, e.id))}
                          />
                          {t(e.labelKey)}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="gen-summary">
                {t('generator.collection.counts', { missions: playableCount, tiles: usableTileCount })}
                {library === null ? ` (${t('generator.loadingLibrary')})` : ''}
              </div>
              <div className="gen-section">
                <h3>{t('generator.collection.tiles')}</h3>
                <p className="gen-help">{t('generator.collection.tilesHelp')}</p>
                <div className="gen-tile-preview" aria-hidden="true">
                  {hoverTile ? <img src={tileImageUrl(hoverTile, tileColourMode)} alt="" /> : t('generator.collection.hoverHint')}
                </div>
                <div className="gen-chips">
                  {ownedTiles.map((n) => {
                    const state: ChipState = settings.forceIncludeTiles.includes(n)
                      ? 'include'
                      : settings.forceExcludeTiles.includes(n)
                        ? 'exclude'
                        : 'none';
                    return (
                      <button
                        key={n}
                        type="button"
                        className={`gen-chip${state === 'none' ? '' : ` is-${state}`}`}
                        title={t(`generator.chip.${state}`)}
                        aria-pressed={state !== 'none'}
                        onMouseEnter={() => setHoverTile(n)}
                        onFocus={() => setHoverTile(n)}
                        onClick={() => {
                          const [inc, exc] = cycle(settings.forceIncludeTiles, settings.forceExcludeTiles, n);
                          setSettings((s) => ({ ...s, forceIncludeTiles: inc, forceExcludeTiles: exc }));
                        }}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="gen-section">
                <h3>{t('generator.players.survivors')}</h3>
                <Stepper
                  label={t('generator.players.survivors')}
                  value={settings.survivors}
                  min={1}
                  max={6}
                  onChange={(n) => set('survivors', n)}
                />
              </div>
              <div className="gen-section">
                <h3>{t('generator.players.length')}</h3>
                <div className="gen-choices-inline">
                  {(['missions', 'hours'] as const).map((m) => (
                    <label key={m} className="gen-choice">
                      <input
                        type="radio"
                        name="gen-length-mode"
                        checked={settings.lengthMode === m}
                        onChange={() => set('lengthMode', m)}
                      />
                      {t(`generator.players.lengthMode.${m}`)}
                    </label>
                  ))}
                </div>
                <div className="gen-row" style={{ marginTop: '0.5em' }}>
                  {settings.lengthMode === 'missions' ? (
                    <Stepper
                      label={t('generator.players.lengthMode.missions')}
                      value={settings.missionCount}
                      min={1}
                      max={20}
                      onChange={(n) => set('missionCount', n)}
                    />
                  ) : (
                    <Stepper
                      label={t('generator.players.lengthMode.hours')}
                      value={settings.totalHours}
                      min={1}
                      max={30}
                      onChange={(n) => set('totalHours', n)}
                    />
                  )}
                  <span>
                    {settings.lengthMode === 'missions' ? t('generator.players.unitMissions') : t('generator.players.unitHours')}
                  </span>
                </div>
              </div>
              <div className="gen-section">
                <h3>{t('generator.players.duration')}</h3>
                <div className="gen-row">
                  <label htmlFor="gen-min-minutes">{t('generator.players.minMinutes')}</label>
                  <input
                    id="gen-min-minutes"
                    className="gen-number"
                    type="number"
                    min={10}
                    max={300}
                    step={5}
                    value={settings.minMinutes}
                    onChange={(e) => {
                      const v = Math.max(10, Math.min(300, Number(e.target.value) || 10));
                      setSettings((s) => ({ ...s, minMinutes: v, maxMinutes: Math.max(s.maxMinutes, v) }));
                    }}
                  />
                  <label htmlFor="gen-max-minutes">{t('generator.players.maxMinutes')}</label>
                  <input
                    id="gen-max-minutes"
                    className="gen-number"
                    type="number"
                    min={10}
                    max={300}
                    step={5}
                    value={settings.maxMinutes}
                    onChange={(e) => {
                      const v = Math.max(10, Math.min(300, Number(e.target.value) || 10));
                      setSettings((s) => ({ ...s, maxMinutes: v, minMinutes: Math.min(s.minMinutes, v) }));
                    }}
                  />
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="gen-section">
                <h3>{t('generator.style.curve')}</h3>
                <div className="gen-choices-inline">
                  {CURVES.map((c) => (
                    <label key={c} className="gen-choice">
                      <input
                        type="radio"
                        name="gen-curve"
                        checked={settings.difficultyCurve === c}
                        onChange={() => set('difficultyCurve', c)}
                      />
                      {t(`generator.curve.${c}`)}
                    </label>
                  ))}
                </div>
              </div>
              <div className="gen-section">
                <h3>{t('generator.style.mode')}</h3>
                <div className="gen-choices-inline">
                  {MODES.map((m) => (
                    <label key={m} className="gen-choice">
                      <input type="radio" name="gen-mode" checked={settings.mode === m} onChange={() => set('mode', m)} />
                      {t(`generator.mode.${m}`)}
                    </label>
                  ))}
                </div>
                {settings.mode === 'mixed' && (
                  <div className="gen-row" style={{ marginTop: '0.5em' }}>
                    <label htmlFor="gen-ratio">
                      {t('generator.style.ratio', { percent: Math.round(settings.mixedProceduralRatio * 100) })}
                    </label>
                    <input
                      id="gen-ratio"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(settings.mixedProceduralRatio * 100)}
                      onChange={(e) => set('mixedProceduralRatio', Number(e.target.value) / 100)}
                    />
                  </div>
                )}
              </div>
              {usesLibrary && (
                <>
                  <div className="gen-section">
                    <h3>{t('generator.style.sources')}</h3>
                    {SOURCES.map((src) => (
                      <label key={src} className="gen-choice">
                        <input
                          type="checkbox"
                          checked={settings.sources.includes(src)}
                          onChange={() => set('sources', toggleIn(settings.sources, src) as LibrarySource[])}
                        />
                        {t(`generator.source.${src}`)} ({lib.filter((m) => m.source === src).length})
                      </label>
                    ))}
                  </div>
                  <div className="gen-section">
                    <h3>{t('generator.style.tags')}</h3>
                    {allTags.length === 0 ? (
                      <p className="gen-help">{t('generator.style.noTags')}</p>
                    ) : (
                      <>
                        <p className="gen-help">{t('generator.style.tagsHelp')}</p>
                        <div className="gen-chips">
                          {allTags.map((tag) => {
                            const state: ChipState = settings.includeTags.includes(tag)
                              ? 'include'
                              : settings.excludeTags.includes(tag)
                                ? 'exclude'
                                : 'none';
                            return (
                              <button
                                key={tag}
                                type="button"
                                className={`gen-chip${state === 'none' ? '' : ` is-${state}`}`}
                                aria-pressed={state !== 'none'}
                                title={t(`generator.chip.${state}`)}
                                onClick={() => {
                                  const [inc, exc] = cycle(settings.includeTags, settings.excludeTags, tag);
                                  setSettings((s) => ({ ...s, includeTags: inc, excludeTags: exc }));
                                }}
                              >
                                {tag}
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                  <div className="gen-section">
                    <label className="toggle-switch">
                      <input type="checkbox" checked={settings.keepArcs} onChange={(e) => set('keepArcs', e.target.checked)} />
                      <span className="toggle-switch-track" />
                      {t('generator.style.keepArcs')}
                    </label>
                    <label className="toggle-switch">
                      <input
                        type="checkbox"
                        checked={settings.mapReadyOnly}
                        onChange={(e) => set('mapReadyOnly', e.target.checked)}
                      />
                      <span className="toggle-switch-track" />
                      {t('generator.style.mapReadyOnly')}
                    </label>
                    <label className="toggle-switch">
                      <input
                        type="checkbox"
                        checked={settings.libraryTokens}
                        onChange={(e) => set('libraryTokens', e.target.checked)}
                      />
                      <span className="toggle-switch-track" />
                      {t('generator.style.libraryTokens')}
                    </label>
                  </div>
                  <div className="gen-summary">{t('generator.style.matching', { count: matching.length })}</div>
                </>
              )}
            </>
          )}

          {step === 4 && (
            <div className="gen-section">
              <h3>{t('generator.map.title')}</h3>
              <div className="gen-size-row" role="group" aria-label={t('generator.map.sizeUnit')}>
                {(['min', 'max'] as const).map((bound, i) => {
                  const isMin = bound === 'min';
                  const colsKey = isMin ? 'mapMinCols' : 'mapMaxCols';
                  const rowsKey = isMin ? 'mapMinRows' : 'mapMaxRows';
                  const cols = settings[colsKey];
                  const rows = settings[rowsKey];
                  // Neither end may become 1x1 (lowering the maximum pushes the minimum down with it).
                  const lowCols = rows === 1 ? 2 : 1;
                  const lowRows = cols === 1 ? 2 : 1;
                  const name = t(isMin ? 'generator.map.minimum' : 'generator.map.maximum');
                  return (
                    <Fragment key={bound}>
                      {i === 1 && (
                        <span className="gen-size-dash" aria-hidden="true">
                          —
                        </span>
                      )}
                      <div className="gen-size-group">
                        <strong>{name}</strong>
                        <span className="gen-size-pair">
                          <span className="gen-size-field">
                            <Stepper
                              label={`${name}, ${t('generator.map.width')}`}
                              value={cols}
                              min={lowCols}
                              max={MAP_AXIS_MAX}
                              onChange={(n) => setMapAxis(isMin ? 'minCols' : 'maxCols', n)}
                            />
                            <small>{t('generator.map.widthShort')}</small>
                          </span>
                          <span aria-hidden="true">×</span>
                          <span className="gen-size-field">
                            <Stepper
                              label={`${name}, ${t('generator.map.height')}`}
                              value={rows}
                              min={lowRows}
                              max={MAP_AXIS_MAX}
                              onChange={(n) => setMapAxis(isMin ? 'minRows' : 'maxRows', n)}
                            />
                            <small>{t('generator.map.heightShort')}</small>
                          </span>
                        </span>
                      </div>
                    </Fragment>
                  );
                })}
              </div>
              <p className="gen-help">
                {t('generator.map.rangeHint', {
                  min: `${smallest.cols}×${smallest.rows}`,
                  max: `${range.maxCols}×${range.maxRows}`,
                })}
              </p>
              <div className="gen-map-cols">
              <div className="gen-map-col">
              <h4 style={{ marginBottom: '0.3em' }}>{t('generator.map.shapeTitle')}</h4>
              {(() => {
                const pct = Math.round(settings.irregularShare * 100);
                return (
                  <div className="gen-shape-slider">
                    <div className="gen-shape-ends">
                      <span>{t('generator.map.shape.rectangular')}</span>
                      <span>{t('generator.map.shape.irregular')}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.1}
                      list="gen-shape-ticks"
                      value={settings.irregularShare}
                      aria-label={t('generator.map.shapeTitle')}
                      aria-valuetext={t('generator.map.shape.readout', { rect: 100 - pct, irr: pct })}
                      onChange={(e) => set('irregularShare', Math.round(Number(e.target.value) * 10) / 10)}
                    />
                    <datalist id="gen-shape-ticks">
                      <option value="0" />
                      <option value="0.5" />
                      <option value="1" />
                    </datalist>
                    <div className="gen-shape-readout">
                      {pct === 50 ? t('generator.map.shape.mix') : t('generator.map.shape.readout', { rect: 100 - pct, irr: pct })}
                    </div>
                    <p className="gen-help">{t('generator.map.shape.help')}</p>
                  </div>
                );
              })()}
              </div>
              <div className="gen-map-col">
              <h4 style={{ marginBottom: '0.3em' }}>{t('generator.map.splitTitle')}</h4>
              <div className="gen-shape-slider">
                <div className="gen-shape-ends">
                  <span>{t('generator.map.split.none')}</span>
                  <span>{t('generator.map.split.all')}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={settings.splitShare}
                  aria-label={t('generator.map.splitTitle')}
                  aria-valuetext={t('generator.map.split.readout', { pct: Math.round(settings.splitShare * 100) })}
                  onChange={(e) => set('splitShare', Math.round(Number(e.target.value) * 10) / 10)}
                />
                <div className="gen-shape-readout">{t('generator.map.split.readout', { pct: Math.round(settings.splitShare * 100) })}</div>
                <div className="gen-choices-inline">
                  <span>{t('generator.map.split.max')}</span>
                  {([2, 3] as const).map((n) => (
                    <label key={n} className="gen-choice" style={{ margin: 0 }}>
                      <input
                        type="radio"
                        name="gen-split-maps"
                        checked={settings.splitMaps === n}
                        disabled={settings.splitShare <= 0}
                        onChange={() => set('splitMaps', n)}
                      />
                      {n}
                    </label>
                  ))}
                </div>
                <p className="gen-help">{t('generator.map.split.help')}</p>
              </div>
              </div>
              </div>
              <div className="gen-map-options">
                <h4 style={{ marginBottom: '0.3em' }}>{t('generator.map.optionsTitle')}</h4>
                <div className="gen-options-grid">
              <label className="toggle-switch">
                <input type="checkbox" checked={settings.cars} onChange={(e) => set('cars', e.target.checked)} />
                <span className="toggle-switch-track" />
                {t('generator.map.cars')}
              </label>
              <label className="toggle-switch">
                <input type="checkbox" checked={settings.doors} onChange={(e) => set('doors', e.target.checked)} />
                <span className="toggle-switch-track" />
                {t('generator.map.doors')}
              </label>
              <label className="toggle-switch">
                <input type="checkbox" checked={settings.openDoors && settings.doors} disabled={!settings.doors} onChange={(e) => set('openDoors', e.target.checked)} />
                <span className="toggle-switch-track" />
                {t('generator.map.openDoors')}
              </label>
              <label className="toggle-switch">
                <input type="checkbox" checked={settings.abominations} onChange={(e) => set('abominations', e.target.checked)} />
                <span className="toggle-switch-track" />
                {t('generator.map.abominations')}
              </label>
              <label className="toggle-switch">
                <input type="checkbox" checked={settings.specialTokens} onChange={(e) => set('specialTokens', e.target.checked)} />
                <span className="toggle-switch-track" />
                {t('generator.map.specialTokens')}
              </label>
              <label className="toggle-switch">
                <input type="checkbox" checked={settings.campaignArc} onChange={(e) => set('campaignArc', e.target.checked)} />
                <span className="toggle-switch-track" />
                {t('generator.map.campaignArc')}
              </label>
              <label className="toggle-switch">
                <input type="checkbox" checked={settings.houseRules} onChange={(e) => set('houseRules', e.target.checked)} />
                <span className="toggle-switch-track" />
                {t('generator.map.houseRules')}
              </label>
                </div>
              <p className="gen-help">{t('generator.map.doorsNote')}</p>
              </div>
            </div>
          )}

          {step === PREVIEW_STEP && (
            <>
              <div className="gen-row">
                <div className="input-group" style={{ margin: 0, flex: '1 1 14em' }}>
                  <label htmlFor="gen-title">{t('generator.preview.campaignTitle')}</label>
                  <input
                    id="gen-title"
                    type="text"
                    value={settings.title ?? ''}
                    placeholder={placeholderTitle}
                    onChange={(e) => set('title', e.target.value)}
                  />
                </div>
                <div className="input-group" style={{ margin: 0, flex: '1 1 14em' }}>
                  <label htmlFor="gen-seed">{t('generator.preview.seed')}</label>
                  <div style={{ display: 'flex', gap: '0.4em' }}>
                    <input id="gen-seed" type="text" value={settings.seed} onChange={(e) => set('seed', e.target.value)} />
                    <button
                      type="button"
                      className="btn"
                      style={{ margin: 0 }}
                      onClick={newSeed}
                      title={t('generator.preview.newSeed')}
                      aria-label={t('generator.preview.newSeed')}
                    >
                      🎲
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ margin: 0, whiteSpace: 'nowrap' }}
                      onClick={restorePreviousSeed}
                      disabled={!previousSeed}
                      title={previousSeed ? t('generator.preview.previousSeedTitle', { seed: previousSeed }) : t('generator.preview.previousSeedNone')}
                    >
                      {t('generator.preview.previousSeed')}
                    </button>
                  </div>
                </div>
              </div>
              <div className="gen-actions">
                <button type="button" className="btn" onClick={rerollAll} title={t('generator.preview.regenerateTitle')}>
                  {t('generator.preview.regenerate')}
                </button>
              </div>
              {errorText && (
                <div className="gen-error" role="alert">
                  {errorText}
                </div>
              )}
              {library === null && <p className="gen-help">{t('generator.loadingLibrary')}</p>}
              <ol className="gen-slots">
                {slots.map((s, i) => {
                  const lm = s.libraryId ? libraryById.get(s.libraryId) : undefined;
                  const tiles = s.mission.map.tiles.map((tl) => tl.tileName);
                  const overMax = s.mission.duration > settings.maxMinutes;
                  const needsReview = !!lm && (!lm.mapReady || lm.tiles.length === 0);
                  const otherGroup = lm?.survivors && groupSizeDistance(lm, settings.survivors) > 0 ? lm.survivors : null;
                  const locked = !!plan?.locked.includes(i);
                  return (
                    <li key={s.mission.id} className={`gen-slot${locked ? ' is-locked' : ''}`}>
                      <span className="gen-slot-index">{i + 1}</span>
                      <button
                        type="button"
                        className="gen-thumb-btn"
                        onClick={() => setZoomIndex(i)}
                        disabled={s.mission.map.tiles.length === 0}
                        title={t('generator.preview.enlarge')}
                        aria-label={t('generator.preview.enlarge')}
                      >
                        <MapThumbnail
                          map={s.mission.map}
                          size={THUMB_SIZE}
                          label={t('generator.preview.thumbLabel', { title: s.mission.name })}
                          placeholder={t('generator.preview.noMap')}
                        />
                      </button>
                      <span className="gen-slot-title">{s.mission.name}</span>
                      <span className="gen-slot-actions">
                        <button
                          type="button"
                          className={`btn gen-reroll${locked ? ' is-on' : ''}`}
                          aria-pressed={locked}
                          onClick={() => dispatch({ t: locked ? 'unlock' : 'lock', i })}
                          title={t(locked ? 'generator.preview.unlockTitle' : 'generator.preview.lockTitle')}
                        >
                          {t(locked ? 'generator.preview.locked' : 'generator.preview.lock')}
                        </button>
                        <button type="button" className="btn gen-reroll" disabled={locked} onClick={() => dispatch({ t: 'reroll', i })}>
                          {t('generator.preview.reroll')}
                        </button>
                        <button
                          type="button"
                          className="btn gen-reroll"
                          disabled={locked}
                          onClick={() => dispatch({ t: 'swap', i, kind: s.kind === 'curated' ? 'procedural' : 'curated' })}
                          title={t(s.kind === 'curated' ? 'generator.preview.swapToRandomTitle' : 'generator.preview.swapToLibraryTitle')}
                        >
                          {t(s.kind === 'curated' ? 'generator.preview.swapToRandom' : 'generator.preview.swapToLibrary')}
                        </button>
                        <button
                          type="button"
                          className="btn gen-reroll"
                          disabled={locked || lib.length === 0}
                          onClick={() => {
                            setPickQuery('');
                            setPickIndex(i);
                          }}
                        >
                          {t('generator.preview.pick')}
                        </button>
                      </span>
                      <span className="gen-slot-meta">
                        <span className={`gen-badge${s.kind === 'procedural' ? ' is-random' : ''}`}>
                          {s.kind === 'curated' ? (lm?.code ?? t('generator.preview.library')) : t('generator.preview.random')}
                        </span>
                        {s.score !== undefined && (
                          <span
                            className="gen-score"
                            data-band={scoreBand(s.score)}
                            title={t('generator.preview.scoreTitle', { score: s.score, band: diffLabel(scoreBand(s.score)), target: SCORE_TARGET[s.mission.difficulty] })}
                          >
                            <span className="gen-score-bar"><span style={{ width: `${s.score}%` }} /></span>
                            {t('generator.preview.score', { score: s.score })}
                          </span>
                        )}
                        {diffLabel(s.mission.difficulty)} ·{' '}
                        <span
                          className={overMax ? 'gen-over-max' : undefined}
                          title={overMax ? t('generator.preview.overMaxTitle', { max: settings.maxMinutes }) : undefined}
                        >
                          {t('generator.preview.minutes', { count: s.mission.duration })}
                          {overMax && ' ▲'}
                        </span>
                        {(s.mission.extraMaps?.length ?? 0) > 0 && (
                          <span
                            className="gen-badge"
                            style={{ marginLeft: '0.5em' }}
                            title={t('generator.preview.mapsTitle')}
                          >
                            {t('generator.preview.maps', { count: (s.mission.extraMaps?.length ?? 0) + 1 })}
                          </span>
                        )}
                        {s.shape && ` · ${t('generator.map.shape.withTiles', { shape: t(`generator.map.shape.family.${s.shape.family}`), count: s.shape.tileCount })}`}
                        {tiles.length > 0 && ` · ${t('generator.preview.tiles')}: ${tiles.join(', ')}`}
                      </span>
                      {s.kind === 'curated' && s.mission.map.tokens.length > 0 && (
                        <span className="gen-slot-note">{t('generator.preview.partialTokens', { count: s.mission.map.tokens.length })}</span>
                      )}
                      {(otherGroup || needsReview) && (
                        <span className="gen-slot-badges">
                          {otherGroup && (
                            <span className="gen-badge is-warn" title={t('generator.preview.designedForTitle', { survivors: settings.survivors })}>
                              {t('generator.preview.designedFor', {
                                size: otherGroup.min === otherGroup.max ? `${otherGroup.min}` : `${otherGroup.min}-${otherGroup.max}`,
                              })}
                            </span>
                          )}
                          {needsReview && (
                            <span className="gen-badge is-warn" title={t('generator.preview.mapReviewTitle')}>
                              {t('generator.preview.mapReview')}
                            </span>
                          )}
                        </span>
                      )}
                      {s.note && <span className="gen-slot-note">{t(`generator.notes.${s.note.code}`, s.note.params)}</span>}
                    </li>
                  );
                })}
              </ol>
              {slots.length > 0 && (
                <div className="gen-totals">
                  {t('generator.preview.totals', {
                    missions: slots.length,
                    minutes: totalMinutes,
                    hours: (totalMinutes / 60).toFixed(1),
                  })}
                </div>
              )}
            </>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose} style={{ marginRight: 'auto' }}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn" onClick={() => go(-1)} disabled={step === 1}>
            {t('generator.back')}
          </button>
          {step < PREVIEW_STEP ? (
            <button type="button" className="btn" onClick={() => go(1)} disabled={!canNext}>
              {t('generator.next')}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn"
                onClick={append}
                disabled={slots.length === 0 || existingCount === 0}
                title={existingCount === 0 ? t('generator.preview.appendDisabledTitle') : t('generator.preview.appendTitle', { count: existingCount })}
              >
                {t('generator.preview.append')}
              </button>
              <button type="button" className="btn" onClick={create} disabled={slots.length === 0}>
                {t(existingCount > 0 ? 'generator.preview.replace' : 'generator.preview.create')}
              </button>
            </>
          )}
        </div>
        {pickIndex !== null && slots[pickIndex] && (
          <PickDialog
            candidates={pickCandidates(lib, settings, pickQuery, pickAll)}
            query={pickQuery}
            onQuery={setPickQuery}
            showAll={pickAll}
            onShowAll={setPickAll}
            usedIds={new Set(slots.filter((_, i) => i !== pickIndex).map((s) => s.libraryId).filter((x): x is string => !!x))}
            currentId={slots[pickIndex].libraryId}
            survivors={settings.survivors}
            diffLabel={diffLabel}
            onPick={(id) => {
              dispatch({ t: 'pick', i: pickIndex, id });
              setPickIndex(null);
            }}
            onClose={() => setPickIndex(null)}
          />
        )}
        {zoomIndex !== null && slots[zoomIndex] && slots[zoomIndex].mission.map.tiles.length > 0 && (
          <div className="gen-lightbox" onClick={() => setZoomIndex(null)}>
            <div className="gen-lightbox-body" role="dialog" aria-label={slots[zoomIndex].mission.name}>
              <MapThumbnail
                map={slots[zoomIndex].mission.map}
                size={LIGHTBOX_SIZE}
                label={t('generator.preview.thumbLabel', { title: slots[zoomIndex].mission.name })}
                placeholder={t('generator.preview.noMap')}
              />
              <div className="gen-lightbox-caption">{slots[zoomIndex].mission.name}</div>
            </div>
          </div>
        )}
      </div>
    </div>
    {howtoOpen && <HowItWorksModal onClose={() => setHowtoOpen(false)} />}
    </>
  );
}

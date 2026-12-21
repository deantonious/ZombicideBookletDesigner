import { nonEmptySectors } from '../map/sectorGeometry';
import { Fragment, createRef, useEffect, useMemo, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { Page } from './Page';
import { RichText } from './richText';
import { InfoBoxView } from './InfoBoxView';
import { SideStrip } from './SideStrip';
import { TileDiagramView } from './TileDiagramView';
import { MapDiagramView } from './MapDiagramView';
import { MapLegendBlock, FreeLegend } from './MapLegendBlock';
import { PageDecorations, usePageDecorationClickFor } from './PageDecorations';
import { FIRST_PAGE, MAP_PAGE_KEY, existingDecorationPages, textPageKey } from '../../data/decorationPages';
import {
  getInlineTileDiagramRect,
  getMapEdgeSpans,
  getMapPixelSize,
  getTileBounds,
  legalLegendSides,
  requiredTileNames,
  resolveLegendPosition,
} from '../map/tileDiagram';
import { tileDisplayCode } from '../../data/tileDisplay';
import { gameColor } from '../../data/gameColors';
import { GAME_TABS, expansionLabelKeyFor, gameAndExpansionForTile, type AnyGameId } from '../map/useGameSelector';
import {
  INLINE_CAPTION_HEIGHT,
  PAGE_PX,
  besideColumnInput,
  chooseBesideLegendPosition,
  contentWidthFor,
  decideMapOwnPage,
  hasManualMapLayout,
  solveMissionLayout,
  type LayoutInput,
} from './missionLayout';
import { ribbonOnLeft, ribbonPageMargins } from './ribbonSide';
import {
  CONT_HEADER_HEIGHT,
  COLUMN_PADDING,
  chooseFlowPlan,
  chooseFollowPlan,
  planAvailableHeightWithHeader,
  planFlow,
  type FlowPage,
} from './textFlow';
import { FlowBlockView, specKeysOf, useTextFlow, type TextBlockSpec } from './useTextFlow';
import { getEditionTheme } from '../../data/editionThemes';
import { useAvailableMapSectionHeight } from './useAvailableMapSectionHeight';
import { useColumnGaps } from './useColumnGaps';
import { useMeasuredLegendAlong } from './useMeasuredLegendAlong';
import { useMissionLayoutEditor } from './MissionLayoutEditor';
import { ExtraMapPage } from './ExtraMapPage';
import { ExtraPages, EXTRA_HEADER_HEIGHT } from './ExtraPages';
import { mapCaptionVisible, mapLegendEnabled, missionExtraMaps } from '../../data/extraMaps';
import { MapCaption, MapCaptionSpacer, mapCaptionBelow, mapCaptionClearance } from './MapCaption';
import { useCampaignStore } from '../../store/campaignStore';
import { useCampaignSetting } from '../../store/campaignSettingsHooks';
import { useTranslation } from '../../i18n/LocaleContext';
import { withTerminalPeriod } from '../../utils/text';
import { objectiveCardTokenUrl } from '../../data/assetManifest';
import { infoBoxIdOf, isInfoBoxRef, resolveArrangement, sectionHasContent } from '../../data/missionArrangement';
import type { ArrangementEntry, Difficulty, InfoBox, MapSlot, Mission, MissionSectionId, NumberedCard, PageSize, RibbonSide } from '../../data/types';

const DIFFICULTY_KEY: Record<Difficulty, string> = {
  easy: 'mission.difficultyEasy',
  medium: 'mission.difficultyMedium',
  hard: 'mission.difficultyHard',
};

// Generous fallback for the solver's availableHeight input during the one
// render before useAvailableMapSectionHeight has measured anything (see
// that hook) - bigger than any real page's leftover space, so the very
// first paint never looks artificially cramped before the real measurement
// lands.
const FALLBACK_AVAILABLE_HEIGHT = 520;

// A map assigned to the extra page that would render below this fraction of its native size there (no room left under /
// beside the extra text) gets a page of its own after the extra page(s) instead of overflowing.
const EXTRA_MAP_MIN_SCALE = 0.35;

export function MissionPage({
  mission,
  pageSize,
  docType,
  edition,
  ribbonEdition,
  campaignGame,
  authorCredit,
  firstPageIndex = 0,
  ribbonSide = 'right',
  onPagination,
  onEditMap,
}: {
  mission: Mission;
  pageSize: PageSize;
  docType: string;
  edition: string;
  // Side-ribbon-only edition text (BookletPreview's
  // campaign.ribbonEdition?.trim() || editionLabel). Deliberately a
  // separate prop from `edition` above rather than reusing it - see the
  // SideStrip call site below for why the two must not be unified.
  ribbonEdition: string;
  // The campaign's own selected edition theme id (BookletPreview's
  // getEditionTheme(campaign.edition).id). A "Material needed" bullet or
  // TileDiagramView chip for this same game stays plain black text; only a
  // *different* game's tiles get their code colored (gameColors.ts) - see
  // materialGroups below. Also the fallback game for a required tile whose
  // name resolves to no known game at all (gameAndExpansionForTile's
  // null-return caveat), so it still gets grouped somewhere instead of
  // silently vanishing from the list. Kept as a plain string (not
  // AnyGameId) so this file doesn't need to import a map-editor-specific
  // type just to compare it.
  campaignGame: string;
  // Optional "Design and Development: <author>" line printed under the difficulty
  // on the first mission when enabled in Campaign Settings.
  authorCredit?: string;
  // Ribbon side (ribbonSide.ts): booklet page index of this mission's first
  // sheet, the campaign's ribbon setting, and a callback reporting how many
  // sheets the mission's text takes and whether the main map moved to its own
  // page (BookletPreview needs both to number the following missions' pages).
  firstPageIndex?: number;
  ribbonSide?: RibbonSide;
  onPagination?: (missionId: string, pagination: { ownPage: boolean; textPages: number; appendixPages: number }) => void;
  onEditMap: (missionId: string, mapId?: string | null) => void;
}) {
  const { t } = useTranslation();
  const missionId = mission.id;
  const survivorKey = mission.survivors > 1 ? 'missionPage.survivors' : 'missionPage.survivor';
  // Extra maps (extra-maps.md): the "Material needed" list covers
  // every map's tiles, main map first; the diagram below stays main-map-only.
  const extraMaps = missionExtraMaps(mission);
  const requiredTiles = [
    ...requiredTileNames(mission.map.tiles),
    ...extraMaps.flatMap((extra) => requiredTileNames(extra.map.tiles)),
  ];
  // "Material needed" is one bullet per (game, expansion) pair actually
  // used on the map, in first-seen order - including the campaign's own
  // edition, not just "other" games (a campaign can mix tiles from more
  // than one expansion of its own edition too, e.g. base game + Washington
  // Z.C., which get their own separate bullets same as a foreign game
  // would). Grouping (rather than one line per tile) is what keeps several
  // tiles from the same source collapsed into a single bullet instead of
  // repeating that source's name after every one of them.
  const materialGroups: { game: string; expansion: string; tiles: string[] }[] = [];
  {
    const groupsByKey = new Map<string, { game: string; expansion: string; tiles: string[] }>();
    for (const tileName of requiredTiles) {
      // A tile name that resolves to no known game (see
      // gameAndExpansionForTile's own null-return caveat - hand-edited/
      // imported campaign JSON only) is attributed to the campaign's own
      // edition rather than dropped, so it doesn't silently vanish from
      // the list.
      const location = gameAndExpansionForTile(tileName) ?? {
        game: campaignGame,
        expansion: 'base',
      };
      const key = `${location.game}::${location.expansion}`;
      let group = groupsByKey.get(key);
      if (!group) {
        group = {
          game: location.game,
          expansion: location.expansion,
          tiles: [],
        };
        groupsByKey.set(key, group);
        materialGroups.push(group);
      }
      group.tiles.push(tileName);
    }
  }

  // Campaign App Setting (Campaign.settings). 'game'
  // mode collapses the above (game, expansion) grouping down to one flat
  // bullet per game, merging all of a game's expansions' tiles together.
  // 'expansion' mode keeps the per-expansion breakdown but nests it as a
  // 2nd-level bullet list under each game's own 1st-level bullet, instead
  // of repeating the game name on a flat bullet per (game, expansion) pair.
  // Both are derived from materialGroups rather than restructuring the loop
  // above.
  const materialsGrouping = useCampaignSetting('materialsGrouping');
  const gameOnlyGroups: { game: string; tiles: string[] }[] = Array.from(
    materialGroups
      .reduce((acc, g) => {
        const entry = acc.get(g.game) ?? {
          game: g.game,
          tiles: [] as string[],
        };
        entry.tiles.push(...g.tiles);
        acc.set(g.game, entry);
        return acc;
      }, new Map<string, { game: string; tiles: string[] }>())
      .values(),
  );
  const gameExpansionGroups: {
    game: string;
    expansions: { expansion: string; tiles: string[] }[];
  }[] = Array.from(
    materialGroups
      .reduce((acc, g) => {
        const entry = acc.get(g.game) ?? {
          game: g.game,
          expansions: [] as { expansion: string; tiles: string[] }[],
        };
        entry.expansions.push({ expansion: g.expansion, tiles: g.tiles });
        acc.set(g.game, entry);
        return acc;
      }, new Map<string, { game: string; expansions: { expansion: string; tiles: string[] }[] }>())
      .values(),
  );

  function gameLabel(game: string): string {
    const labelKey = GAME_TABS.find((g) => g.id === game)?.labelKey;
    return labelKey ? t(labelKey) : game;
  }

  function expansionLabel(game: string, expansionId: string): string {
    const labelKey = expansionLabelKeyFor(game as AnyGameId, expansionId);
    return labelKey ? t(labelKey) : expansionId;
  }
  const baseLegendPosition = resolveLegendPosition(mission.legendPosition, mission.map.tiles);
  const mapSize = getMapPixelSize(mission.map.tiles);
  // When the map itself has enough unused space (an L-shape, a staircase,
  // ...) the required-tiles diagram can be drawn inside that empty area
  // instead of as its own block above the map - see
  // getInlineTileDiagramRect for why this is usually possible; the solver
  // decides whether it's actually used (diagramPlacement).
  const inlineTileDiagramRect = getInlineTileDiagramRect(mission.map.tiles);
  const tileBounds = getTileBounds(mission.map.tiles);
  // artworks/layout were added after the initial release - see Mission's
  // comment in types.ts - a mission loaded before these fields existed
  // won't have them.
  const layoutOverrides = mission.layout ?? {};

  const columnsRef = useRef<HTMLDivElement>(null);
  // Columns / page of the LAST text page - only attached when the text flows
  // onto continuation pages (that page hosts the map under the text).
  const lastColumnsRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const lastTextPageRef = useRef<HTMLDivElement>(null);
  const mapSectionRef = useRef<HTMLDivElement>(null);
  // Only attached when the map lives on its own page (see ownPage).
  const mapPageRef = useRef<HTMLDivElement>(null);
  // Hidden copy of the text used to measure block heights (useTextFlow).
  const flowMeasureRef = useRef<HTMLDivElement>(null);
  const measuredHeight = useAvailableMapSectionHeight(pageRef, columnsRef, pageSize);
  const legendIsSide = baseLegendPosition === 'left' || baseLegendPosition === 'right';

  // Distinct token kinds plus one entry per non-empty sector (TokenLegendBox
  // appends a chip item for each) - the solver only consumes the count.
  const entryCount = useMemo(
    () =>
      new Set(mission.map.tokens.map((token) => token.tokenName)).size + nonEmptySectors(mission.map.sectors).length,
    [mission.map.tokens, mission.map.sectors],
  );
  // A manually disabled legend (LegendEnabledToggle) reclaims its space in
  // the map-sizing math too, not just its own rendering - the solver
  // decides whether to allocate room for a legend purely from
  // legendEntryCount (see missionLayout.ts's own `hasLegend`), so zeroing
  // it out here is what lets the map grow into the freed space instead of
  // still leaving a gap for a legend that no longer renders.
  const effectiveEntryCount = mapLegendEnabled(mission, null) ? entryCount : 0;
  // Same reclaim-the-space pattern as effectiveEntryCount above, for
  // DiagramEnabledToggle - zeroing both dimensions is exactly the "mission
  // has no tiles" path the solver's hasDiagram check already takes, so no
  // separate solver-side flag is needed.
  const diagramEnabled = mission.diagramEnabled ?? true;
  const effectiveDiagramCols = diagramEnabled && tileBounds ? tileBounds.maxX - tileBounds.minX + 1 : 0;
  const effectiveDiagramRows = diagramEnabled && tileBounds ? tileBounds.maxY - tileBounds.minY + 1 : 0;
  // Whether the objectives list prints as a numbered sequence ("in the
  // following order") or a bulleted "in any order" list - see
  // ObjectivesOrderToggle. Hoisted alongside the other mission-flag reads
  // above rather than inlined at the render site below.
  const objectivesOrdered = mission.objectivesOrdered ?? false;
  const ObjectivesListTag: 'ol' | 'ul' = objectivesOrdered ? 'ol' : 'ul';

  const edgeSpansNative = useMemo(() => getMapEdgeSpans(mission.map.tiles), [mission.map.tiles]);
  // Which of the four sides are legal legend-attachment sides at all (see
  // tileDiagram.ts's legalLegendSides) - threaded into useMissionLayoutEditor
  // below so its drop zones never offer a side reached only by narrow/rotated
  // tiles, one that resolveLegendPosition itself would never resolve 'auto'
  // to. Same useMemo shape as edgeSpansNative right above (both are pure
  // functions of mission.map.tiles alone).
  const legalSides = useMemo(() => legalLegendSides(mission.map.tiles), [mission.map.tiles]);

  // The active campaign edition theme's own printable margin box - the
  // SOLE source of truth for both `.page main`'s CSS padding (via the
  // --theme-page-margin-* custom properties BookletPreview already applies,
  // see editionThemeCssVars) and the solver's own contentWidth/pageMargins
  // inputs below, so auto mode and free mode can never disagree about where
  // the printable area actually is. `campaignGame` IS the resolved theme id
  // (see this prop's own doc comment above - BookletPreview passes
  // `getEditionTheme(campaign.edition).id`), so this doesn't need its own
  // prop plumbed through.
  const themeMargins = getEditionTheme(campaignGame).pageMargins;
  const textPageLeft = ribbonOnLeft(firstPageIndex, ribbonSide);
  const firstPageMargins = useMemo(() => ribbonPageMargins(themeMargins, textPageLeft), [themeMargins, textPageLeft]);
  const contentWidth = useMemo(() => contentWidthFor(pageSize, firstPageMargins), [pageSize, firstPageMargins]);

  // ---- Text blocks (text flow across columns and pages, textFlow.ts) --------
  // The classic layout is the left column (title, description, materials,
  // objectives) plus the right column (special rules). When that does not fit
  // on one page the same content is cut into blocks and flowed left -> right
  // -> next page. `naturalLeft/Right` and the block specs share these pieces.
  const featuresLine = (
    <>
      {t(DIFFICULTY_KEY[mission.difficulty])} / {mission.survivors} {t(survivorKey)} / {mission.duration}{' '}
      {t('missionPage.minutes')}
    </>
  );
  const materialsNode =
    materialGroups.length > 0 ? (
      <>
        <div>{t('missionPage.materialNeeded')}</div>
        {materialsGrouping === 'game' ? (
          <ul className="material-needed-list">
            {gameOnlyGroups.map((group) => (
              <li key={group.game}>
                <strong>{gameLabel(group.game)}</strong>:{' '}
                <span style={group.game === campaignGame ? undefined : { color: gameColor(group.game) }}>
                  {group.tiles.map(tileDisplayCode).join(', ')}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="material-needed-list">
            {gameExpansionGroups.map((group) => (
              <li key={group.game}>
                <strong>{gameLabel(group.game)}</strong>
                <ul>
                  {group.expansions.map((exp) => (
                    <li key={exp.expansion}>
                      <strong>{expansionLabel(group.game, exp.expansion)}</strong>:{' '}
                      <span style={group.game === campaignGame ? undefined : { color: gameColor(group.game) }}>
                        {exp.tiles.map(tileDisplayCode).join(', ')}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </>
    ) : (
      <div>
        {t('missionPage.materialNeeded')} <span className="required-materials">{edition}</span>.
      </div>
    );
  const objectivesIntro = t(objectivesOrdered ? 'objectives.introOrdered' : 'objectives.introUnordered');

  // The Mission layout (Mission.arrangement, or derived from the legacy fields): which section sits in which column of
  // the mission page / the extra page, and the map slot. See objectives-and-rules.md "Mission layout (arrangement)".
  const arrangement = resolveArrangement(mission);
  const infoBoxes = mission.infoBoxes ?? [];
  const infoBoxById = new Map<string, InfoBox>(infoBoxes.map((b) => [b.id, b]));
  const resolveBoxes = (refs: readonly `info:${string}`[] | undefined): InfoBox[] =>
    (refs ?? []).map((ref) => infoBoxById.get(infoBoxIdOf(ref))).filter((b): b is InfoBox => b !== undefined);
  const missionBelowBoxes = resolveBoxes(arrangement.mission.below);
  const extraBelowBoxes = resolveBoxes(arrangement.extra.below);
  const missionBelowBand =
    missionBelowBoxes.length > 0 ? (
      <div className="info-band">
        {missionBelowBoxes.map((box) => (
          <InfoBoxView key={box.id} box={box} />
        ))}
      </div>
    ) : null;
  const extraBelowBand =
    extraBelowBoxes.length > 0 ? (
      <div className="info-band">
        {extraBelowBoxes.map((box) => (
          <InfoBoxView key={box.id} box={box} />
        ))}
      </div>
    ) : null;
  // Objective Cards / Notes (numbered by list position). One markup shared by the classic layout and the flow specs so
  // the hidden measure copy has identical heights. `continued` fragments of a split block drop the badge/story (the
  // badge keeps its width invisibly so the effect text stays aligned).
  const objectiveCards = mission.objectiveCards ?? [];
  const notes = mission.notes ?? [];
  const renderNumbered = (card: NumberedCard, n: number, isNote: boolean, text?: string, continued?: boolean) => {
    const effect = text ?? card.text;
    const story = !continued && card.story.trim() ? (
      <div className="card-story"><RichText text={card.story} /></div>
    ) : null;
    const effectNode = effect.trim() ? (
      <div className="card-text" data-flow-text><RichText text={effect} /></div>
    ) : null;
    const tokenUrl = isNote ? null : objectiveCardTokenUrl(n);
    return isNote ? (
      <div className="numbered-cards">
        <div className="numbered-card note">
          <div className="card-body">
            {!continued && <span className="note-number">{t('notes.label', { n })} – </span>}
            {story}
            {story && effectNode ? ' ' : null}
            {effectNode}
          </div>
        </div>
      </div>
    ) : (
      <div className="numbered-cards">
        <div className="numbered-card">
          {tokenUrl ? (
            <img
              className={continued ? 'card-number-img card-number-ghost' : 'card-number-img'}
              src={tokenUrl}
              alt={continued ? '' : `Objective Card ${n}`}
              aria-hidden={continued || undefined}
            />
          ) : (
            <span className={continued ? 'card-number card-number-ghost' : 'card-number'} aria-hidden={continued || undefined}>{n}</span>
          )}
          <div className="card-body">
            {story}
            {effectNode}
          </div>
        </div>
      </div>
    );
  };
  const numberedSection = (list: NumberedCard[], isNote: boolean) =>
    list.length > 0 && (
      <>
        <h2>{t(isNote ? 'notes.title' : 'objectiveCards.title')}</h2>
        {list.map((card, i) => (
          <div key={card.id}>{renderNumbered(card, i + 1, isNote)}</div>
        ))}
      </>
    );

  // Classic markup of each section (one source shared by the classic two-column layout and nothing else: the flow
  // blocks below render the same elements, so the hidden measure copy has identical heights).
  const sectionNatural: Record<MissionSectionId, ReactNode> = {
    objectives: mission.objectives.length > 0 && (
      <>
        <h2>{t('objectives.title')}</h2>
        <div className="objectives">
          {objectivesIntro}
          <ObjectivesListTag>
            {mission.objectives.map((objective) => (
              <li key={objective.id}>
                <RichText text={objective.text} />
              </li>
            ))}
          </ObjectivesListTag>
        </div>
      </>
    ),
    rules: mission.specialRules.length > 0 && (
      <>
        <h2>{t('specialRules.title')}</h2>
        <div className="rules">
          {mission.specialRules.map((rule) => (
            <div className="rule" key={rule.id}>
              {rule.title.trim() && (
                <>
                  <span className="title"><RichText text={withTerminalPeriod(rule.title)} /></span>{' '}
                </>
              )}
              <span className="description">
                <RichText text={rule.description} />
              </span>
            </div>
          ))}
        </div>
      </>
    ),
    cards: numberedSection(objectiveCards, false),
    notes: numberedSection(notes, true),
  };
  const naturalOf = (ids: ArrangementEntry[]) =>
    ids.map((id) => {
      if (isInfoBoxRef(id)) {
        const box = infoBoxById.get(infoBoxIdOf(id));
        return box ? <InfoBoxView key={id} box={box} /> : null;
      }
      return <Fragment key={id}>{sectionNatural[id]}</Fragment>;
    });
  const naturalLeft = (
    <section className="column">
      <h1>{mission.name}</h1>
      <div className={`features difficulty-${mission.difficulty}`}>{featuresLine}</div>
      {authorCredit && (
        <div className="mission-author">
          <strong>{t('missionPage.designAndDevelopment')}</strong> {authorCredit}
        </div>
      )}
      {mission.description && (
        <div className="mission-description">
          <RichText text={mission.description} />
        </div>
      )}
      {materialsNode}
      {naturalOf(arrangement.mission.left)}
    </section>
  );
  const naturalRight = <section className="column">{naturalOf(arrangement.mission.right)}</section>;

  // Flow blocks of one section or info box (empty when it has no content).
  const sectionSpecs = (id: ArrangementEntry): TextBlockSpec[] => {
    if (isInfoBoxRef(id)) {
      const box = infoBoxById.get(infoBoxIdOf(id));
      if (!box) return [];
      return [
        {
          key: `info-${box.id}`,
          render: () => <InfoBoxView box={box} />,
        },
      ];
    }
    const out: TextBlockSpec[] = [];
    if (id === 'objectives' && mission.objectives.length > 0) {
      out.push({
        key: 'objectives-head',
        keepWithNext: true,
        render: () => (
          <>
            <h2>{t('objectives.title')}</h2>
            <div className="objectives">{objectivesIntro}</div>
          </>
        ),
      });
      mission.objectives.forEach((objective, i) =>
        out.push({
          key: `objective-${objective.id}`,
          text: objective.text,
          render: (text) => (
            <div className="objectives">
              {objectivesOrdered ? (
                <ol start={i + 1}>
                  <li data-flow-text><RichText text={text ?? objective.text} /></li>
                </ol>
              ) : (
                <ul>
                  <li data-flow-text><RichText text={text ?? objective.text} /></li>
                </ul>
              )}
            </div>
          ),
        }),
      );
    }
    if (id === 'rules' && mission.specialRules.length > 0) {
      out.push({ key: 'rules-head', keepWithNext: true, render: () => <h2>{t('specialRules.title')}</h2> });
      mission.specialRules.forEach((rule) =>
        out.push({
          key: `rule-${rule.id}`,
          text: rule.description,
          render: (text, continued) => (
            <div className="rules">
              <div className="rule">
                {!continued && rule.title.trim() && (
                  <>
                    <span className="title"><RichText text={withTerminalPeriod(rule.title)} /></span>{' '}
                  </>
                )}
                <span className="description" data-flow-text>
                  <RichText text={text ?? rule.description} />
                </span>
              </div>
            </div>
          ),
        }),
      );
    }
    if (id === 'cards' || id === 'notes') {
      const isNote = id === 'notes';
      const list = isNote ? notes : objectiveCards;
      if (list.length > 0) {
        const prefix = isNote ? 'note' : 'card';
        out.push({
          key: `${prefix}s-head`,
          keepWithNext: true,
          render: () => <h2>{t(isNote ? 'notes.title' : 'objectiveCards.title')}</h2>,
        });
        list.forEach((card, i) =>
          out.push({
            key: `${prefix}-${card.id}`,
            // Only a non-empty effect text is splittable; a story-only card is one unsplittable block.
            ...(card.text.trim() ? { text: card.text } : {}),
            render: (text, continued) => renderNumbered(card, i + 1, isNote, text, continued),
          }),
        );
      }
    }
    return out;
  };
  // Blocks of a list of sections; `minColumn` marks where the FIRST of them must start (1 = the right column).
  const specsFor = (ids: ArrangementEntry[], minColumn: number): TextBlockSpec[] => {
    const flat = ids.flatMap(sectionSpecs);
    if (minColumn > 0 && flat.length > 0) flat[0] = { ...flat[0], minColumn };
    return flat;
  };

  const specs: TextBlockSpec[] = [
    {
      key: 'head',
      render: () => (
        <>
          <h1>{mission.name}</h1>
          <div className={`features difficulty-${mission.difficulty}`}>{featuresLine}</div>
          {authorCredit && (
            <div className="mission-author">
              <strong>{t('missionPage.designAndDevelopment')}</strong> {authorCredit}
            </div>
          )}
        </>
      ),
    },
  ];
  if (mission.description) {
    specs.push({
      key: 'description',
      text: mission.description,
      render: (text) => (
        <div className="mission-description" data-flow-text>
          <RichText text={text ?? mission.description} />
        </div>
      ),
    });
  }
  specs.push({ key: 'materials', render: () => materialsNode });
  specs.push(...specsFor(arrangement.mission.left, 0), ...specsFor(arrangement.mission.right, 1));
  const specKeys = specKeysOf(specs);
  // The extra page: the sections arranged there (and possibly the map).
  const extraSpecs: TextBlockSpec[] = [...specsFor(arrangement.extra.left, 0), ...specsFor(arrangement.extra.right, 1)];

  // Printable height of a page (below the ribbon band, above the bottom
  // margin) and the usable height of one text column on page `k`: continuation
  // pages lose the CONT_HEADER_HEIGHT caption row; 1px of slack against
  // sub-pixel rounding.
  const pageContentHeight = PAGE_PX[pageSize].height - themeMargins.top - themeMargins.bottom;
  const columnCapacity = (pageIndex: number) =>
    pageContentHeight - (pageIndex > 0 ? CONT_HEADER_HEIGHT : 0) - COLUMN_PADDING - 1;
  const textMeasure = useTextFlow(flowMeasureRef, specs, columnCapacity(1));
  const measureValid = textMeasure !== null && textMeasure.specKeys === specKeys;
  const missionBandHeight = measureValid ? textMeasure.bandHeight : 0;
  const hasTiles = mission.map.tiles.length > 0;

  // ---- Map slot (Mission layout) ---------------------------------------------------------------------------------
  // A slot on the extra page needs a map to place: without tiles it behaves as 'auto' (the empty-map placeholder
  // stays on the mission page).
  const mapSlot: MapSlot =
    !hasTiles && (arrangement.map === 'extraBelow' || arrangement.map === 'extraColumn') ? 'auto' : arrangement.map;
  const extraMapKind: 'below' | 'column' | null = mapSlot === 'extraBelow' ? 'below' : mapSlot === 'extraColumn' ? 'column' : null;
  const besideMode = mapSlot === 'missionColumn';
  // One stream: two or more sections in the left list and nothing in the right one (rules follow the objectives, ...)
  // always use the measured flow, so the text continues in the right column instead of leaving it empty.
  const hasContent = (ids: ArrangementEntry[]) => ids.filter((id) => sectionHasContent(mission, id)).length;
  const streamMode = hasContent(arrangement.mission.right) === 0 && hasContent(arrangement.mission.left) >= 2;
  // The text flows only when the classic two-column layout would not fit on a
  // page (or the arrangement is one stream); everything that fits renders exactly as before.
  const flowNeeded = measureValid && (besideMode || streamMode || textMeasure.naturalHeight + missionBandHeight > pageContentHeight + 0.5);

  // ---- The extra page(s): own measure + literal plan (no balancing) -------------------------------------------------
  const extraMeasureRef = useRef<HTMLDivElement>(null);
  const extraCapacity = pageContentHeight - EXTRA_HEADER_HEIGHT - COLUMN_PADDING - 1;
  const extraMeasure = useTextFlow(extraMeasureRef, extraSpecs, extraCapacity);
  const extraSpecKeys = specKeysOf(extraSpecs);
  const extraMeasureValid = extraMeasure !== null && extraMeasure.specKeys === extraSpecKeys;
  const extraBandHeight = extraMeasureValid ? extraMeasure.bandHeight : 0;
  const extraPlan = useMemo(
    () => (extraMeasureValid ? planFlow(extraMeasure.blocks, () => extraCapacity, false, extraBandHeight) : null),
    [extraMeasure, extraMeasureValid, extraCapacity, extraBandHeight],
  );
  const extraLastPage = extraPlan?.pages[extraPlan.pages.length - 1];
  // Room for the map on the LAST extra page: under its columns, or inside its right column.
  const extraRoomBelow = extraPlan
    ? planAvailableHeightWithHeader(extraPlan, pageContentHeight, EXTRA_HEADER_HEIGHT, extraBandHeight)
    : FALLBACK_AVAILABLE_HEIGHT;
  const extraRoomColumn = extraPlan && extraLastPage ? Math.max(0, extraCapacity - extraLastPage.rightHeight - extraBandHeight) : FALLBACK_AVAILABLE_HEIGHT;

  // Everything the map-page decision needs, WITHOUT the hand-tuned parts
  // (overrides, measured gaps / legend extent) that decideMapOwnPage ignores
  // anyway - so it can be evaluated for candidate text plans before anything is
  // rendered.
  const decisionInput = useMemo<LayoutInput>(
    () => ({
      contentWidth,
      availableHeight: 0,
      pageWidth: PAGE_PX[pageSize].width,
      pageHeight: PAGE_PX[pageSize].height,
      pageMargins: firstPageMargins,
      mapNativeWidth: mapSize.width,
      mapNativeHeight: mapSize.height,
      legendEntryCount: effectiveEntryCount,
      legendPosition: baseLegendPosition,
      diagramCols: effectiveDiagramCols,
      diagramRows: effectiveDiagramRows,
      inlineRectNative: diagramEnabled ? inlineTileDiagramRect : null,
      columnGapLeft: null,
      columnGapRight: null,
      edgeSpansNative,
      columnTextRightOfLeft: null,
      columnTextLeftOfRight: null,
      measuredLegendAlong: null,
      overrides: {},
    }),
    [
      contentWidth,
      pageSize,
      firstPageMargins,
      mapSize.width,
      mapSize.height,
      effectiveEntryCount,
      baseLegendPosition,
      effectiveDiagramCols,
      effectiveDiagramRows,
      diagramEnabled,
      inlineTileDiagramRect,
      edgeSpansNative,
    ],
  );
  const hasMapCaption = mapCaptionVisible(mission);
  const mainMapLabel = mission.mapLabel?.trim() || t('maps.mapN', { n: 1 });
  // Inline caption (map shares the page with text) is in flow: budgeted off the height under the text.
  const inlineCaptionH = hasMapCaption ? INLINE_CAPTION_HEIGHT : 0;
  const manualMapLayout = hasManualMapLayout(layoutOverrides);
  // The legend may drop below the map on the map page only when its side is automatic and 'bottom' is legal.
  const legendMayGoBottom = (mission.legendPosition ?? 'auto') === 'auto' && legalSides.includes('bottom');

  // Beside the text the map sits in the right column: its legend side is automatic only when the mission's own
  // setting is, and then `chooseBesideLegendPosition` picks it for the column budget.
  const legendIsAuto = (mission.legendPosition ?? 'auto') === 'auto';
  const besideBudget = (input: LayoutInput, room: number): LayoutInput => ({
    ...input,
    ...besideColumnInput(input, room),
    legendPosition: legendIsAuto
      ? chooseBesideLegendPosition({ ...input, ...besideColumnInput(input, room) }, legalSides, baseLegendPosition)
      : baseLegendPosition,
    measuredLegendAlong: null,
  });

  // The flow plan (null = classic single-page layout): which blocks go in which
  // column of which page, plus where the map goes. See textFlow.ts.
  // Map on the extra page, unless it would not fit there at a usable scale: then it gets a page of its own after it.
  const extraRoom = Math.max(0, (extraMapKind === 'column' ? extraRoomColumn : extraRoomBelow) - inlineCaptionH);
  const extraMapScale = useMemo(
    () =>
      extraMapKind && extraPlan
        ? solveMissionLayout(
            extraMapKind === 'column' ? besideBudget(decisionInput, extraRoom) : { ...decisionInput, availableHeight: extraRoom },
          ).mapScale
        : 1,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [extraMapKind, extraPlan, decisionInput, extraRoom, legendIsAuto, legalSides, baseLegendPosition],
  );
  const extraFallback = extraMapKind !== null && extraMapScale < EXTRA_MAP_MIN_SCALE;
  const mapOnExtra = extraFallback ? null : extraMapKind;
  // The extra page(s) print only when something is on them: a section with content, a wide info box, or the map.
  const extraPages = extraSpecs.length > 0 || extraBelowBoxes.length > 0 || mapOnExtra !== null ? Math.max(1, extraPlan?.pages.length ?? 1) : 0;
  // 'off' for every explicit placement (the user chose where the map goes); 'on' for 'ownPage' and the extra-page fallback.
  const mapOwnPageMode: 'auto' | 'on' | 'off' | undefined =
    mapSlot === 'ownPage' || extraFallback ? 'on' : mapSlot === 'missionBelow' || besideMode || extraMapKind ? 'off' : undefined;

  const flow = useMemo(() => {
    if (!flowNeeded || !textMeasure) return null;
    const args = {
      blocks: textMeasure.blocks,
      capacityOf: columnCapacity,
      pageContentHeight,
      mode: mapOwnPageMode,
      hasMap: hasTiles && !mapOnExtra,
      hasManualLayout: manualMapLayout,
      bandHeight: missionBandHeight,
      mapWantsOwnPage: (availableHeight: number) => {
        const room = Math.max(0, availableHeight - inlineCaptionH);
        return decideMapOwnPage({ ...decisionInput, availableHeight: room }, 'auto', true, false, legendMayGoBottom, hasMapCaption)
          .ownPage;
      },
    };
    return besideMode ? chooseFollowPlan(args) : chooseFlowPlan(args);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowNeeded, besideMode, textMeasure, pageContentHeight, mapOwnPageMode, hasTiles, mapOnExtra, manualMapLayout, missionBandHeight, decisionInput, legendMayGoBottom, hasMapCaption, inlineCaptionH]);
  // True only while the map sits in the right column of the last text page; the flow already decided against an own page.
  const flowMapBeside = !!flow?.mapBeside;
  // The map sits in the right column of the last EXTRA page.
  const extraMapColumn = mapOnExtra === 'column';
  // Legend side of the beside map (budget of the column room under the text).
  const besideLegendPosition = useMemo(
    () =>
      flow?.mapBeside || extraMapColumn
        ? besideBudget(decisionInput, Math.max(0, (extraMapColumn ? extraRoomColumn : (flow?.availableHeight ?? 0)) - inlineCaptionH)).legendPosition
        : baseLegendPosition,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flow, extraMapColumn, extraRoomColumn, decisionInput, inlineCaptionH, legendIsAuto, legalSides, baseLegendPosition],
  );
  const textPages = flow ? flow.plan.pages.length : 1;
  const lastTextIndex = textPages - 1;

  // Sheets of this mission in booklet order: text page(s), the own-page map, the extra page(s) (Mission layout), then
  // one per extra map. (The own-page map follows the extra pages instead when it did not fit on them: extraFallback.)
  // The map host page is the last text page unless the map has its own page or sits on the extra page.
  // Booklet index of the first extra page when the map is hosted there (no own-page map precedes it in that case).
  const extraFirstIndex = firstPageIndex + textPages;
  const lastTextPageLeft = ribbonOnLeft(firstPageIndex + lastTextIndex, ribbonSide);
  // A map hosted on the extra page implies no own-page map before it, so that page index is exact.
  const extraLastPageLeft = ribbonOnLeft(extraFirstIndex + Math.max(0, extraPages - 1), ribbonSide);
  const hostPageLeft = mapOnExtra ? extraLastPageLeft : lastTextPageLeft;
  const hostMargins = useMemo(() => ribbonPageMargins(themeMargins, hostPageLeft), [themeMargins, hostPageLeft]);
  const ownPageIndex = firstPageIndex + textPages + (extraFallback ? extraPages : 0);
  const mapPageLeft = ribbonOnLeft(ownPageIndex, ribbonSide);
  const mapPageMargins = useMemo(() => ribbonPageMargins(themeMargins, mapPageLeft), [themeMargins, mapPageLeft]);

  const extraLastColumnsRef = useRef<HTMLDivElement>(null);
  const extraLastPageRef = useRef<HTMLDivElement>(null);
  const columnGaps = useColumnGaps(mapOnExtra ? extraLastColumnsRef : textPages > 1 ? lastColumnsRef : columnsRef, mapSectionRef);
  const measuredLegendAlong = useMeasuredLegendAlong(
    mapSectionRef,
    flowMapBeside || extraMapColumn ? besideLegendPosition === 'left' || besideLegendPosition === 'right' : legendIsSide,
  );

  const hostHasBand = (mapOnExtra ? extraBelowBoxes.length : missionBelowBoxes.length) > 0;
  const layoutInput = useMemo<LayoutInput>(
    () => ({
      ...decisionInput,
      // In flow mode the room under the text is known from the plan; otherwise
      // it is measured from the live columns (minus any wide info-box band).
      availableHeight: Math.max(
        0,
        (mapOnExtra
          ? mapOnExtra === 'column'
            ? extraRoomColumn
            : extraRoomBelow
          : flow
            ? flow.availableHeight
            : (measuredHeight ?? FALLBACK_AVAILABLE_HEIGHT) - missionBandHeight) - inlineCaptionH,
      ),
      pageMargins: hostMargins,
      mapCaptionClearance: mapCaptionClearance(hasMapCaption, 'inline'),
      // Prevent dragging the map upward into text columns over a full-width info-box band.
      columnGapLeft: hostHasBand ? null : (columnGaps?.left ?? null),
      columnGapRight: hostHasBand ? null : (columnGaps?.right ?? null),
      columnTextRightOfLeft: hostHasBand ? null : (columnGaps?.columnTextRightOfLeft ?? null),
      columnTextLeftOfRight: hostHasBand ? null : (columnGaps?.columnTextLeftOfRight ?? null),
      measuredLegendAlong,
      overrides: layoutOverrides,
    }),
    [decisionInput, flow, mapOnExtra, extraRoomBelow, extraRoomColumn, measuredHeight, missionBandHeight, hostMargins, hostHasBand, columnGaps, measuredLegendAlong, layoutOverrides, inlineCaptionH, hasMapCaption],
  );
  // Map on its own page? (decideMapOwnPage: pure, override-free, so it can't
  // flip with where the map currently renders - see missionLayout.ts and
  // legend-sizing.md "Map on its own page".) When the text flows, the flow
  // plan already made the decision (it needs to know which text plan the map
  // fits under) and is passed in as 'on' / 'off'.
  const ownPageDecision = useMemo(
    () =>
      decideMapOwnPage(
        layoutInput,
        flow ? (flow.ownPage ? 'on' : 'off') : mapOwnPageMode,
        hasTiles,
        manualMapLayout,
        legendMayGoBottom,
        // Several maps: the map page keeps a small map-label caption (no mission title).
        hasMapCaption,
      ),
    [layoutInput, flow, mapOwnPageMode, hasTiles, manualMapLayout, legendMayGoBottom, hasMapCaption],
  );
  const ownPage = ownPageDecision.ownPage;
  // Map at the end of the right column: of the last mission text page, or of the last extra page.
  const mapBesideMission = flowMapBeside && !ownPage && !mapOnExtra;
  const mapBeside = mapBesideMission || extraMapColumn;
  useEffect(() => {
    onPagination?.(missionId, { ownPage, textPages, appendixPages: extraPages });
  }, [onPagination, missionId, ownPage, textPages, extraPages]);
  // On the map page an automatic legend side may move to the bottom so the map can use the full page width.
  const legendPosition =
    ownPage && ownPageDecision.ownLegendPosition
      ? ownPageDecision.ownLegendPosition
      : mapBeside
        ? besideLegendPosition
        : baseLegendPosition;
  // On the map page there are no text columns, so the whole printable box
  // below the title header is the budget and the column-gap drag room is gone.
  const activeLayoutInput = useMemo<LayoutInput>(
    () =>
      ownPage
        ? {
            ...layoutInput,
            availableHeight: ownPageDecision.ownAvailableHeight,
            pageMargins: mapPageMargins,
            mapCaptionClearance: mapCaptionClearance(hasMapCaption, 'page'),
            legendPosition,
            measuredLegendAlong: ownPageDecision.ownLegendPosition ? null : layoutInput.measuredLegendAlong,
            columnGapLeft: null,
            columnGapRight: null,
            columnTextRightOfLeft: null,
            columnTextLeftOfRight: null,
          }
        : mapBeside
          ? {
              // Right-column budget (besideColumnInput); layoutInput.availableHeight is already the room under the
              // column text minus the inline caption. Free placement keeps the page-relative margin box.
              ...layoutInput,
              ...besideColumnInput(layoutInput, layoutInput.availableHeight),
              legendPosition,
              measuredLegendAlong: legendPosition !== baseLegendPosition ? null : layoutInput.measuredLegendAlong,
            }
          : layoutInput,
    [ownPage, mapBeside, ownPageDecision.ownAvailableHeight, ownPageDecision.ownLegendPosition, legendPosition, baseLegendPosition, layoutInput, mapPageMargins, hasMapCaption],
  );
  const layout = useMemo(() => solveMissionLayout(activeLayoutInput), [activeLayoutInput]);
  const hasLegend = effectiveEntryCount > 0;
  const hasDiagram = layout.diagramPlacement !== 'none';

  const { mapResizeHandle, mapMoveHandle, legendEditHandles, onDiagramMovePointerDown, dropZoneOverlay } =
    useMissionLayoutEditor({
      missionId,
      // The page the map actually sits on: its own page, else the last text page.
      pageRef: ownPage ? mapPageRef : mapOnExtra ? extraLastPageRef : textPages > 1 ? lastTextPageRef : pageRef,
      layout,
      layoutInput: activeLayoutInput,
      legendPosition,
      hasLegend,
      hasDiagram,
      legalSides,
      mapId: null,
    });

  // Add-mode/selection is shared app-wide (one sidebar section, not one
  // per mission page) - see DecorationSections.tsx. Placement/selection per
  // page lives in PageDecorations.tsx.
  const addMode = useCampaignStore((s) => s.addMode);
  const extraMapIdsKey = extraMaps.map((f) => f.id).join('|');
  const existingPages = useMemo(
    () => existingDecorationPages({ textPages, ownPage, extraMapIds: extraMapIdsKey ? extraMapIdsKey.split('|') : [], cardsPages: extraPages }),
    [textPages, ownPage, extraMapIdsKey, extraPages],
  );
  const pageClickFor = usePageDecorationClickFor(missionId);
  // One ref per page so each page's selection handles measure against it.
  const textPageRefs = useRef<Record<number, RefObject<HTMLDivElement | null>>>({});
  const textPageRef = (k: number) => (textPageRefs.current[k] ??= createRef<HTMLDivElement>());

  function handleMapClick(e: MouseEvent<HTMLDivElement>) {
    if (addMode) return;
    e.stopPropagation();
    onEditMap(missionId);
  }

  const captionBelow = mapCaptionBelow(hasLegend, legendPosition, layout.legendPlacement);
  const mapCaptionNode = hasMapCaption ? <MapCaption label={mainMapLabel} variant={ownPage ? 'page' : 'inline'} /> : undefined;
  // The map itself (plus the 'beside' diagram row); the attached legend is added by MapLegendBlock.
  const mapNode = (
    <>
      {layout.diagramPlacement === 'beside' ? (
        <div className="map-row">
          <MapDiagramView
            map={mission.map}
            onClick={handleMapClick}
            inlineTileDiagramRect={null}
            displayScale={layout.mapScale}
            resizeHandle={mapResizeHandle}
            moveHandle={mapMoveHandle}
            campaignGame={campaignGame}
            caption={mapCaptionNode}
          />
          <TileDiagramView
            tiles={mission.map.tiles}
            campaignGame={campaignGame}
            onMovePointerDown={onDiagramMovePointerDown}
          />
        </div>
      ) : (
        <MapDiagramView
          map={mission.map}
          onClick={handleMapClick}
          inlineTileDiagramRect={layout.inlineRect}
          displayScale={layout.mapScale}
          resizeHandle={mapResizeHandle}
          moveHandle={mapMoveHandle}
          onDiagramMovePointerDown={layout.diagramPlacement === 'inline' ? onDiagramMovePointerDown : undefined}
          campaignGame={campaignGame}
          caption={mapCaptionNode}
        />
      )}
    </>
  );
  const blockProps = { layout, legendPosition, hasLegend, map: mission.map, mapNode, legendEditHandles };

  // The map section (diagram above + map/legend), rendered either under the
  // text columns on the mission page or alone on the map page.
  const mapSection = (
    <div className={mapBeside ? 'mission-map-section beside' : 'mission-map-section'} ref={mapSectionRef}>
      {layout.diagramPlacement === 'above' && (
        <TileDiagramView
          tiles={mission.map.tiles}
          campaignGame={campaignGame}
          onMovePointerDown={onDiagramMovePointerDown}
        />
      )}
      {/* The caption's room sits on its side of the map: above (after the diagram) or, with an attached top legend, below. */}
      {hasMapCaption && !captionBelow && <MapCaptionSpacer variant={ownPage ? 'page' : 'inline'} />}
      {/* In-flow whenever layout.mapPlacement is 'flow'; the 'free' counterpart is in mapPageExtras. */}
      <MapLegendBlock
        placement="flow"
        {...blockProps}
        flowStyle={{ marginLeft: layout.mapOffsetX, marginRight: 'auto', marginTop: 10 + layout.mapOffsetY }}
      />
      {hasMapCaption && captionBelow && <MapCaptionSpacer variant={ownPage ? 'page' : 'inline'} />}
    </div>
  );

  // Free-placed map/diagram blocks and the editor's drop zones are
  // page-relative, so they follow the map to whichever page it is on.
  const mapPageExtras = (
    <>
      {dropZoneOverlay}

      {/* The map(+legend) block dragged fully free of the
            .mission-map-section flow (layout.mapPlacement === 'free', see
            missionLayout.ts) - mirrors .tile-diagram-free below exactly:
            positioned page-relative via inline left/top (clamped to the
            page's own printable margin box, not raw PAGE_PX - see
            missionLayout.ts's marginBox), a sibling of <main> instead of a
            child of .mission-map-section. Real printed content (prints),
            unlike the drag handles inside it - only those carry .no-print.
            .map-and-legend itself keeps rendering unconditionally inside
            EXACTLY ONE of the two branches (flow above, free here) - never
            both, and never neither, since layout.mapPlacement is always
            exactly one of 'flow'/'free'. */}
      <MapLegendBlock placement="free" {...blockProps} />
      <FreeLegend layout={layout} hasLegend={hasLegend} map={mission.map} legendEditHandles={legendEditHandles} />

      {layout.diagramPlacement === 'free' && layout.diagramPosition && (
        <div
          className="tile-diagram-free"
          style={{
            left: layout.diagramPosition.x,
            top: layout.diagramPosition.y,
          }}
        >
          <TileDiagramView
            tiles={mission.map.tiles}
            campaignGame={campaignGame}
            onMovePointerDown={onDiagramMovePointerDown}
          />
        </div>
      )}
    </>
  );

  // Blocks of one flowed column (flow mode only; the classic layout renders naturalLeft/Right).
  function renderFlowColumn(indices: number[]) {
    if (!textMeasure) return null;
    return indices.map((i) => {
      const block = textMeasure.blocks[i];
      return (
        <FlowBlockView key={block.key} spec={specs[block.specIndex]} text={block.text} continued={block.fragment > 0} />
      );
    });
  }
  function renderFlowColumns(page: FlowPage, withMap = false) {
    return (
      <>
        <section className="column">{renderFlowColumn(page.left)}</section>
        <section className="column">
          {renderFlowColumn(page.right)}
          {withMap && mapSection}
        </section>
      </>
    );
  }
  const firstFlowPage = flow?.plan.pages[0] ?? null;
  // Map section + free blocks sit on the first page unless the text continues
  // on later pages (then on the last one) or the map has a page of its own.
  const mapOnFirstPage = !ownPage && !mapOnExtra && textPages === 1;

  // Booklet indexes of the sheets after the text pages: [own-page map] [extra pages] [own-page map after them] [extra maps].
  const extraStartIndex = firstPageIndex + textPages + (ownPage && !extraFallback ? 1 : 0);
  const extraMapsIndex = firstPageIndex + textPages + (ownPage ? 1 : 0) + extraPages;
  const mapSheet = (
    <div className="mission-page-row" data-mission-id={missionId} data-map-page="true">
      <Page
        ref={mapPageRef}
        size={pageSize}
        className={addMode ? 'stain-add-mode' : undefined}
        ribbonLeft={mapPageLeft}
        onClick={pageClickFor(MAP_PAGE_KEY)}
      >
        <main>
          {mapSection}
        </main>
        {mapPageExtras}
        <PageDecorations mission={mission} pageKey={MAP_PAGE_KEY} existingPages={existingPages} pageRef={mapPageRef} />
        <SideStrip docType={docType} edition={ribbonEdition} left={mapPageLeft} pageIndex={ownPageIndex} />
      </Page>
    </div>
  );

  return (
    <>
      <div className="mission-page-row" data-mission-id={missionId}>
        <Page
          ref={pageRef}
          size={pageSize}
          className={addMode ? 'stain-add-mode' : undefined}
          ribbonLeft={textPageLeft}
          onClick={pageClickFor(FIRST_PAGE)}
        >
          {/* Hidden copy of the text, laid out at the real column width, that
              useTextFlow measures (classic two-column height + one wrapper per
              block). visibility:hidden keeps it laid out in print too. */}
          <div className="flow-measure" ref={flowMeasureRef} aria-hidden="true">
            <main>
              <div className="mission-columns" data-flow-natural>
                {naturalLeft}
                {naturalRight}
              </div>
              <div className="mission-columns" data-flow-stack>
                <section className="column">
                  {specs.map((spec) => (
                    <FlowBlockView key={spec.key} spec={spec} />
                  ))}
                </section>
                <section className="column" />
              </div>
              {missionBelowBand && (
                <div className="flow-band-wrap" data-flow-band>
                  {missionBelowBand}
                </div>
              )}
            </main>
          </div>

          <main>
            <div className="mission-columns" ref={columnsRef} data-text-flow={flow ? 'true' : undefined}>
              {firstFlowPage ? (
                renderFlowColumns(firstFlowPage, mapBesideMission && textPages === 1)
              ) : (
                <>
                  {naturalLeft}
                  {naturalRight}
                </>
              )}
            </div>

            {textPages === 1 && missionBelowBand}
            {mapOnFirstPage && !mapBesideMission && mapSection}
          </main>

          {mapOnFirstPage && mapPageExtras}

          <PageDecorations mission={mission} pageKey={FIRST_PAGE} existingPages={existingPages} pageRef={pageRef} />

          {/* Ribbon uses ribbonEdition, NOT edition - `edition` stays reserved
            for the "Material needed: ..." fallback line above, which must
            keep showing the real game name regardless of any ribbon
            override. Don't "simplify" this back to one shared prop. */}
          <SideStrip docType={docType} edition={ribbonEdition} left={textPageLeft} pageIndex={firstPageIndex} />
        </Page>
      </div>
      {/* Continuation pages: the text flowed past the first page (textFlow.ts).
          Same page frame and ribbon; a small caption instead of the title block. */}
      {flow?.plan.pages.slice(1).map((page, j) => {
        const k = j + 1;
        const isLast = k === lastTextIndex;
        const pageLeft = ribbonOnLeft(firstPageIndex + k, ribbonSide);
        return (
          <div className="mission-page-row" data-mission-id={missionId} data-text-page={k} key={`text-page-${k}`}>
            <Page
              ref={isLast ? lastTextPageRef : textPageRef(k)}
              size={pageSize}
              className={addMode ? 'stain-add-mode' : undefined}
              ribbonLeft={pageLeft}
              onClick={pageClickFor(textPageKey(k))}
            >
              <main>
                <div className="map-page-header text-cont-header">
                  {t('missionPage.continued', { name: mission.name })}
                </div>
                <div className="mission-columns" ref={isLast ? lastColumnsRef : undefined}>
                  {renderFlowColumns(page, isLast && mapBesideMission)}
                </div>
                {isLast && missionBelowBand}
                {isLast && !ownPage && !mapOnExtra && !mapBesideMission && mapSection}
              </main>
              {isLast && !ownPage && !mapOnExtra && mapPageExtras}
              <PageDecorations
                mission={mission}
                pageKey={textPageKey(k)}
                existingPages={existingPages}
                pageRef={isLast ? lastTextPageRef : textPageRef(k)}
              />
              <SideStrip docType={docType} edition={ribbonEdition} left={pageLeft} pageIndex={firstPageIndex + k} />
            </Page>
          </div>
        );
      })}
      {ownPage && !extraFallback && mapSheet}
      {extraPages > 0 && (
        <ExtraPages
          mission={mission}
          specs={extraSpecs}
          measure={extraMeasure}
          plan={extraPlan}
          measureRef={extraMeasureRef}
          count={extraPages}
          pageSize={pageSize}
          docType={docType}
          ribbonEdition={ribbonEdition}
          firstPageIndex={extraStartIndex}
          ribbonSide={ribbonSide}
          existingPages={existingPages}
          lastPageRef={extraLastPageRef}
          lastColumnsRef={extraLastColumnsRef}
          mapBelow={mapOnExtra === 'below' ? mapSection : null}
          mapColumn={mapOnExtra === 'column' ? mapSection : null}
          mapExtras={mapOnExtra ? mapPageExtras : null}
          belowBand={extraBelowBand}
        />
      )}
      {ownPage && extraFallback && mapSheet}
      {extraMaps.map((extra, i) => (
        <ExtraMapPage
          key={extra.id}
          mission={mission}
          extra={extra}
          pageSize={pageSize}
          docType={docType}
          ribbonEdition={ribbonEdition}
          campaignGame={campaignGame}
          ribbonLeft={ribbonOnLeft(extraMapsIndex + i, ribbonSide)}
          pageIndex={extraMapsIndex + i}
          onEditMap={onEditMap}
        />
      ))}
    </>
  );
}

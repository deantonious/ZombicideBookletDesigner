import { nonEmptySectors } from '../map/sectorGeometry';
import { createRef, useEffect, useMemo, useRef, type MouseEvent, type RefObject } from 'react';
import { Page } from './Page';
import { RichText } from './richText';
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
import { CONT_HEADER_HEIGHT, COLUMN_PADDING, chooseFlowPlan, chooseFollowPlan, type FlowPage } from './textFlow';
import { FlowBlockView, useTextFlow, type TextBlockSpec } from './useTextFlow';
import { getEditionTheme } from '../../data/editionThemes';
import { useAvailableMapSectionHeight } from './useAvailableMapSectionHeight';
import { useColumnGaps } from './useColumnGaps';
import { useMeasuredLegendAlong } from './useMeasuredLegendAlong';
import { useMissionLayoutEditor } from './MissionLayoutEditor';
import { ExtraMapPage } from './ExtraMapPage';
import { mapCaptionVisible, mapLegendEnabled, missionExtraMaps } from '../../data/extraMaps';
import { MapCaption, MapCaptionSpacer, mapCaptionBelow, mapCaptionClearance } from './MapCaption';
import { useCampaignStore } from '../../store/campaignStore';
import { useCampaignSetting } from '../../store/campaignSettingsHooks';
import { useTranslation } from '../../i18n/LocaleContext';
import { withTerminalPeriod } from '../../utils/text';
import type { Difficulty, Mission, PageSize, RibbonSide } from '../../data/types';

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

export function MissionPage({
  mission,
  pageSize,
  docType,
  edition,
  ribbonEdition,
  campaignGame,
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
  // Ribbon side (ribbonSide.ts): booklet page index of this mission's first
  // sheet, the campaign's ribbon setting, and a callback reporting how many
  // sheets the mission's text takes and whether the main map moved to its own
  // page (BookletPreview needs both to number the following missions' pages).
  firstPageIndex?: number;
  ribbonSide?: RibbonSide;
  onPagination?: (missionId: string, pagination: { ownPage: boolean; textPages: number }) => void;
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

  const naturalLeft = (
    <section className="column">
      <h1>{mission.name}</h1>
      <div className={`features difficulty-${mission.difficulty}`}>{featuresLine}</div>
      {mission.description && (
        <div className="mission-description">
          <RichText text={mission.description} />
        </div>
      )}
      {materialsNode}

      {mission.objectives.length > 0 && (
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
      )}
    </section>
  );
  const naturalRight = (
    <section className="column">
      {mission.specialRules.length > 0 && (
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
      )}
    </section>
  );

  const specs: TextBlockSpec[] = [
    {
      key: 'head',
      render: () => (
        <>
          <h1>{mission.name}</h1>
          <div className={`features difficulty-${mission.difficulty}`}>{featuresLine}</div>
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
  if (mission.objectives.length > 0) {
    specs.push({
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
      specs.push({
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
  if (mission.specialRules.length > 0) {
    specs.push({ key: 'rules-head', keepWithNext: true, render: () => <h2>{t('specialRules.title')}</h2> });
    mission.specialRules.forEach((rule) =>
      specs.push({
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
  const specKeys = specs.map((spec) => spec.key).join('|');

  // Printable height of a page (below the ribbon band, above the bottom
  // margin) and the usable height of one text column on page `k`: continuation
  // pages lose the CONT_HEADER_HEIGHT caption row; 1px of slack against
  // sub-pixel rounding.
  const pageContentHeight = PAGE_PX[pageSize].height - themeMargins.top - themeMargins.bottom;
  const columnCapacity = (pageIndex: number) =>
    pageContentHeight - (pageIndex > 0 ? CONT_HEADER_HEIGHT : 0) - COLUMN_PADDING - 1;
  const textMeasure = useTextFlow(flowMeasureRef, specs, columnCapacity(1));
  const measureValid = textMeasure !== null && textMeasure.specKeys === specKeys;
  // The text flows only when the classic two-column layout would not fit on a
  // page; everything that fits renders exactly as before.
  // Rules placement (Mission.rulesLayout, objectives-and-rules.md): only 'followObjectivesMapBeside' differs; anything
  // else (absent, a legacy 'followObjectives', an unknown string) is the classic 'nextColumn'.
  const besideMode = mission.rulesLayout === 'followObjectivesMapBeside';
  const flowNeeded = measureValid && (besideMode || textMeasure.naturalHeight > pageContentHeight + 0.5);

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
  const mapOwnPageMode = layoutOverrides.mapOwnPage;
  const hasMapCaption = mapCaptionVisible(mission);
  const mainMapLabel = mission.mapLabel?.trim() || t('maps.mapN', { n: 1 });
  // Inline caption (map shares the page with text) is in flow: budgeted off the height under the text.
  const inlineCaptionH = hasMapCaption ? INLINE_CAPTION_HEIGHT : 0;
  const hasTiles = mission.map.tiles.length > 0;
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
  const flow = useMemo(() => {
    if (!flowNeeded || !textMeasure) return null;
    const args = {
      blocks: textMeasure.blocks,
      capacityOf: columnCapacity,
      pageContentHeight,
      mode: mapOwnPageMode,
      hasMap: hasTiles,
      hasManualLayout: manualMapLayout,
      mapWantsOwnPage: (availableHeight: number) => {
        const room = Math.max(0, availableHeight - inlineCaptionH);
        if (!besideMode) {
          return decideMapOwnPage({ ...decisionInput, availableHeight: room }, 'auto', true, false, legendMayGoBottom, hasMapCaption)
            .ownPage;
        }
        // Only the beside (singleScale) solve sees the column budget; the own-page solve keeps the full width.
        const budget = besideBudget(decisionInput, room);
        return decideMapOwnPage(decisionInput, 'auto', true, false, legendMayGoBottom, hasMapCaption, {
          contentWidth: budget.contentWidth,
          availableHeight: budget.availableHeight,
          legendPosition: budget.legendPosition,
        }).ownPage;
      },
    };
    return besideMode ? chooseFollowPlan(args) : chooseFlowPlan(args);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowNeeded, besideMode, textMeasure, pageContentHeight, mapOwnPageMode, hasTiles, manualMapLayout, decisionInput, legendMayGoBottom, hasMapCaption, inlineCaptionH, legendIsAuto, legalSides, baseLegendPosition]);
  // True only while the map sits in the right column of the last text page; the flow already decided against an own page.
  const flowMapBeside = !!flow?.mapBeside;
  // Legend side of the beside map (budget of the column room under the text).
  const besideLegendPosition = useMemo(
    () => (flow?.mapBeside ? besideBudget(decisionInput, Math.max(0, flow.availableHeight - inlineCaptionH)).legendPosition : baseLegendPosition),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flow, decisionInput, inlineCaptionH, legendIsAuto, legalSides, baseLegendPosition],
  );
  const textPages = flow ? flow.plan.pages.length : 1;
  const lastTextIndex = textPages - 1;

  // Sheets of this mission in booklet order: text page(s), the own-page map,
  // then one per extra map. The map host page is the last text page unless the
  // map has its own page.
  const lastTextPageLeft = ribbonOnLeft(firstPageIndex + lastTextIndex, ribbonSide);
  const hostMargins = useMemo(() => ribbonPageMargins(themeMargins, lastTextPageLeft), [themeMargins, lastTextPageLeft]);
  const mapPageLeft = ribbonOnLeft(firstPageIndex + textPages, ribbonSide);
  const mapPageMargins = useMemo(() => ribbonPageMargins(themeMargins, mapPageLeft), [themeMargins, mapPageLeft]);

  const columnGaps = useColumnGaps(textPages > 1 ? lastColumnsRef : columnsRef, mapSectionRef);
  const measuredLegendAlong = useMeasuredLegendAlong(
    mapSectionRef,
    flowMapBeside ? besideLegendPosition === 'left' || besideLegendPosition === 'right' : legendIsSide,
  );

  const layoutInput = useMemo<LayoutInput>(
    () => ({
      ...decisionInput,
      // In flow mode the room under the text is known from the plan; otherwise
      // it is measured from the live columns.
      availableHeight: Math.max(0, (flow ? flow.availableHeight : (measuredHeight ?? FALLBACK_AVAILABLE_HEIGHT)) - inlineCaptionH),
      pageMargins: hostMargins,
      mapCaptionClearance: mapCaptionClearance(hasMapCaption, 'inline'),
      columnGapLeft: columnGaps?.left ?? null,
      columnGapRight: columnGaps?.right ?? null,
      columnTextRightOfLeft: columnGaps?.columnTextRightOfLeft ?? null,
      columnTextLeftOfRight: columnGaps?.columnTextLeftOfRight ?? null,
      measuredLegendAlong,
      overrides: layoutOverrides,
    }),
    [decisionInput, flow, measuredHeight, hostMargins, columnGaps, measuredLegendAlong, layoutOverrides, inlineCaptionH, hasMapCaption],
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
  const mapBeside = flowMapBeside && !ownPage;
  useEffect(() => {
    onPagination?.(missionId, { ownPage, textPages });
  }, [onPagination, missionId, ownPage, textPages]);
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
      pageRef: ownPage ? mapPageRef : textPages > 1 ? lastTextPageRef : pageRef,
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
    () => existingDecorationPages({ textPages, ownPage, extraMapIds: extraMapIdsKey ? extraMapIdsKey.split('|') : [] }),
    [textPages, ownPage, extraMapIdsKey],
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
  const mapOnFirstPage = !ownPage && textPages === 1;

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
            </main>
          </div>

          <main>
            <div className="mission-columns" ref={columnsRef} data-text-flow={flow ? 'true' : undefined}>
              {firstFlowPage ? (
                renderFlowColumns(firstFlowPage, mapBeside && textPages === 1)
              ) : (
                <>
                  {naturalLeft}
                  {naturalRight}
                </>
              )}
            </div>

            {mapOnFirstPage && !mapBeside && mapSection}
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
                  {renderFlowColumns(page, isLast && mapBeside)}
                </div>
                {isLast && !ownPage && !mapBeside && mapSection}
              </main>
              {isLast && !ownPage && mapPageExtras}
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
      {ownPage && (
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
            <SideStrip docType={docType} edition={ribbonEdition} left={mapPageLeft} pageIndex={firstPageIndex + textPages} />
          </Page>
        </div>
      )}
      {extraMaps.map((extra, i) => (
        <ExtraMapPage
          key={extra.id}
          mission={mission}
          extra={extra}
          pageSize={pageSize}
          docType={docType}
          ribbonEdition={ribbonEdition}
          campaignGame={campaignGame}
          ribbonLeft={ribbonOnLeft(firstPageIndex + textPages + (ownPage ? 1 : 0) + i, ribbonSide)}
          pageIndex={firstPageIndex + textPages + (ownPage ? 1 : 0) + i}
          onEditMap={onEditMap}
        />
      ))}
    </>
  );
}

import { nonEmptySectors } from '../map/sectorGeometry';
import { useMemo, useRef, useState, type MouseEvent } from 'react';
import { Page } from './Page';
import { SideStrip } from './SideStrip';
import { TileDiagramView } from './TileDiagramView';
import { MapDiagramView } from './MapDiagramView';
import { TokenLegendBox } from './TokenLegendBox';
import { BloodStainOverlay } from './BloodStainOverlay';
import { StainSelectionHandles } from './StainSelectionHandles';
import { ArtworkOverlay } from './ArtworkOverlay';
import { ArtworkSelectionHandles } from './ArtworkSelectionHandles';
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
import { PAGE_PX, PAGE_WIDTH_CM_PX, solveMissionLayout, type LayoutInput } from './missionLayout';
import { getEditionTheme } from '../../data/editionThemes';
import { useAvailableMapSectionHeight } from './useAvailableMapSectionHeight';
import { useColumnGaps } from './useColumnGaps';
import { useMeasuredLegendAlong } from './useMeasuredLegendAlong';
import { useMissionLayoutEditor } from './MissionLayoutEditor';
import { useCampaignStore } from '../../store/campaignStore';
import { useAppSettingsStore } from '../../store/appSettingsStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { withTerminalPeriod } from '../../utils/text';
import type { Difficulty, Mission, PageSize } from '../../data/types';

const DIFFICULTY_KEY: Record<Difficulty, string> = {
  easy: 'mission.difficultyEasy',
  medium: 'mission.difficultyMedium',
  hard: 'mission.difficultyHard',
};

// .mission-map-section's own 10px x2 side padding (print.css) - the second
// term contentWidthFor subtracts, after the theme's own left/right page
// margins.
const SECTION_SIDE_PADDING = 20;

// Horizontal space the map-and-legend row must fit into: the actual CSS
// content box of `.mission-map-section` (`.map-and-legend`'s own
// `margin: 0 auto` centers the row *within that box*, not within `main` or
// the page) - page CSS width minus `main`'s own left/right padding (the
// active EditionTheme's `pageMargins`, NOT a hardcoded per-PageSize table
// any more - see editionThemes.ts/side-strip-ribbon.md) minus
// `.mission-map-section`'s own 20px combined side padding.
//
// This used to be a hand-computed literal table (622/702), derived from the
// SAME arithmetic below but with the pre-theme hardcoded 90/60px margins
// baked in by hand:
//   A4: 793.7 - 150 - 20 = 623.7 -> 622
//   Zombicide: 872.9 - 150 - 20 = 702.9 -> 702
// Deriving it from the theme's own `pageMargins` instead (rather than
// hardcoding a second copy of 90/60 here) is what lets a future theme with
// a differently-sized ribbon change this budget without a matching code
// edit in this file - `pageMargins` is the one source of truth, not two
// that could silently drift apart. PAGE_WIDTH_CM_PX (missionLayout.ts) is
// the *fractional* cm-to-px page width, not the already-rounded PAGE_PX -
// flooring an already-rounded value would silently lose up to ~1px of the
// conservative slack this constant has always relied on (a row wider than
// its own container silently breaks `margin: 0 auto` centering, pinning the
// row to the left edge and overhanging the right - previously measured as
// leaving only ~9px next to the .side-strip ribbon instead of the required
// >=15px clearance). A4's derived value comes out 1px larger than the old
// hand-tuned 622 (623) - the old worked example above already carried
// ~1px of undocumented extra slack beyond a plain floor of the fractional
// width; re-verified this still clears the ribbon by a comfortable margin
// (still well past the 15px minimum) for both page sizes, so the 1px shift
// is harmless. Zombicide's derived value (702) matches the old literal
// exactly.
function contentWidthFor(pageSize: PageSize, pageMargins: { left: number; right: number }): number {
  return Math.floor(PAGE_WIDTH_CM_PX[pageSize] - pageMargins.left - pageMargins.right - SECTION_SIDE_PADDING);
}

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
  onEditMap: (missionId: string) => void;
}) {
  const { t } = useTranslation();
  const missionId = mission.id;
  const survivorKey = mission.survivors > 1 ? 'missionPage.survivors' : 'missionPage.survivor';
  const requiredTiles = requiredTileNames(mission.map.tiles);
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
      const location = gameAndExpansionForTile(tileName) ?? { game: campaignGame, expansion: 'base' };
      const key = `${location.game}::${location.expansion}`;
      let group = groupsByKey.get(key);
      if (!group) {
        group = { game: location.game, expansion: location.expansion, tiles: [] };
        groupsByKey.set(key, group);
        materialGroups.push(group);
      }
      group.tiles.push(tileName);
    }
  }

  // Global (non-campaign) UI preference - see appSettingsStore.ts. 'game'
  // mode collapses the above (game, expansion) grouping down to one flat
  // bullet per game, merging all of a game's expansions' tiles together.
  // 'expansion' mode keeps the per-expansion breakdown but nests it as a
  // 2nd-level bullet list under each game's own 1st-level bullet, instead
  // of repeating the game name on a flat bullet per (game, expansion) pair.
  // Both are derived from materialGroups rather than restructuring the loop
  // above.
  const materialsGrouping = useAppSettingsStore((s) => s.materialsGrouping);
  const gameOnlyGroups: { game: string; tiles: string[] }[] = Array.from(
    materialGroups
      .reduce((acc, g) => {
        const entry = acc.get(g.game) ?? { game: g.game, tiles: [] as string[] };
        entry.tiles.push(...g.tiles);
        acc.set(g.game, entry);
        return acc;
      }, new Map<string, { game: string; tiles: string[] }>())
      .values(),
  );
  const gameExpansionGroups: { game: string; expansions: { expansion: string; tiles: string[] }[] }[] = Array.from(
    materialGroups
      .reduce((acc, g) => {
        const entry = acc.get(g.game) ?? { game: g.game, expansions: [] as { expansion: string; tiles: string[] }[] };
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
  const legendPosition = resolveLegendPosition(mission.legendPosition, mission.map.tiles);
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
  const artworks = mission.artworks ?? [];
  const layoutOverrides = mission.layout ?? {};

  const columnsRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const mapSectionRef = useRef<HTMLDivElement>(null);
  const measuredHeight = useAvailableMapSectionHeight(pageRef, columnsRef, pageSize);
  const columnGaps = useColumnGaps(columnsRef, mapSectionRef);
  const legendIsSide = legendPosition === 'left' || legendPosition === 'right';
  const measuredLegendAlong = useMeasuredLegendAlong(mapSectionRef, legendIsSide);

  // Distinct token kinds plus one entry per non-empty sector (TokenLegendBox
  // appends a chip item for each) - the solver only consumes the count.
  const entryCount = useMemo(
    () => new Set(mission.map.tokens.map((token) => token.tokenName)).size + nonEmptySectors(mission.map.sectors).length,
    [mission.map.tokens, mission.map.sectors],
  );
  // A manually disabled legend (LegendEnabledToggle) reclaims its space in
  // the map-sizing math too, not just its own rendering - the solver
  // decides whether to allocate room for a legend purely from
  // legendEntryCount (see missionLayout.ts's own `hasLegend`), so zeroing
  // it out here is what lets the map grow into the freed space instead of
  // still leaving a gap for a legend that no longer renders.
  const effectiveEntryCount = (mission.legendEnabled ?? true) ? entryCount : 0;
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
  const pageMargins = useMemo(() => getEditionTheme(campaignGame).pageMargins, [campaignGame]);
  const contentWidth = useMemo(() => contentWidthFor(pageSize, pageMargins), [pageSize, pageMargins]);

  const layoutInput = useMemo<LayoutInput>(
    () => ({
      contentWidth,
      availableHeight: measuredHeight ?? FALLBACK_AVAILABLE_HEIGHT,
      pageWidth: PAGE_PX[pageSize].width,
      pageHeight: PAGE_PX[pageSize].height,
      pageMargins,
      mapNativeWidth: mapSize.width,
      mapNativeHeight: mapSize.height,
      legendEntryCount: effectiveEntryCount,
      legendPosition,
      diagramCols: effectiveDiagramCols,
      diagramRows: effectiveDiagramRows,
      inlineRectNative: diagramEnabled ? inlineTileDiagramRect : null,
      columnGapLeft: columnGaps?.left ?? null,
      columnGapRight: columnGaps?.right ?? null,
      edgeSpansNative,
      columnTextRightOfLeft: columnGaps?.columnTextRightOfLeft ?? null,
      columnTextLeftOfRight: columnGaps?.columnTextLeftOfRight ?? null,
      measuredLegendAlong,
      overrides: layoutOverrides,
    }),
    [
      contentWidth,
      pageSize,
      pageMargins,
      measuredHeight,
      mapSize.width,
      mapSize.height,
      effectiveEntryCount,
      legendPosition,
      effectiveDiagramCols,
      effectiveDiagramRows,
      diagramEnabled,
      inlineTileDiagramRect,
      columnGaps,
      edgeSpansNative,
      measuredLegendAlong,
      layoutOverrides,
    ],
  );
  const layout = useMemo(() => solveMissionLayout(layoutInput), [layoutInput]);
  const hasLegend = effectiveEntryCount > 0;
  const hasDiagram = layout.diagramPlacement !== 'none';

  const { mapResizeHandle, mapMoveHandle, legendEditHandles, onDiagramMovePointerDown, dropZoneOverlay } = useMissionLayoutEditor({
    missionId,
    pageRef,
    layout,
    layoutInput,
    legendPosition,
    hasLegend,
    hasDiagram,
    legalSides,
  });

  // Add-mode/selection is shared app-wide (one floating toolbar, not one
  // per mission page) - see FloatingToolbars.tsx.
  const addMode = useCampaignStore((s) => s.addMode);
  const setAddMode = useCampaignStore((s) => s.setAddMode);
  const stainType = useCampaignStore((s) => s.stainType);
  const artworkSource = useCampaignStore((s) => s.artworkSource);
  const selectedStain = useCampaignStore((s) => s.selectedStain);
  const selectedArtwork = useCampaignStore((s) => s.selectedArtwork);
  const selectStain = useCampaignStore((s) => s.selectStain);
  const selectArtwork = useCampaignStore((s) => s.selectArtwork);
  const clearSelection = useCampaignStore((s) => s.clearSelection);
  const setStainType = useCampaignStore((s) => s.setStainType);
  const setArtworkSource = useCampaignStore((s) => s.setArtworkSource);
  const addBloodStain = useCampaignStore((s) => s.addBloodStain);
  const addArtwork = useCampaignStore((s) => s.addArtwork);

  const [artworkAspects, setArtworkAspects] = useState<Record<string, number>>({});

  // A picker click "arms" addMode (see FloatingToolbars) instead of a
  // persistent toggle - placing one item here disarms it again, so the
  // next plain page click doesn't drop a second, unwanted item.
  function handlePageClick(e: MouseEvent<HTMLDivElement>) {
    if (addMode === 'stain') {
      const rect = e.currentTarget.getBoundingClientRect();
      addBloodStain(missionId, {
        type: stainType,
        offsetX: Math.round(e.clientX - rect.left),
        offsetY: Math.round(e.clientY - rect.top),
      });
      setAddMode(null);
      return;
    }
    if (addMode === 'artwork') {
      const rect = e.currentTarget.getBoundingClientRect();
      addArtwork(missionId, {
        source: artworkSource,
        offsetX: Math.round(e.clientX - rect.left),
        offsetY: Math.round(e.clientY - rect.top),
      });
      setAddMode(null);
      return;
    }
    clearSelection();
  }

  function handleSelectStain(stain: { id: string; type: string }) {
    selectStain(missionId, stain.id);
    setStainType(stain.type);
  }

  function handleSelectArtwork(artwork: { id: string; source: string }) {
    selectArtwork(missionId, artwork.id);
    setArtworkSource(artwork.source);
  }

  function handleMapClick(e: MouseEvent<HTMLDivElement>) {
    if (addMode) return;
    e.stopPropagation();
    onEditMap(missionId);
  }

  const activeStain =
    selectedStain?.missionId === missionId
      ? (mission.bloodStains.find((s) => s.id === selectedStain.stainId) ?? null)
      : null;
  const activeArtwork =
    selectedArtwork?.missionId === missionId ? (artworks.find((a) => a.id === selectedArtwork.artworkId) ?? null) : null;

  // The map(+legend) block's own contents, identical whether rendered
  // in-flow (inside .mission-map-section) or free (inside the absolutely-
  // positioned .map-and-legend-free, a sibling of <main> - see the two
  // `.map-and-legend` render sites below) - factored out once so the two
  // branches can never drift apart from each other.
  const mapAndLegendChildren = (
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
          />
          <TileDiagramView tiles={mission.map.tiles} campaignGame={campaignGame} onMovePointerDown={onDiagramMovePointerDown} />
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
        />
      )}
      {hasLegend && (
        <TokenLegendBox
          tokens={mission.map.tokens}
          sectors={mission.map.sectors}
          position={legendPosition}
          columns={layout.legendColumns}
          alongOffset={layout.legendAlongOffset}
          editHandles={legendEditHandles}
        />
      )}
    </>
  );

  return (
    <div className="mission-page-row" data-mission-id={missionId}>
      <Page
        ref={pageRef}
        size={pageSize}
        className={addMode ? 'stain-add-mode' : undefined}
        onClick={handlePageClick}
      >
        <main>
          <div className="mission-columns" ref={columnsRef}>
            <section className="column">
              <h1>{mission.name}</h1>
              <div className={`features difficulty-${mission.difficulty}`}>
                {t(DIFFICULTY_KEY[mission.difficulty])} / {mission.survivors} {t(survivorKey)} / {mission.duration}{' '}
                {t('missionPage.minutes')}
              </div>
              {mission.description && <div className="mission-description">{mission.description}</div>}
              {materialGroups.length > 0 ? (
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
                                <span
                                  style={group.game === campaignGame ? undefined : { color: gameColor(group.game) }}
                                >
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
              )}

              {mission.objectives.length > 0 && (
                <>
                  <h2>{t('objectives.title')}</h2>
                  <div className="objectives">
                    {t(objectivesOrdered ? 'objectives.introOrdered' : 'objectives.introUnordered')}
                    <ObjectivesListTag>
                      {mission.objectives.map((objective) => (
                        <li key={objective.id}>{objective.text}</li>
                      ))}
                    </ObjectivesListTag>
                  </div>
                </>
              )}
            </section>

            <section className="column">
              {mission.specialRules.length > 0 && (
                <>
                  <h2>{t('specialRules.title')}</h2>
                  <div className="rules">
                    {mission.specialRules.map((rule) => (
                      <div className="rule" key={rule.id}>
                        {rule.title.trim() && (
                          <>
                            <span className="title">{withTerminalPeriod(rule.title)}</span>{' '}
                          </>
                        )}
                        <span className="description">{rule.description}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>

          <div className="mission-map-section" ref={mapSectionRef}>
            {layout.diagramPlacement === 'above' && (
              <TileDiagramView tiles={mission.map.tiles} campaignGame={campaignGame} onMovePointerDown={onDiagramMovePointerDown} />
            )}
            {/* Rendered in-flow (inside .mission-map-section, positioned via
                the mapOffsetX/mapOffsetY margin - see the 'free' branch
                below `</main>` for the alternative) whenever
                layout.mapPlacement is 'flow' - today's only behavior for any
                mission that has never had its map dragged fully free. */}
            {layout.mapPlacement === 'flow' && (
              <div
                className={`map-and-legend pos-${legendPosition}`}
                style={{ marginLeft: layout.mapOffsetX, marginRight: 'auto', marginTop: 10 + layout.mapOffsetY }}
              >
                {mapAndLegendChildren}
              </div>
            )}
          </div>
        </main>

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
        {layout.mapPlacement === 'free' && layout.mapPosition && (
          <div className="map-and-legend-free" style={{ left: layout.mapPosition.x, top: layout.mapPosition.y }}>
            <div className={`map-and-legend pos-${legendPosition}`}>{mapAndLegendChildren}</div>
          </div>
        )}

        {layout.diagramPlacement === 'free' && layout.diagramPosition && (
          <div className="tile-diagram-free" style={{ left: layout.diagramPosition.x, top: layout.diagramPosition.y }}>
            <TileDiagramView tiles={mission.map.tiles} campaignGame={campaignGame} onMovePointerDown={onDiagramMovePointerDown} />
          </div>
        )}

        {mission.bloodStains.map((stain) => (
          <BloodStainOverlay
            key={stain.id}
            missionId={missionId}
            stain={stain}
            selected={activeStain?.id === stain.id}
            onSelect={() => handleSelectStain(stain)}
          />
        ))}

        {activeStain && <StainSelectionHandles missionId={missionId} stain={activeStain} pageRef={pageRef} />}

        {artworks.map((artwork) => (
          <ArtworkOverlay
            key={artwork.id}
            missionId={missionId}
            artwork={artwork}
            selected={activeArtwork?.id === artwork.id}
            onSelect={() => handleSelectArtwork(artwork)}
            onAspectRatio={(ratio) => setArtworkAspects((prev) => ({ ...prev, [artwork.id]: ratio }))}
          />
        ))}

        {activeArtwork && (
          <ArtworkSelectionHandles
            missionId={missionId}
            artwork={activeArtwork}
            aspectRatio={artworkAspects[activeArtwork.id] ?? 1}
            pageRef={pageRef}
          />
        )}

        {/* Ribbon uses ribbonEdition, NOT edition - `edition` stays reserved
            for the "Material needed: ..." fallback line above, which must
            keep showing the real game name regardless of any ribbon
            override. Don't "simplify" this back to one shared prop. */}
        <SideStrip docType={docType} edition={ribbonEdition} />
      </Page>
    </div>
  );
}

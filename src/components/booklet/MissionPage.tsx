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
  getMapPixelSize,
  getTileBounds,
  requiredTileNames,
  resolveLegendPosition,
} from '../map/tileDiagram';
import { tileDisplayCode } from '../../data/tileDisplay';
import { PAGE_PX, solveMissionLayout, type LayoutInput } from './missionLayout';
import { useAvailableMapSectionHeight } from './useAvailableMapSectionHeight';
import { useColumnGaps } from './useColumnGaps';
import { useLegendHeightProbe } from './useLegendHeightProbe';
import { useMissionLayoutEditor } from './MissionLayoutEditor';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import type { Difficulty, Mission, PageSize, PlacedToken } from '../../data/types';

// Stable empty-array reference for useLegendHeightProbe's tokens argument
// when the probe isn't applicable (legendPosition isn't 'top') - the hook
// only checks .length, so a fresh literal would work too, but reusing one
// constant avoids handing a new array identity to a hook on every render.
const EMPTY_TOKENS: PlacedToken[] = [];

const DIFFICULTY_KEY: Record<Difficulty, string> = {
  easy: 'mission.difficultyEasy',
  medium: 'mission.difficultyMedium',
  hard: 'mission.difficultyHard',
};

// Horizontal space the map-and-legend row must fit into: the actual CSS
// content box of `.mission-map-section` (`.map-and-legend`'s own
// `margin: 0 auto` centers the row *within that box*, not within `main` or
// the page) - page CSS width minus main's 150px combined side padding
// minus `.mission-map-section`'s own 20px combined side padding (both in
// print.css), each page size's cm width rounded down ~1px for its
// cm-to-px fraction:
//   A4: 793.7 - 150 - 20 = 623.7 -> 622
//   Zombicide: 872.9 - 150 - 20 = 702.9 -> 702
// A row sized to actually fit its own container centers correctly (auto
// margins only resolve to a nonzero value when there's leftover room -
// a row wider than its container instead pins to the left edge and
// overhangs the right, which is what previously left only ~9px next to
// the .side-strip ribbon instead of clearing it). A row that fits this
// budget inherently clears the ribbon (inner edge at pageWidth - 82.7px)
// by >=17px, comfortably past the user's 15px minimum - no separate
// ribbon term needs to be reserved once the container math is right.
const CONTENT_WIDTH: Record<PageSize, number> = {
  A4: 622,
  Zombicide: 702,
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
  onEditMap,
}: {
  mission: Mission;
  pageSize: PageSize;
  docType: string;
  edition: string;
  onEditMap: (missionId: string) => void;
}) {
  const { t } = useTranslation();
  const missionId = mission.id;
  const survivorKey = mission.survivors > 1 ? 'missionPage.survivors' : 'missionPage.survivor';
  const requiredTiles = requiredTileNames(mission.map.tiles);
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
  const measuredHeight = useAvailableMapSectionHeight(pageRef, columnsRef, pageSize);
  const columnGaps = useColumnGaps(columnsRef);

  const entryCount = useMemo(() => new Set(mission.map.tokens.map((token) => token.tokenName)).size, [mission.map.tokens]);
  // Only probed when it could actually matter (legendPosition 'top' - the
  // only position the column-gap placement applies to, see missionLayout.ts)
  // - an empty token list makes useLegendHeightProbe render nothing.
  const legendTokensForProbe = legendPosition === 'top' ? mission.map.tokens : EMPTY_TOKENS;
  const { probe: legendHeightProbe, height: measuredColumnGapLegendHeight } = useLegendHeightProbe(
    legendTokensForProbe,
    legendPosition === 'top' ? (columnGaps?.columnWidth ?? null) : null,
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

  const layoutInput = useMemo<LayoutInput>(
    () => ({
      contentWidth: CONTENT_WIDTH[pageSize],
      availableHeight: measuredHeight ?? FALLBACK_AVAILABLE_HEIGHT,
      pageWidth: PAGE_PX[pageSize].width,
      pageHeight: PAGE_PX[pageSize].height,
      mapNativeWidth: mapSize.width,
      mapNativeHeight: mapSize.height,
      legendEntryCount: effectiveEntryCount,
      legendPosition,
      diagramCols: effectiveDiagramCols,
      diagramRows: effectiveDiagramRows,
      inlineRectNative: diagramEnabled ? inlineTileDiagramRect : null,
      columnGapLeft: columnGaps?.left ?? null,
      columnGapRight: columnGaps?.right ?? null,
      columnWidth: columnGaps?.columnWidth ?? null,
      measuredColumnGapLegendHeight,
      overrides: layoutOverrides,
    }),
    [
      pageSize,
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
      measuredColumnGapLegendHeight,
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
              <div>
                {t('missionPage.materialNeeded')} <span className="required-materials">{edition}</span>.
              </div>
              <div>
                {t('missionPage.tilesNeeded')}{' '}
                <span className="required-tiles">
                  {requiredTiles.length > 0 ? requiredTiles.map(tileDisplayCode).join(', ') : '-'}
                </span>
                .
              </div>

              {mission.objectives.length > 0 && (
                <>
                  <h2>{t('objectives.title')}</h2>
                  <div className="objectives">
                    {t('objectives.intro')}
                    <ul>
                      {mission.objectives.map((objective) => (
                        <li key={objective.id}>{objective.text}</li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
              {hasLegend && layout.legendColumnGapSide === 'left' && (
                <TokenLegendBox
                  tokens={mission.map.tokens}
                  position={legendPosition}
                  mapHeight={layout.mapHeight}
                  maxWidth={layout.legendMaxWidth}
                  widthOverride={layout.legendWidthOverride}
                />
              )}
            </section>

            <section className="column">
              {mission.specialRules.length > 0 && (
                <>
                  <h2>{t('specialRules.title')}</h2>
                  <div className="rules">
                    {mission.specialRules.map((rule) => (
                      <div className="rule" key={rule.id}>
                        <span className="title">{rule.title}</span>
                        <span className="description">{rule.description}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {hasLegend && layout.legendColumnGapSide === 'right' && (
                <TokenLegendBox
                  tokens={mission.map.tokens}
                  position={legendPosition}
                  mapHeight={layout.mapHeight}
                  maxWidth={layout.legendMaxWidth}
                  widthOverride={layout.legendWidthOverride}
                />
              )}
            </section>
          </div>

          <div className="mission-map-section">
            {layout.diagramPlacement === 'above' && (
              <TileDiagramView tiles={mission.map.tiles} onMovePointerDown={onDiagramMovePointerDown} />
            )}
            <div
              className={`map-and-legend pos-${legendPosition}`}
              style={{ marginLeft: layout.mapOffsetX, marginRight: 'auto', marginTop: 10 + layout.mapOffsetY }}
            >
              {layout.diagramPlacement === 'beside' ? (
                <div className="map-row">
                  <MapDiagramView
                    map={mission.map}
                    onClick={handleMapClick}
                    inlineTileDiagramRect={null}
                    displayScale={layout.mapScale}
                    resizeHandle={mapResizeHandle}
                    moveHandle={mapMoveHandle}
                  />
                  <TileDiagramView tiles={mission.map.tiles} onMovePointerDown={onDiagramMovePointerDown} />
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
                />
              )}
              {hasLegend && !layout.legendColumnGapSide && (
                <TokenLegendBox
                  tokens={mission.map.tokens}
                  position={legendPosition}
                  mapHeight={layout.mapHeight}
                  maxWidth={layout.legendMaxWidth}
                  widthOverride={layout.legendWidthOverride}
                  heightOverride={layout.legendHeightOverride}
                  alongOffset={layout.legendAlongOffset}
                  editHandles={legendEditHandles}
                />
              )}
            </div>
          </div>
        </main>

        {legendHeightProbe}

        {dropZoneOverlay}

        {layout.diagramPlacement === 'free' && layout.diagramPosition && (
          <div className="tile-diagram-free" style={{ left: layout.diagramPosition.x, top: layout.diagramPosition.y }}>
            <TileDiagramView tiles={mission.map.tiles} onMovePointerDown={onDiagramMovePointerDown} />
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

        <SideStrip docType={docType} edition={edition} />
      </Page>
    </div>
  );
}

import { useMemo, useRef, type MouseEvent } from 'react';
import { Page } from './Page';
import { SideStrip } from './SideStrip';
import { MapDiagramView } from './MapDiagramView';
import { MapLegendBlock, FreeLegend } from './MapLegendBlock';
import { useMeasuredLegendAlong } from './useMeasuredLegendAlong';
import { useMissionLayoutEditor } from './MissionLayoutEditor';
import { nonEmptySectors } from '../map/sectorGeometry';
import { getMapEdgeSpans, getMapPixelSize, legalLegendSides, resolveLegendPosition } from '../map/tileDiagram';
import { ribbonPageMargins } from './ribbonSide';
import { getEditionTheme } from '../../data/editionThemes';
import {
  PAGE_PX,
  ownPageHeaderHeight,
  contentWidthFor,
  solveMissionLayout,
  type LayoutInput,
} from './missionLayout';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { mapCaptionVisible, missionExtraMaps } from '../../data/extraMaps';
import { MapCaption, MapCaptionSpacer, mapCaptionClearance } from './MapCaption';
import type { ExtraMap, Mission, MissionLayoutOverrides, PageSize } from '../../data/types';

const NO_OVERRIDES: MissionLayoutOverrides = {};

/**
 * One extra map (Mission.extraMaps entry) on its own booklet page: the
 * map label caption (no mission title), the map and its own legend,
 * sized by the same solver as a map-on-its-own-page (no diagram). Its layout
 * overrides / legend side live on the ExtraMap itself and are edited with the
 * same useMissionLayoutEditor as the main map. See extra-maps.md.
 */
export function ExtraMapPage({
  mission,
  extra,
  pageSize,
  docType,
  ribbonEdition,
  campaignGame,
  ribbonLeft = false,
  pageIndex,
  onEditMap,
}: {
  mission: Mission;
  extra: ExtraMap;
  pageSize: PageSize;
  docType: string;
  ribbonEdition: string;
  campaignGame: string;
  /** Alternating ribbon: this sheet has its ribbon on the left. */
  ribbonLeft?: boolean;
  /** 0-based booklet position, for the optional page number under the ribbon. */
  pageIndex?: number;
  onEditMap: (missionId: string, mapId?: string | null) => void;
}) {
  const { t } = useTranslation();
  const addMode = useCampaignStore((s) => s.addMode);
  const clearSelection = useCampaignStore((s) => s.clearSelection);
  const map = extra.map;
  const captionVisible = mapCaptionVisible(mission, extra.id);
  const pageMargins = useMemo(
    () => ribbonPageMargins(getEditionTheme(campaignGame).pageMargins, ribbonLeft),
    [campaignGame, ribbonLeft],
  );
  const mapSize = useMemo(() => getMapPixelSize(map.tiles), [map.tiles]);
  const edgeSpans = useMemo(() => getMapEdgeSpans(map.tiles), [map.tiles]);
  const overrides = extra.layout ?? NO_OVERRIDES;
  const legendPosition = resolveLegendPosition(extra.legendPosition ?? 'auto', map.tiles);
  const legalSides = useMemo(() => legalLegendSides(map.tiles), [map.tiles]);
  const pageRef = useRef<HTMLDivElement>(null);
  const mapSectionRef = useRef<HTMLDivElement>(null);
  const measuredLegendAlong = useMeasuredLegendAlong(
    mapSectionRef,
    legendPosition === 'left' || legendPosition === 'right',
  );
  const entryCount = new Set(map.tokens.map((token) => token.tokenName)).size + nonEmptySectors(map.sectors).length;
  const effectiveEntryCount = (mission.legendEnabled ?? true) ? entryCount : 0;
  const hasLegend = effectiveEntryCount > 0;

  const layoutInput = useMemo<LayoutInput>(
    () => ({
      contentWidth: contentWidthFor(pageSize, pageMargins),
      availableHeight: Math.max(
        0,
        PAGE_PX[pageSize].height - pageMargins.top - pageMargins.bottom - ownPageHeaderHeight(captionVisible),
      ),
      pageWidth: PAGE_PX[pageSize].width,
      pageHeight: PAGE_PX[pageSize].height,
      pageMargins,
      mapCaptionClearance: mapCaptionClearance(captionVisible, 'page'),
      mapNativeWidth: mapSize.width,
      mapNativeHeight: mapSize.height,
      legendEntryCount: effectiveEntryCount,
      legendPosition,
      diagramCols: 0,
      diagramRows: 0,
      inlineRectNative: null,
      columnGapLeft: null,
      columnGapRight: null,
      edgeSpansNative: edgeSpans,
      columnTextRightOfLeft: null,
      columnTextLeftOfRight: null,
      measuredLegendAlong,
      overrides,
    }),
    [
      pageSize,
      pageMargins,
      mapSize.width,
      mapSize.height,
      effectiveEntryCount,
      legendPosition,
      edgeSpans,
      measuredLegendAlong,
      overrides,
      captionVisible,
    ],
  );
  const layout = useMemo(() => solveMissionLayout(layoutInput), [layoutInput]);

  const { mapResizeHandle, mapMoveHandle, legendEditHandles, dropZoneOverlay } = useMissionLayoutEditor({
    missionId: mission.id,
    mapId: extra.id,
    pageRef,
    layout,
    layoutInput,
    legendPosition,
    hasLegend,
    hasDiagram: false,
    legalSides,
  });

  function handleMapClick(e: MouseEvent<HTMLDivElement>) {
    if (addMode) return;
    e.stopPropagation();
    onEditMap(mission.id, extra.id);
  }

  const extraIdx = missionExtraMaps(mission).findIndex((f) => f.id === extra.id);
  const label = extra.label.trim() || t('maps.mapN', { n: extraIdx + 2 });
  const mapNode = (
    <MapDiagramView
      map={map}
      onClick={handleMapClick}
      inlineTileDiagramRect={null}
      displayScale={layout.mapScale}
      resizeHandle={mapResizeHandle}
      moveHandle={mapMoveHandle}
      campaignGame={campaignGame}
      caption={captionVisible ? <MapCaption label={label} variant="page" /> : undefined}
    />
  );
  const blockProps = {
    layout,
    legendPosition,
    hasLegend,
    map,
    mapNode,
    legendEditHandles,
  };
  const flowStyle = {
    marginLeft: layout.mapOffsetX,
    marginRight: 'auto',
    marginTop: 10 + layout.mapOffsetY,
  };
  return (
    <div className="mission-page-row" data-mission-id={mission.id} data-map-page="true" data-map-id={extra.id}>
      <Page ref={pageRef} size={pageSize} ribbonLeft={ribbonLeft} onClick={() => clearSelection()}>
        <main>
          <div className="mission-map-section" ref={mapSectionRef}>
            {captionVisible && <MapCaptionSpacer variant="page" />}
            <MapLegendBlock {...blockProps} placement="flow" flowStyle={flowStyle} />
          </div>
        </main>
        {dropZoneOverlay}
        <MapLegendBlock {...blockProps} placement="free" />
        <FreeLegend layout={layout} hasLegend={hasLegend} map={map} legendEditHandles={legendEditHandles} />
        <SideStrip docType={docType} edition={ribbonEdition} left={ribbonLeft} pageIndex={pageIndex} />
      </Page>
    </div>
  );
}

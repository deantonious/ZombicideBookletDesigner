import { useMemo, type MouseEvent } from 'react';
import { Page } from './Page';
import { SideStrip } from './SideStrip';
import { MapDiagramView } from './MapDiagramView';
import { TokenLegendBox } from './TokenLegendBox';
import { nonEmptySectors } from '../map/sectorGeometry';
import { getMapEdgeSpans, getMapPixelSize, resolveLegendPosition } from '../map/tileDiagram';
import { getEditionTheme } from '../../data/editionThemes';
import {
  OWN_PAGE_HEADER_HEIGHT,
  PAGE_PX,
  contentWidthFor,
  solveMissionLayout,
  type LayoutInput,
} from './missionLayout';
import { useCampaignStore } from '../../store/campaignStore';
import { useTranslation } from '../../i18n/LocaleContext';
import { missionExtraMaps } from '../../data/extraMaps';
import type { ExtraMap, Mission, PageSize } from '../../data/types';

/**
 * One extra map (Mission.extraMaps entry) on its own booklet page: the
 * mission name + map label header, the map and its own legend,
 * sized by the same solver as a map-on-its-own-page (no diagram, no layout
 * overrides - those belong to the main map). See extra-maps.md.
 */
export function ExtraMapPage({
  mission,
  extra,
  pageSize,
  docType,
  ribbonEdition,
  campaignGame,
  onEditMap,
}: {
  mission: Mission;
  extra: ExtraMap;
  pageSize: PageSize;
  docType: string;
  ribbonEdition: string;
  campaignGame: string;
  onEditMap: (missionId: string, mapId?: string | null) => void;
}) {
  const { t } = useTranslation();
  const addMode = useCampaignStore((s) => s.addMode);
  const clearSelection = useCampaignStore((s) => s.clearSelection);
  const map = extra.map;
  const pageMargins = useMemo(() => getEditionTheme(campaignGame).pageMargins, [campaignGame]);
  const mapSize = useMemo(() => getMapPixelSize(map.tiles), [map.tiles]);
  const edgeSpans = useMemo(() => getMapEdgeSpans(map.tiles), [map.tiles]);
  const legendPosition = resolveLegendPosition('auto', map.tiles);
  const entryCount =
    new Set(map.tokens.map((token) => token.tokenName)).size + nonEmptySectors(map.sectors).length;
  const effectiveEntryCount = (mission.legendEnabled ?? true) ? entryCount : 0;

  const layout = useMemo(() => {
    const input: LayoutInput = {
      contentWidth: contentWidthFor(pageSize, pageMargins),
      availableHeight: Math.max(
        0,
        PAGE_PX[pageSize].height - pageMargins.top - pageMargins.bottom - OWN_PAGE_HEADER_HEIGHT,
      ),
      pageWidth: PAGE_PX[pageSize].width,
      pageHeight: PAGE_PX[pageSize].height,
      pageMargins,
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
      measuredLegendAlong: null,
      overrides: {},
    };
    return solveMissionLayout(input);
  }, [pageSize, pageMargins, mapSize.width, mapSize.height, effectiveEntryCount, legendPosition, edgeSpans]);

  function handleMapClick(e: MouseEvent<HTMLDivElement>) {
    if (addMode) return;
    e.stopPropagation();
    onEditMap(mission.id, extra.id);
  }

  const extraIdx = missionExtraMaps(mission).findIndex((f) => f.id === extra.id);
  const label = extra.label.trim() || t('maps.mapN', { n: extraIdx + 2 });
  return (
    <div className="mission-page-row" data-mission-id={mission.id} data-map-page="true" data-map-id={extra.id}>
      <Page size={pageSize} onClick={() => clearSelection()}>
        <main>
          <div className="map-page-header">
            <h1>
              {mission.name}
              {label && <span className="map-caption"> - {label}</span>}
            </h1>
          </div>
          <div className="mission-map-section">
            <div className={`map-and-legend pos-${legendPosition}`} style={{ marginTop: 10, marginRight: 'auto' }}>
              <MapDiagramView
                map={map}
                onClick={handleMapClick}
                inlineTileDiagramRect={null}
                displayScale={layout.mapScale}
                campaignGame={campaignGame}
              />
              {effectiveEntryCount > 0 && (
                <TokenLegendBox
                  tokens={map.tokens}
                  sectors={map.sectors}
                  position={legendPosition}
                  columns={layout.legendColumns}
                  alongOffset={layout.legendAlongOffset}
                />
              )}
            </div>
          </div>
        </main>
        <SideStrip docType={docType} edition={ribbonEdition} />
      </Page>
    </div>
  );
}

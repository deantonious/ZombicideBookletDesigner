import type { CSSProperties, ReactNode } from 'react';
import type { LegendPosition, MapState } from '../../data/types';
import { TokenLegendBox } from './TokenLegendBox';
import { MAP_LEGEND_GAP, type LayoutResult } from './missionLayout';

type LegendSide = Exclude<LegendPosition, 'auto'>;

/**
 * The map(+attached legend) block shared by MissionPage and ExtraMapPage, so the two can't drift apart.
 * `placement` picks which of the two render sites this instance is: 'flow' (inside .mission-map-section,
 * margin-positioned) or 'free' (the page-level .map-and-legend-free wrapper, page-relative). It renders
 * nothing when layout.mapPlacement is the other one - callers mount both and exactly one shows.
 * A free legend (layout.legendPlacement === 'free') is NOT rendered here, see FreeLegend.
 */
export function MapLegendBlock({
  placement,
  layout,
  legendPosition,
  hasLegend,
  map,
  mapNode,
  legendEditHandles,
  flowStyle,
}: {
  placement: 'flow' | 'free';
  layout: LayoutResult;
  legendPosition: LegendSide;
  hasLegend: boolean;
  map: MapState;
  /** Everything that renders the map itself (MapDiagramView, plus a 'beside' diagram row on mission pages). */
  mapNode: ReactNode;
  legendEditHandles: ReactNode;
  flowStyle?: CSSProperties;
}) {
  if (placement === 'flow' && layout.mapPlacement !== 'flow') return null;
  if (placement === 'free' && !(layout.mapPlacement === 'free' && layout.mapPosition)) return null;
  const inner = (
    <div
      className={`map-and-legend pos-${legendPosition}`}
      style={{
        ...(placement === 'flow' ? flowStyle : undefined),
        // A 'top' legend sits above the map: lift the caption over it so it never covers the legend.
        ...(legendPosition === 'top' && hasLegend && layout.legendPlacement !== 'free'
          ? ({ '--map-caption-lift': `${layout.legendHeight + MAP_LEGEND_GAP}px` } as CSSProperties)
          : undefined),
      }}
    >
      {mapNode}
      {hasLegend && layout.legendPlacement !== 'free' && (
        <TokenLegendBox
          tokens={map.tokens}
          sectors={map.sectors}
          position={legendPosition}
          columns={layout.legendColumns}
          alongOffset={layout.legendAlongOffset}
          size={layout.legendBoxSize}
          editHandles={legendEditHandles}
        />
      )}
    </div>
  );
  if (placement === 'flow') return inner;
  return (
    <div className="map-and-legend-free" style={{ left: layout.mapPosition!.x, top: layout.mapPosition!.y }}>
      {inner}
    </div>
  );
}

/** The legend once unsnapped from the map: an absolutely positioned page-level wrapper (real printed content). */
export function FreeLegend({
  layout,
  hasLegend,
  map,
  legendEditHandles,
}: {
  layout: LayoutResult;
  hasLegend: boolean;
  map: MapState;
  legendEditHandles: ReactNode;
}) {
  if (!hasLegend || layout.legendPlacement !== 'free' || !layout.legendFreePosition) return null;
  return (
    <div
      className="token-legend-free"
      style={{
        left: layout.legendFreePosition.x,
        top: layout.legendFreePosition.y,
      }}
    >
      <TokenLegendBox
        tokens={map.tokens}
        sectors={map.sectors}
        position="right"
        columns={layout.legendColumns}
        alongOffset={0}
        size={layout.legendBoxSize}
        free
        editHandles={legendEditHandles}
      />
    </div>
  );
}

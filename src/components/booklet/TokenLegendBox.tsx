import { useRef, type CSSProperties, type ReactNode } from 'react';
import { tokenImageUrl } from '../../data/assetManifest';
import type { LegendPosition, MapSector, PlacedToken } from '../../data/types';
import { nonEmptySectors } from '../map/sectorGeometry';
import { SectorChip } from '../map/SectorOverlay';
import { useTranslation } from '../../i18n/LocaleContext';
import { tokenDisplayName } from '../../i18n/tokenNames';
import {
  fitLegendGrid,
  LEGEND_BORDER,
  LEGEND_GAP,
  LEGEND_GRID_PADDING,
  useLegendItemSize,
} from './useLegendFit';

// Inline-SVG strip triangles (vector in print); points toward the map.
const TRIANGLE_COUNT = 64;
const TRIANGLE_GEOMETRY: Record<Exclude<LegendPosition, 'auto'>, { vb: string; pts: string }> = {
  top: { vb: '0 0 28 19', pts: '0,0 13.75,19 27.5,0' },
  bottom: { vb: '0 0 28 19', pts: '0,19 13.75,0 27.5,19' },
  right: { vb: '0 0 19 28', pts: '19,0 0,13.75 19,27.5' },
  left: { vb: '0 0 19 28', pts: '0,0 19,13.75 0,27.5' },
};

export function TokenLegendBox({
  tokens,
  sectors,
  position,
  columns,
  alongOffset,
  editHandles,
  size,
  free,
}: {
  tokens: PlacedToken[];
  /** One extra legend entry per non-empty sector (MissionPage adds the
   * same count to the solver's entryCount). */
  sectors?: MapSector[];
  position: Exclude<LegendPosition, 'auto'>;
  /** Resolved column count (see missionLayout.ts's resolveLegendGrid) - the
   * solver owns ALL column/row math now, this component no longer derives
   * any of it. Rendered unconditionally as `repeat(columns, ...)`, the old
   * `auto-fill` fallback branch is gone along with the math it existed to
   * replace. */
  columns: number;
  /** Px distance slid along the map's edge this legend is attached to, from
   * that edge's own start bound (see missionLayout.ts's legendAlongOffset)
   * - a side legend slides vertically (marginTop), a top/bottom legend
   * slides horizontally (marginLeft). */
  alongOffset: number;
  /** Layout-editor drag handles (MissionLayoutEditor) - rendered last so
   * they overlay the legend regardless of its pos-* flex direction. */
  editHandles?: ReactNode;
  /** Explicit rendered box size in px (Overrides.legendSize). null/undefined
   * keeps the "always hug" behaviour above byte-for-byte. When set, the
   * outer box gets this inline width/height (border-box) and its items are
   * auto-arranged and scaled to fit it - `columns` is then ignored. */
  size?: { w: number; h: number } | null;
  /** The legend is unsnapped from the map (class `free` only; callers pass
   * position='right' so the strip sits on the left). */
  free?: boolean;
}) {
  const { t } = useTranslation();
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token.tokenName, (counts.get(token.tokenName) ?? 0) + 1);
  }
  const entries = [...counts.entries()];
  const sectorEntries = nonEmptySectors(sectors);
  const isHorizontal = position === 'top' || position === 'bottom';
  const sized = !!size;
  const probeRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  // Strip lies on the horizontal axis for pos-left/right, vertical for top/bottom.
  const measured = useLegendItemSize(sized, !isHorizontal, probeRef, stripRef);
  if (entries.length === 0 && sectorEntries.length === 0) return null;

  const alongStyle = isHorizontal ? { marginLeft: alongOffset } : { marginTop: alongOffset };

  // Two render paths:
  // 1. No `size` (the default, incl. legacy `legendWidth`-only saves): "always
  //    hug, both axes". The box carries no inline width/height; CSS `width:
  //    fit-content` and block-flow height size it from its own items, and the
  //    solver's `columns` (resolveLegendGrid) picks the grid shape. Nothing
  //    can hold the box open past its content, so there is structurally no
  //    dead space.
  // 2. `size` (Overrides.legendSize, from the 2-D corner resize): the box gets
  //    that exact inline width/height and its items are re-arranged and
  //    uniformly scaled to fill it (`fit` below: measured natural item size
  //    from the hidden probe -> fitLegendGrid -> --legend-item-scale, slack
  //    spread by space-evenly in print.css `.token-legend.sized`). `columns`
  //    is ignored. See legend-sizing.md / legend-layout-editor.md.
  let fit: { columns: number; scale: number } | null = null;
  if (size) {
    const innerW = size.w - LEGEND_BORDER - LEGEND_GRID_PADDING - (isHorizontal ? 0 : measured.strip);
    const innerH = size.h - LEGEND_BORDER - LEGEND_GRID_PADDING - (isHorizontal ? measured.strip : 0);
    fit = fitLegendGrid(
      entries.length + sectorEntries.length,
      measured.itemW,
      measured.itemH,
      innerW,
      innerH,
      LEGEND_GAP,
    );
  }

  const renderItems = () => (
    <>
      {entries.map(([tokenName, count]) => {
          const label = tokenDisplayName(tokenName, t);
          return (
            <div className="token-legend-item" key={tokenName}>
              <div className="token-legend-icon-row">
                {count > 1 && <span className="token-legend-count">{count}x</span>}
                <img src={tokenImageUrl(tokenName)} alt={label} />
              </div>
              <span className="token-legend-label">{label}</span>
            </div>
          );
        })}
        {sectorEntries.map((sector) => (
          <div className="token-legend-item" key={sector.id}>
            <div className="token-legend-icon-row">
              <SectorChip name={sector.name} />
            </div>
            <span className="token-legend-label">{sector.name}</span>
          </div>
        ))}
    </>
  );

  const boxStyle: CSSProperties =
    size && fit
      ? ({
          ...alongStyle,
          width: size.w,
          height: size.h,
          '--legend-item-scale': fit.scale,
        } as unknown as CSSProperties)
      : alongStyle;
  const gridStyle: CSSProperties =
    size && fit
      ? {
          gridTemplateColumns: `repeat(${fit.columns}, calc(70px * var(--legend-item-scale)))`,
          gridAutoRows: `calc(${measured.itemH}px * var(--legend-item-scale))`,
        }
      : { gridTemplateColumns: `repeat(${columns}, 70px)` };
  const tri = TRIANGLE_GEOMETRY[position];
  const triangles = Array.from({ length: TRIANGLE_COUNT }, (_, i) => (
    <svg key={i} className="token-legend-triangle" viewBox={tri.vb} preserveAspectRatio="none">
      <polygon points={tri.pts} />
    </svg>
  ));
  const className = `token-legend pos-${position}${sized ? ' sized' : ''}${free ? ' free' : ''}`;

  return (
    <div className={className} style={boxStyle}>
      <div className="token-legend-strip" aria-hidden="true" ref={stripRef}>
        <div className="token-legend-triangles">{triangles}</div>
      </div>
      <div className="token-legend-grid" style={gridStyle}>
        {renderItems()}
      </div>
      {sized && (
        <div className="token-legend-probe" aria-hidden="true" ref={probeRef}>
          {renderItems()}
        </div>
      )}
      {editHandles}
    </div>
  );
}

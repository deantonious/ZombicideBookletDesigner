import type { ReactNode } from 'react';
import { tokenImageUrl } from '../../data/assetManifest';
import type { LegendPosition, PlacedToken } from '../../data/types';
import { useTranslation } from '../../i18n/LocaleContext';
import { tokenDisplayName } from '../../i18n/tokenNames';
import {
  COLUMN_WIDTH,
  H_LEGEND_ITEM,
  H_LEGEND_PADDING,
  ITEM_ROW_HEIGHT,
  LEGEND_CHROME_HEIGHT,
  LEGEND_CHROME_WIDTH,
  MAX_AUTO_COLUMNS,
} from './missionLayout';

export function TokenLegendBox({
  tokens,
  position,
  mapHeight,
  maxWidth,
  widthOverride,
  heightOverride,
  alongOffset,
  editHandles,
}: {
  tokens: PlacedToken[];
  position: Exclude<LegendPosition, 'auto'>;
  mapHeight: number;
  /** Width budget for a left/right legend (page content width minus the
   * rendered map and gap) - caps the column count so the legend never
   * pushes the map past the page margin. */
  maxWidth?: number;
  /** Explicit width from either a user drag or the solver's own auto
   * content-fit sizing (see missionLayout.ts's legendWidthOverride) - set
   * as an inline style, which beats both the default fit-content width and
   * the pos-top/bottom `width:auto` rule. Undefined only when there's no
   * legend at all. A side legend's width is still derived here from the
   * mapHeight/maxWidth column formula below when no explicit override is
   * present (starting at one column, growing only if that column would
   * render taller than the map - see missionLayout.ts's sideLegendSize);
   * a top/bottom legend's width is always solver-computed (see
   * horizontalLegendSize) so it renders sized to its actual content
   * instead of stretching to the map's full width. When populated (either
   * orientation), columns derive from this width alone (skipping the
   * MAX_AUTO_COLUMNS/map-height terms below) - an explicit choice
   * shouldn't be silently re-capped. A top/bottom legend's auto-fill grid
   * reflows on its own from the resulting box width, no extra math needed.
   * This is also the path a legend takes right after being moved to a new
   * side while it still carries a stale override (see AutosizeLegendButton
   * for clearing it back to auto). */
  widthOverride?: number;
  /** Explicit height budget from the legend's corner-resize handle (always
   * set together with widthOverride - see MissionLayoutEditor); undefined
   * for every other case (auto, or a legacy width-only resize). Width alone
   * already picks the fewest rows possible for that width (columns capped
   * only by width, not by entry count) - so this is the only thing that can
   * ask for FEWER columns (more, narrower rows) than width alone would
   * produce, by picking however many columns keep row count within the
   * given height, still never more than width physically allows. This is
   * the mechanism behind "resize the legend to fit a tight text-adjacent
   * space, even if that means wrapping into several rows of tokens." */
  heightOverride?: number;
  /** Px distance slid along the map's edge this legend is attached to, from
   * that edge's own start bound (see missionLayout.ts's legendAlongOffset)
   * - a side legend slides vertically (marginTop), a top/bottom legend
   * slides horizontally (marginLeft). Undefined/0 leaves it flush at the
   * start bound, today's only behavior. */
  alongOffset?: number;
  /** Layout-editor drag handles (MissionLayoutEditor) - rendered last so
   * they overlay the legend regardless of its pos-* flex direction. */
  editHandles?: ReactNode;
}) {
  const { t } = useTranslation();
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token.tokenName, (counts.get(token.tokenName) ?? 0) + 1);
  }
  const entries = [...counts.entries()];
  if (entries.length === 0) return null;

  // Top/bottom legends stretch to the map's width in auto mode (see CSS,
  // and the widthOverride prop's comment above), so the grid just reflows
  // into however many columns fit that width; a left/right legend's own
  // width is intrinsic (fit-content), so the column count is instead
  // chosen so the legend's total height stays within the map's rendered
  // height (never taller than the map it sits beside), capped by how many
  // columns actually fit in the horizontal space left next to the map
  // (maxWidth), unless the user overrode the width directly. Both start
  // from the fewest columns/rows possible and only grow as far as needed
  // to fit - "reduced to minimum content", not "as many as fit".
  const isHorizontal = position === 'top' || position === 'bottom';
  const itemWidth = isHorizontal ? H_LEGEND_ITEM : COLUMN_WIDTH;
  const chromeWidth = isHorizontal ? H_LEGEND_PADDING : LEGEND_CHROME_WIDTH;
  const chromeHeight = isHorizontal ? LEGEND_CHROME_HEIGHT : 0;
  const maxRows = Math.max(1, Math.floor(mapHeight / ITEM_ROW_HEIGHT));
  const columnsByWidth =
    widthOverride === undefined && maxWidth !== undefined
      ? Math.max(1, Math.floor((maxWidth - chromeWidth) / itemWidth))
      : MAX_AUTO_COLUMNS;

  let columns: number;
  if (widthOverride !== undefined) {
    const byWidth = Math.max(1, Math.floor((widthOverride - chromeWidth) / itemWidth));
    columns =
      heightOverride !== undefined
        ? Math.min(
            byWidth,
            Math.max(1, Math.ceil(entries.length / Math.max(1, Math.floor((heightOverride - chromeHeight) / ITEM_ROW_HEIGHT)))),
          )
        : byWidth;
  } else {
    columns = Math.min(MAX_AUTO_COLUMNS, columnsByWidth, Math.max(1, Math.ceil(entries.length / maxRows)));
  }

  const alongStyle = isHorizontal ? { marginLeft: alongOffset } : { marginTop: alongOffset };

  return (
    <div
      className={`token-legend pos-${position}`}
      style={{ ...(widthOverride !== undefined ? { width: widthOverride } : undefined), ...alongStyle }}
    >
      <div className="token-legend-strip" aria-hidden="true" />
      <div
        className="token-legend-grid"
        style={{
          gridTemplateColumns:
            isHorizontal && heightOverride === undefined
              ? 'repeat(auto-fill, minmax(70px, 1fr))'
              : `repeat(${columns}, ${isHorizontal ? 'minmax(70px, 1fr)' : 'auto'})`,
        }}
      >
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
      </div>
      {editHandles}
    </div>
  );
}

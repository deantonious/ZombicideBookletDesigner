import type { ReactNode } from 'react';
import { tokenImageUrl } from '../../data/assetManifest';
import type { LegendPosition, PlacedToken } from '../../data/types';
import { useTranslation } from '../../i18n/LocaleContext';
import { tokenDisplayName } from '../../i18n/tokenNames';
import { COLUMN_WIDTH, ITEM_ROW_HEIGHT, LEGEND_CHROME_WIDTH, MAX_AUTO_COLUMNS } from './missionLayout';

export function TokenLegendBox({
  tokens,
  position,
  mapHeight,
  maxWidth,
  widthOverride,
  editHandles,
}: {
  tokens: PlacedToken[];
  position: Exclude<LegendPosition, 'auto'>;
  mapHeight: number;
  /** Width budget for a left/right legend (page content width minus the
   * rendered map and gap) - caps the column count so the legend never
   * pushes the map past the page margin. */
  maxWidth?: number;
  /** Explicit width from a user drag (see missionLayout.ts's
   * legendWidthOverride) - set as an inline style, which beats both the
   * default fit-content width and the pos-top/bottom `width:auto` rule.
   * Undefined in auto mode for *both* orientations: a side legend falls
   * back to the mapHeight/maxWidth-derived column formula below (starting
   * at one column, growing only if that column would render taller than
   * the map - see missionLayout.ts's sideLegendSize), and a top/bottom
   * legend relies on CSS to stretch it to the map's own rendered width
   * (`.map-and-legend.pos-top/.pos-bottom`'s align-items:stretch +
   * `.token-legend`'s width:auto override in print.css) - the legend must
   * never render wider than the map (see missionLayout.ts's evaluate()),
   * and that CSS mechanism already guarantees it without any JS-computed
   * width. When populated (either orientation), columns derive from this
   * width alone (skipping the MAX_AUTO_COLUMNS/map-height terms below) -
   * an explicit choice shouldn't be silently re-capped. A top/bottom
   * legend's auto-fill grid reflows on its own from the resulting box
   * width, no extra math needed. This is also the path a legend takes
   * right after being moved to a new side while it still carries a stale
   * override (see AutosizeLegendButton for clearing it back to auto). */
  widthOverride?: number;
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
  const maxRows = Math.max(1, Math.floor(mapHeight / ITEM_ROW_HEIGHT));
  const columnsByWidth =
    widthOverride === undefined && maxWidth !== undefined
      ? Math.max(1, Math.floor((maxWidth - LEGEND_CHROME_WIDTH) / COLUMN_WIDTH))
      : MAX_AUTO_COLUMNS;
  const columns =
    widthOverride !== undefined
      ? Math.max(1, Math.floor((widthOverride - LEGEND_CHROME_WIDTH) / COLUMN_WIDTH))
      : Math.min(MAX_AUTO_COLUMNS, columnsByWidth, Math.max(1, Math.ceil(entries.length / maxRows)));

  return (
    <div className={`token-legend pos-${position}`} style={widthOverride !== undefined ? { width: widthOverride } : undefined}>
      <div className="token-legend-strip" aria-hidden="true" />
      <div
        className="token-legend-grid"
        style={{
          gridTemplateColumns: isHorizontal ? 'repeat(auto-fill, minmax(70px, 1fr))' : `repeat(${columns}, auto)`,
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

import { tokenImageUrl } from '../../data/assetManifest';
import type { LegendPosition, PlacedToken } from '../../data/types';
import { useTranslation } from '../../i18n/LocaleContext';
import { tokenDisplayName } from '../../i18n/tokenNames';

// Icon row (32px) + ~2-line label + row gap (10px) - see .token-legend-grid/
// .token-legend-item in print.css. A tuned constant rather than a live DOM
// measurement, matching this file's existing "no JS measuring" approach.
const ITEM_ROW_HEIGHT = 80;
// Worst-case fallback: beyond this many columns, let the legend exceed the
// map's height rather than cram items unreadably narrow.
const MAX_COLUMNS = 4;

export function TokenLegendBox({
  tokens,
  position,
  mapHeight,
}: {
  tokens: PlacedToken[];
  position: Exclude<LegendPosition, 'auto'>;
  mapHeight: number;
}) {
  const { t } = useTranslation();
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token.tokenName, (counts.get(token.tokenName) ?? 0) + 1);
  }
  const entries = [...counts.entries()];
  if (entries.length === 0) return null;

  // Top/bottom legends stretch to the map's width (see .map-and-legend.pos-top/
  // .pos-bottom), so the grid can reflow into as many columns as fit; a
  // left/right legend's own width is intrinsic (fit-content), so the column
  // count is instead chosen so the legend's total height stays within the
  // map's rendered height (never taller than the map it sits beside).
  const isHorizontal = position === 'top' || position === 'bottom';
  const maxRows = Math.max(1, Math.floor(mapHeight / ITEM_ROW_HEIGHT));
  const columns = Math.min(MAX_COLUMNS, Math.max(1, Math.ceil(entries.length / maxRows)));

  return (
    <div className={`token-legend pos-${position}`}>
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
    </div>
  );
}

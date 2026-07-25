import { tokenImageUrl } from '../../data/assetManifest';
import type { LegendPosition, PlacedToken } from '../../data/types';

export function TokenLegendBox({
  tokens,
  position,
}: {
  tokens: PlacedToken[];
  position: Exclude<LegendPosition, 'auto'>;
}) {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token.tokenName, (counts.get(token.tokenName) ?? 0) + 1);
  }
  const entries = [...counts.entries()];
  if (entries.length === 0) return null;

  // Top/bottom legends stretch to the map's width (see .map-and-legend.pos-top/
  // .pos-bottom), so the grid can reflow into as many columns as fit; a
  // left/right legend's own width is intrinsic (fit-content), so the column
  // count has to be chosen up front from the item count instead.
  const isHorizontal = position === 'top' || position === 'bottom';
  const columns = entries.length <= 5 ? 1 : entries.length <= 12 ? 2 : 3;

  return (
    <div className={`token-legend pos-${position}`}>
      <div className="token-legend-strip" aria-hidden="true" />
      <div
        className="token-legend-grid"
        style={{
          gridTemplateColumns: isHorizontal ? 'repeat(auto-fill, minmax(70px, 1fr))' : `repeat(${columns}, auto)`,
        }}
      >
        {entries.map(([tokenName, count]) => (
          <div className="token-legend-item" key={tokenName}>
            <div className="token-legend-icon-row">
              {count > 1 && <span className="token-legend-count">{count}x</span>}
              <img src={tokenImageUrl(tokenName)} alt={tokenName} />
            </div>
            <span className="token-legend-label">{tokenName.replace(/[-_]+/g, ' ')}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

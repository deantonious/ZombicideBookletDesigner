import type { ReactNode } from 'react';
import { tokenImageUrl } from '../../data/assetManifest';
import type { LegendPosition, MapSector, PlacedToken } from '../../data/types';
import { nonEmptySectors } from '../map/sectorGeometry';
import { SectorChip } from '../map/SectorOverlay';
import { useTranslation } from '../../i18n/LocaleContext';
import { tokenDisplayName } from '../../i18n/tokenNames';

export function TokenLegendBox({
  tokens,
  sectors,
  position,
  columns,
  alongOffset,
  editHandles,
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
}) {
  const { t } = useTranslation();
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token.tokenName, (counts.get(token.tokenName) ?? 0) + 1);
  }
  const entries = [...counts.entries()];
  const sectorEntries = nonEmptySectors(sectors);
  if (entries.length === 0 && sectorEntries.length === 0) return null;

  const isHorizontal = position === 'top' || position === 'bottom';
  const alongStyle = isHorizontal ? { marginLeft: alongOffset } : { marginTop: alongOffset };

  // No `width`/`height` prop, ever, on purpose - "always hug, both axes":
  // the box carries no explicit inline size at all, so CSS `width:
  // fit-content` (print.css) and natural block-flow height size it from its
  // own items alone. A corner drag (MissionLayoutEditor) chooses the COLUMN
  // count (`columns`, resolved by missionLayout.ts's resolveLegendGrid) and
  // the box then renders at exactly that grid's content size - there is no
  // way for the box to be bigger than its items on any side, which is what
  // makes a structural "no dead space" guarantee instead of an arithmetic
  // one that a drifted constant could quietly break again. This replaced a
  // "free (continuous) sizing" feature (raw dragged px, `sized`/`.sized`
  // packing to soak up the leftover) that always left a blank band along the
  // box's bottom/far edge, by construction (fixed-size items can't fill an
  // arbitrary px height/width) - see legend-sizing.md / legend-layout-
  // editor.md for the full history of both the old feature and this reversal.
  return (
    <div className={`token-legend pos-${position}`} style={alongStyle}>
      <div className="token-legend-strip" aria-hidden="true" />
      <div
        className="token-legend-grid"
        style={{ gridTemplateColumns: `repeat(${columns}, 70px)` }}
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
        {sectorEntries.map((sector) => (
          <div className="token-legend-item" key={sector.id}>
            <div className="token-legend-icon-row">
              <SectorChip name={sector.name} />
            </div>
            <span className="token-legend-label">{sector.name}</span>
          </div>
        ))}
      </div>
      {editHandles}
    </div>
  );
}

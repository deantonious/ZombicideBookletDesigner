import type { ReactNode } from 'react';
import { tokenImageUrl } from '../../data/assetManifest';
import type { LegendPosition, PlacedToken } from '../../data/types';
import { useTranslation } from '../../i18n/LocaleContext';
import { tokenDisplayName } from '../../i18n/tokenNames';

export function TokenLegendBox({
  tokens,
  position,
  columns,
  width,
  height,
  sized,
  alongOffset,
  editHandles,
}: {
  tokens: PlacedToken[];
  position: Exclude<LegendPosition, 'auto'>;
  /** Resolved column count (see missionLayout.ts's resolveLegendGrid) - the
   * solver owns ALL column/row math now, this component no longer derives
   * any of it. Rendered unconditionally as `repeat(columns, ...)`, the old
   * `auto-fill` fallback branch is gone along with the math it existed to
   * replace. */
  columns: number;
  /** Explicit inline width, or undefined to let CSS `width: fit-content`
   * size the box. Deliberately undefined for an un-overridden SIDE legend:
   * missionLayout.ts's COLUMN_WIDTH/LEGEND_CHROME_WIDTH constants
   * over-estimate the real CSS width by ~12-15px (real ≈ 37 + 75*columns -
   * the constants budget conservatively so the map is never sized against
   * an under-estimate), so forcing an explicit width there would render
   * visibly too wide; fit-content renders the box at its true content size
   * instead. A top/bottom legend's width is always solver-computed and
   * always passed explicitly (see LayoutResult.legendWidth). Once the
   * legend carries a WIDTH override this over-estimate concern no longer
   * applies (resolveLegendGrid's free-sizing path returns the exact dragged
   * px, not a quantized estimate) - see LayoutResult.legendWidth's own doc
   * comment. */
  width: number | undefined;
  /** Explicit inline height, mirroring `width` - undefined for an
   * un-overridden legend (CSS content sizes the box, exactly as before this
   * prop existed), non-undefined only once the legend carries a size
   * override (see missionLayout.ts's LayoutResult.legendRenderHeight). Free
   * (continuous) sizing means there's no grid to quantize into any more, so
   * unlike `width` there is no over-estimate concern to work around here -
   * this is always the exact dragged px when present. */
  height: number | undefined;
  /** True once the legend carries a real size OVERRIDE on either axis
   * (LayoutResult.legendPinned) - i.e. the user has actually dragged a
   * resize grip. Switches .token-legend-grid's packing from CSS's default
   * stretch-to-fill (right for an un-resized legend, which always renders at
   * exactly its content size) to pack-at-the-start-and-leave-blank-space
   * (print.css's `.sized` rule), which is what the user asked for once
   * they've dragged the box bigger than its content needs.
   *
   * DELIBERATELY a separate prop rather than derived from `width !==
   * undefined || height !== undefined` here. That derivation looks
   * equivalent and is not: a TOP/BOTTOM legend's `width` is ALWAYS passed
   * explicitly, override or not (see LayoutResult.legendWidth), so it made
   * every auto-sized horizontal legend `sized` too - silently swapping its
   * grid tracks from `minmax(70px, 1fr)` to a fixed 70px and re-packing its
   * items on every existing mission that has never been resized at all. Auto
   * legends must render byte-identically; only a real override may change
   * how the box packs. */
  sized: boolean;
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
  if (entries.length === 0) return null;

  const isHorizontal = position === 'top' || position === 'bottom';
  const alongStyle = isHorizontal ? { marginLeft: alongOffset } : { marginTop: alongOffset };

  return (
    <div
      className={`token-legend pos-${position}${sized ? ' sized' : ''}`}
      style={{
        ...(width !== undefined ? { width } : undefined),
        ...(height !== undefined ? { height } : undefined),
        ...alongStyle,
      }}
    >
      <div className="token-legend-strip" aria-hidden="true" />
      <div
        className="token-legend-grid"
        style={{
          gridTemplateColumns: isHorizontal
            ? `repeat(${columns}, ${sized ? '70px' : 'minmax(70px, 1fr)'})`
            : `repeat(${columns}, auto)`,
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

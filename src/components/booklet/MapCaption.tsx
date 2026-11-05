import { INLINE_CAPTION_HEIGHT, OWN_PAGE_HEADER_HEIGHT } from './missionLayout';

/** Gap (px) between the caption's bottom edge and the map's top edge. */
export const MAP_CAPTION_GAP = 4;

type Variant = 'inline' | 'page';

/**
 * The caption sits on the side of the map OPPOSITE an attached legend: BELOW the map only when an attached legend is on
 * 'top'; in every other case (legend bottom/left/right, no or disabled legend, a free/detached legend) ABOVE it.
 * Mirrored by the solver's drag clamps (missionLayout.ts) and by `.map-and-legend.caption-below` in print.css.
 */
export function mapCaptionBelow(
  hasLegend: boolean,
  legendPosition: string,
  legendPlacement: 'attached' | 'free' | undefined,
): boolean {
  return hasLegend && legendPosition === 'top' && legendPlacement !== 'free';
}

/** Px the caption needs above the map's top edge (caption height + gap); fed to the solver as `mapCaptionClearance`. */
export function mapCaptionClearance(visible: boolean, variant: Variant): number {
  if (!visible) return 0;
  return (variant === 'inline' ? INLINE_CAPTION_HEIGHT : OWN_PAGE_HEADER_HEIGHT) + MAP_CAPTION_GAP;
}

/**
 * The map-name caption (docs/architecture/extra-maps.md "Map name captions"). It is a CHILD of the rendered map
 * box (`.map-diagram`, passed to MapDiagramView as `caption`): absolutely positioned with its left edge on the
 * map's left edge and its bottom MAP_CAPTION_GAP above the map's top edge, so it follows the map wherever the
 * solver / layout editor puts it. `inline` = small bold line (map shares the page with text), `page` = the larger
 * map-only-page look. The space above the map is reserved by `MapCaptionSpacer` (in-flow) and by the solver's
 * `mapCaptionClearance` (drag bounds). Visibility is decided by the caller (`mapCaptionVisible`).
 */
export function MapCaption({ label, variant }: { label: string; variant: Variant }) {
  return <div className={`map-caption-float map-caption-float-${variant}`}>{label}</div>;
}

/** In-flow placeholder reserving the caption row above the map (INLINE_CAPTION_HEIGHT / OWN_PAGE_HEADER_HEIGHT). */
export function MapCaptionSpacer({ variant }: { variant: Variant }) {
  return (
    <div
      className="map-caption-spacer"
      aria-hidden="true"
      style={{ height: variant === 'inline' ? INLINE_CAPTION_HEIGHT : OWN_PAGE_HEADER_HEIGHT }}
    />
  );
}

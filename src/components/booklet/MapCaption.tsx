import { INLINE_CAPTION_HEIGHT, OWN_PAGE_HEADER_HEIGHT } from './missionLayout';

/** Gap (px) between the caption's bottom edge and the map's top edge. */
export const MAP_CAPTION_GAP = 4;

type Variant = 'inline' | 'page';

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

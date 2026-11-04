/**
 * The map-name caption, one look everywhere (docs/architecture/extra-maps.md "Captions"):
 * `inline` is the small bold line above a map that shares its page with the mission text
 * (height budgeted by INLINE_CAPTION_HEIGHT in missionLayout.ts), `page` the 28px header
 * row on a map-only page (OWN_PAGE_HEADER_HEIGHT). Visibility is decided by the caller
 * (`mapCaptionVisible`).
 */
export function MapCaption({ label, variant }: { label: string; variant: 'inline' | 'page' }) {
  return <div className={variant === 'inline' ? 'map-caption-inline' : 'map-page-header'}>{label}</div>;
}

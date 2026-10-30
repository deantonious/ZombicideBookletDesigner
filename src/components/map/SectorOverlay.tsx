import { useId, type PointerEvent as ReactPointerEvent, type Ref } from 'react';
import type { MapSector, SectorRect } from '../../data/types';
import { sectorLabelPoint, type Point } from './sectorGeometry';
import { SECTOR_FILL_COLOR, dashesMarkup, sectorShapesMarkup, shadowFilterMarkup } from './sectorMarkup';

// Editor-only label move grip, centered just above the label (world px).
const LABEL_GRIP_RADIUS = 7;
const LABEL_GRIP_OFFSET = 18;

// Legend chip size (CSS px) - see .token-legend-sector-chip in print.css.
const CHIP_W = 64;
const CHIP_H = 28;
const CHIP_DASH_PERIOD = 16;
const CHIP_STROKE_SCALE = 1.3;
const CHIP_LOOP: Point[] = [
  { x: 0, y: 0 },
  { x: CHIP_W, y: 0 },
  { x: CHIP_W, y: CHIP_H },
  { x: 0, y: CHIP_H },
];

/** Legend miniature of a sector: same fill and dashed border as the
 * map, name on top - deliberately exaggerated (thicker strokes, fewer and
 * longer dashes: ~4 per long side) so the dashes still read at legend
 * size, like the printed boards' legend chips. The svg is clipped by its own
 * viewport, so the double-width strokes show only their inner half here
 * too, with no clipPath needed. */
export function SectorChip({ name }: { name: string }) {
  const shadowId = `${useId().replace(/:/g, '')}-shadow`;
  const markup =
    shadowFilterMarkup(shadowId) +
    `<rect width="${CHIP_W}" height="${CHIP_H}" fill="${SECTOR_FILL_COLOR}"/>` +
    `<g filter="url(#${shadowId})">${dashesMarkup([CHIP_LOOP], CHIP_DASH_PERIOD, CHIP_STROKE_SCALE)}</g>`;
  return (
    <span className="token-legend-sector-chip" aria-hidden="true">
      <svg
        width={CHIP_W}
        height={CHIP_H}
        viewBox={`0 0 ${CHIP_W} ${CHIP_H}`}
        dangerouslySetInnerHTML={{ __html: markup }}
      />
      <span className="token-legend-sector-chip-name">{name.toUpperCase()}</span>
    </span>
  );
}

/**
 * Sector renderer for the booklet/print map and the map editor, as one of
 * two LAYERS so tokens can sit between them (tokens over the dashed shapes,
 * sector names over tokens):
 * - `shapes`: fill + dashed border, from sectorMarkup.ts's inline-styled
 *   markup - the same builder the editor rasterizes into its Fabric canvas
 *   between tiles and tokens, so both stay pixel-consistent. Used only by
 *   MapDiagramView (before its tokens).
 * - `labels`: sector names, plus the editor's label grip and brush hover.
 *   MapDiagramView renders it after its tokens; the editor renders it as the
 *   HTML layer above the whole Fabric canvas, where it also captures the
 *   sector-mode pointer events.
 * The svg's viewBox is the map's own world space (origin = top-left of
 * what's shown), so sector rects need no per-element origin subtraction.
 */
export function SectorOverlay({
  layer,
  sectors,
  originX,
  originY,
  width,
  height,
  activeId,
  editing = false,
  hoverCell,
  labelOverride,
  svgRef,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerLeave,
}: {
  layer: 'shapes' | 'labels';
  sectors: MapSector[];
  /** World-px top-left of the visible area. */
  originX: number;
  originY: number;
  /** World-px size of the visible area (also the svg's CSS size unless
   * the parent overrides it, as the editor does). */
  width: number;
  height: number;
  activeId?: string | null;
  /** Editor sector mode: the overlay captures pointer events. */
  editing?: boolean;
  /** Brush-cell hover highlight (editor only). */
  hoverCell?: SectorRect | null;
  /** Live label position while a label drag is in progress (the store is
   * only written on pointerup). */
  labelOverride?: { id: string; x: number; y: number } | null;
  svgRef?: Ref<SVGSVGElement>;
  onPointerDown?: (e: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerMove?: (e: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerUp?: (e: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerLeave?: (e: ReactPointerEvent<SVGSVGElement>) => void;
}) {
  // clipPath/filter ids are document-global; several maps (booklet pages)
  // can be mounted at once - useId keeps each render instance's ids unique.
  // Colons stripped so the id is safe inside url(#...).
  const uid = useId().replace(/:/g, '');
  const visible = sectors.filter((s) => s.rects.length > 0);
  if (visible.length === 0 && !hoverCell && !editing) return null;

  if (layer === 'shapes') {
    return (
      <svg
        className="map-sector-overlay"
        width={width}
        height={height}
        viewBox={`${originX} ${originY} ${width} ${height}`}
        dangerouslySetInnerHTML={{ __html: sectorShapesMarkup(visible, uid) }}
      />
    );
  }

  return (
    <svg
      ref={svgRef}
      className={editing ? 'map-sector-overlay editing' : 'map-sector-overlay'}
      width={width}
      height={height}
      viewBox={`${originX} ${originY} ${width} ${height}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerLeave}
    >
      {visible.map((sector) => {
        const isActive = sector.id === activeId;
        const override = labelOverride && labelOverride.id === sector.id ? labelOverride : null;
        const label = override ?? sectorLabelPoint(sector);
        if (!label) return null;
        return (
          <g key={sector.id}>
            <text className="map-sector-label" x={label.x} y={label.y} textAnchor="middle" dominantBaseline="central">
              {sector.name.toUpperCase()}
            </text>
            {/* Label moves via this small grip, not the text itself: the
               label is often wider than a freshly painted one-row sector,
               so a draggable text would swallow paint/erase clicks on every
               cell underneath it (caught in browser verification). */}
            {editing && isActive && (
              <g className="map-sector-label-grip" data-sector-id={sector.id}>
                <circle cx={label.x} cy={label.y - LABEL_GRIP_OFFSET} r={LABEL_GRIP_RADIUS} />
                <text x={label.x} y={label.y - LABEL_GRIP_OFFSET} textAnchor="middle" dominantBaseline="central">
                  ✥
                </text>
              </g>
            )}
          </g>
        );
      })}
      {hoverCell && (
        <rect
          className="map-sector-hover"
          x={hoverCell.x}
          y={hoverCell.y}
          width={hoverCell.w}
          height={hoverCell.h}
        />
      )}
    </svg>
  );
}
